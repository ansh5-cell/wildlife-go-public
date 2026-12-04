// Builds public/campusMap.json: every building on the UIUC campus with its shape, name, and look, the
// doors of named buildings, the ground-floor rooms of buildings that volunteers have mapped indoors,
// and the bus stops, from OpenStreetMap. Run with `npm run build:campus`.
import { writeFile } from "node:fs/promises";
import { labelPoint } from "./labelPoint.mjs";

// Served as a plain data file next to the game, since it's too big to bundle into the game's code.
const CAMPUS_PATH = new URL("../public/campusMap.json", import.meta.url);
// South, west, north, east edges of the area covered: the main campus, Campustown, and the south farms edge.
const CAMPUS_BOUNDS = [40.085, -88.24, 40.117, -88.212];
const OVERPASS_SERVERS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];

// Entrances people actually walk through; service doors, fire exits, and garage doors are left out.
const DOOR_ENTRANCE_TYPES = new Set(["yes", "main", "secondary", "shop"]);
const HOUSE_TYPES = new Set(["house", "detached", "apartments", "residential", "semidetached_house", "terrace"]);
const SHED_TYPES = new Set(["garage", "garages", "carport", "shed", "roof", "parking"]);
// Big buildings get a door on each side whose longest wall is at least this long.
const MIN_WALL_FOR_EXTRA_DOOR_METERS = 15;
// What to call a building that has no name of its own, by its look.
const GENERIC_NAMES = { house: "House", shed: "Garage", brick: "Building" };

function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

// The public Overpass servers are often busy, so retry with longer and longer waits.
async function fetchCampusData() {
  const [south, west, north, east] = CAMPUS_BOUNDS;
  const bounds = `${south},${west},${north},${east}`;
  // Buildings drawn as one outline (ways), and as several parts (multipolygon relations, like halls with
  // courtyards or wings), with their mapped entrances.
  const query = `[out:json][timeout:120];(way["building"](${bounds});relation["building"](${bounds}););(._;>;)->.parts;way.parts["building"]->.buildings;(.buildings;relation["building"](${bounds});node(w.parts)["entrance"];way["indoor"="room"](${bounds});node["highway"="bus_stop"](${bounds}););out body geom;`;
  let waitMs = 5000;
  for (let attempt = 1; attempt <= 6; attempt++) {
    for (const server of OVERPASS_SERVERS) {
      const response = await fetch(server, {
        method: "POST",
        headers: { "User-Agent": "WildlifeGo-CS124-student-project/0.1" },
        body: new URLSearchParams({ data: query }),
      });
      if (response.ok) {
        return (await response.json()).elements;
      }
      console.log(`${server} answered ${response.status}, trying again…`);
    }
    await wait(waitMs);
    waitMs *= 2;
  }
  throw new Error("OpenStreetMap's Overpass servers are too busy right now. Try again in a few minutes.");
}

function round(coordinate) {
  return Math.round(coordinate * 1e6) / 1e6;
}

function buildingLook(tags) {
  if (HOUSE_TYPES.has(tags.building)) {
    return "house";
  }
  if (SHED_TYPES.has(tags.building)) {
    return "shed";
  }
  return "brick";
}

// Heights don't have to be exact, so use the number of floors when mapped and a typical height otherwise.
function buildingHeight(tags, look) {
  const levels = Number.parseFloat(tags["building:levels"]);
  if (Number.isFinite(levels) && levels > 0) {
    return Math.min(levels * 3.5, 60);
  }
  return { house: 7, shed: 3.5, brick: 12 }[look];
}

// Each wall as a stretch on flat ground, in meters, with its middle and the compass side it faces.
function walls(ring) {
  const metersPerDegreeLatitude = 111_320;
  const metersPerDegreeLongitude = metersPerDegreeLatitude * Math.cos((ring[0][1] * Math.PI) / 180);
  // Positive signed area means the outline goes counterclockwise, so outward is to the right of each wall.
  let twiceArea = 0;
  for (let index = 0; index < ring.length - 1; index++) {
    twiceArea += ring[index][0] * ring[index + 1][1] - ring[index + 1][0] * ring[index][1];
  }
  const outwardSign = twiceArea > 0 ? 1 : -1;
  const result = [];
  for (let index = 0; index < ring.length - 1; index++) {
    const [ax, ay] = ring[index];
    const [bx, by] = ring[index + 1];
    const east = (bx - ax) * metersPerDegreeLongitude;
    const north = (by - ay) * metersPerDegreeLatitude;
    // The outward direction is the wall's direction turned a quarter turn away from the inside.
    const facing = ((Math.atan2(north * outwardSign, -east * outwardSign) * 180) / Math.PI + 360) % 360;
    result.push({ length: Math.hypot(east, north), middle: [round((ax + bx) / 2), round((ay + by) / 2)], facing });
  }
  return result;
}

// Which side of the building a wall faces: 0 north, 1 east, 2 south, 3 west.
function sideOf(facing) {
  return Math.round(facing / 90) % 4;
}

// The compass direction from a building's outline to a door, to tell which side the door is on.
function sideOfPoint(point, ring) {
  const [cx, cy] = averagePoint(ring);
  const east = (point[0] - cx) * Math.cos((cy * Math.PI) / 180);
  const north = point[1] - cy;
  return sideOf(((Math.atan2(east, north) * 180) / Math.PI + 360) % 360);
}

// Made-up doors for a building: the middle of its longest wall on each side that has a long enough
// wall and no real entrance, so a big building can be entered from any side. Small buildings get one.
function madeUpDoors(ring, realDoors) {
  const sidesWithRealDoors = new Set(realDoors.map((door) => sideOfPoint(door, ring)));
  const longestBySide = new Map();
  for (const wall of walls(ring)) {
    const side = sideOf(wall.facing);
    if (!longestBySide.has(side) || wall.length > longestBySide.get(side).length) {
      longestBySide.set(side, wall);
    }
  }
  const extra = [...longestBySide.entries()]
    .filter(([side, wall]) => wall.length >= MIN_WALL_FOR_EXTRA_DOOR_METERS && !sidesWithRealDoors.has(side))
    .map(([, wall]) => wall.middle);
  if (realDoors.length === 0 && extra.length === 0) {
    return [middleOfLongestWall(ring)];
  }
  return extra;
}

function middleOfLongestWall(ring) {
  let best = { length: -1, point: ring[0] };
  for (let index = 0; index < ring.length - 1; index++) {
    const [ax, ay] = ring[index];
    const [bx, by] = ring[index + 1];
    // Longitude degrees are shorter than latitude degrees this far north.
    const length = Math.hypot((bx - ax) * Math.cos((ay * Math.PI) / 180), by - ay);
    if (length > best.length) {
      best = { length, point: [(ax + bx) / 2, (ay + by) / 2] };
    }
  }
  return best.point.map(round);
}

// Ray casting: an odd number of wall crossings means the point is inside.
function isInsideRing([x, y], ring) {
  let inside = false;
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index++) {
    const [x1, y1] = ring[index];
    const [x2, y2] = ring[previous];
    if (y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) {
      inside = !inside;
    }
  }
  return inside;
}

// The lowest level number in a tag like "1", "0;1", or "-1", or null when it's missing.
function lowestLevel(levelTag) {
  if (levelTag === undefined) {
    return null;
  }
  const levels = levelTag.split(/[;,]/).map(Number.parseFloat).filter(Number.isFinite);
  return levels.length === 0 ? null : Math.min(...levels);
}

function averagePoint(ring) {
  const corners = ring.slice(0, -1);
  return [0, 1].map((axis) => round(corners.reduce((sum, corner) => sum + corner[axis], 0) / corners.length));
}

const elements = await fetchCampusData();
const busStops = elements
  .filter((element) => element.type === "node" && element.tags?.highway === "bus_stop")
  .map((node) => ({ id: String(node.id), name: node.tags.name ?? "Bus stop", location: [round(node.lon), round(node.lat)] }));
const entrances = new Map(
  elements
    .filter((element) => element.type === "node" && DOOR_ENTRANCE_TYPES.has(element.tags?.entrance))
    .map((node) => [node.id, [round(node.lon), round(node.lat)]]),
);

const buildings = [];
const doors = [];
const labels = [];
const buildingRings = [];
const isClosedOutline = (way) =>
  way.type === "way" && way.geometry.length >= 4 && way.nodes[0] === way.nodes[way.nodes.length - 1];

// A multipolygon's outer edge, joined from its pieces into closed outlines; the biggest is the building.
function outerRing(relation) {
  const pieces = relation.members
    .filter((member) => member.type === "way" && member.role === "outer" && Array.isArray(member.geometry))
    .map((member) => member.geometry.map((point) => [round(point.lon), round(point.lat)]));
  const same = (first, second) => first[0] === second[0] && first[1] === second[1];
  const rings = [];
  while (pieces.length > 0) {
    let ring = pieces.shift();
    let grew = true;
    while (!same(ring[0], ring[ring.length - 1]) && grew) {
      grew = false;
      for (let index = 0; index < pieces.length; index++) {
        const piece = pieces[index];
        const end = ring[ring.length - 1];
        if (same(piece[0], end)) {
          ring = [...ring, ...piece.slice(1)];
        } else if (same(piece[piece.length - 1], end)) {
          ring = [...ring, ...[...piece].reverse().slice(1)];
        } else {
          continue;
        }
        pieces.splice(index, 1);
        grew = true;
        break;
      }
    }
    if (ring.length >= 4 && same(ring[0], ring[ring.length - 1])) {
      rings.push(ring);
    }
  }
  return rings.sort((first, second) => ringArea(second) - ringArea(first))[0] ?? null;
}

function middleOf(ring) {
  return [0, 1].map((axis) => ring.reduce((sum, corner) => sum + corner[axis], 0) / ring.length);
}

// A ring's area, in square degrees (only compared with other rings).
function ringArea(ring) {
  return Math.abs(ring.reduce((sum, [x, y], index) => (index === 0 ? sum : sum + ring[index - 1][0] * y - x * ring[index - 1][1]), 0)) / 2;
}

// Residence halls: housing named as a hall (fraternity and sorority houses and other homes are left out).
const isDorm = (tags) =>
  (tags.building === "dormitory" || tags.residential === "university" || tags.amenity === "dormitory") && /\b(Hall|Halls|Residence)\b/.test(tags.name ?? "");
// A residence hall is at least this tall, so its 4 floors fit (see src/dormLayout.ts).
const DORM_HEIGHT_METERS = 13.2;

const outlines = elements.flatMap((element) => {
  if (element.tags?.building === undefined) {
    return [];
  }
  if (isClosedOutline(element)) {
    return [{ id: element.id, tags: element.tags, nodes: element.nodes, ring: element.geometry.map((point) => [round(point.lon), round(point.lat)]) }];
  }
  if (element.type === "relation") {
    const ring = outerRing(element);
    return ring === null ? [] : [{ id: element.id, tags: element.tags, nodes: [], ring, isRelation: true }];
  }
  return [];
}).filter((outline, _, all) => {
  // Some multipolygons just wrap a building already drawn on its own (Lincoln Avenue Residence Halls is
  // Leonard Hall's exact outline): keep the building, skip the copy.
  if (!outline.isRelation) {
    return true;
  }
  const [x, y] = middleOf(outline.ring);
  const size = ringArea(outline.ring);
  return !all.some((other) => {
    if (other.isRelation) {
      return false;
    }
    const [otherX, otherY] = middleOf(other.ring);
    const apartMeters = Math.hypot((x - otherX) * 85000, (y - otherY) * 111000);
    return apartMeters < 3 && Math.abs(ringArea(other.ring) - size) < size * 0.05;
  });
});
for (const way of outlines) {
  const ring = way.ring;
  const look = buildingLook(way.tags);
  const name = way.tags.name ?? null;
  const buildingId = buildings.length;
  buildingRings.push(ring);
  buildings.push({
    type: "Feature",
    properties: {
      id: buildingId,
      look,
      height: isDorm(way.tags) ? Math.max(DORM_HEIGHT_METERS, buildingHeight(way.tags, look)) : buildingHeight(way.tags, look),
      name,
      ...(isDorm(way.tags) ? { dorm: true } : {}),
    },
    geometry: { type: "Polygon", coordinates: [ring] },
  });
  // Every building gets doors: its real mapped entrances, plus one on each long side that has none.
  // Buildings without a real name are called by what they are, like "House".
  const hasRealName = name !== null && !/^[A-Z]?\d+$/.test(name);
  if (hasRealName) {
    labels.push({ type: "Feature", properties: { name }, geometry: { type: "Point", coordinates: labelPoint(ring).map(round) } });
  }
  const doorName = hasRealName ? name : GENERIC_NAMES[look];
  const realDoors = way.nodes.filter((nodeId) => entrances.has(nodeId)).map((nodeId) => entrances.get(nodeId));
  const buildingDoors = [...realDoors, ...madeUpDoors(ring, realDoors)];
  for (const location of buildingDoors) {
    doors.push({ id: `${way.id}-${doors.length}`, buildingId, buildingName: doorName, location });
  }
}

// Rooms on each building's lowest mapped floor at or above ground, matched to the building they're in.
const roomsByBuilding = new Map();
for (const way of elements) {
  if (!isClosedOutline(way) || way.tags.indoor !== "room") {
    continue;
  }
  const ring = way.geometry.map((point) => [round(point.lon), round(point.lat)]);
  const buildingId = buildingRings.findIndex((buildingRing) => isInsideRing(averagePoint(ring), buildingRing));
  const level = lowestLevel(way.tags.level);
  if (buildingId === -1 || (level !== null && level < 0)) {
    continue;
  }
  const rooms = roomsByBuilding.get(buildingId) ?? [];
  rooms.push({ buildingId, level, name: way.tags.name ?? null, ring });
  roomsByBuilding.set(buildingId, rooms);
}
const rooms = [...roomsByBuilding.values()].flatMap((buildingRooms) => {
  const levels = buildingRooms.map((room) => room.level).filter((level) => level !== null);
  const groundLevel = levels.length === 0 ? null : Math.min(...levels);
  return buildingRooms
    .filter((room) => room.level === null || room.level === groundLevel)
    .map(({ buildingId, name, ring }) => ({ buildingId, name, ring }));
});

await writeFile(
  CAMPUS_PATH,
  `${JSON.stringify({
    bounds: CAMPUS_BOUNDS,
    buildings: { type: "FeatureCollection", features: buildings },
    labels: { type: "FeatureCollection", features: labels },
    doors,
    rooms,
    busStops,
  })}\n`,
);
console.log(
  `Saved ${buildings.length} buildings, ${labels.length} named, with ${doors.length} doors, ${rooms.length} rooms in ${roomsByBuilding.size} buildings, and ${busStops.length} bus stops.`,
);
