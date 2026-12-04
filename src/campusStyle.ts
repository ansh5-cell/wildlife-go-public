// Restyles the map to look like the UIUC campus: red-brick buildings with slate roofs, named
// buildings, green lawns, and clear sidewalks.
import type { ExpressionSpecification, FilterSpecification, Map as MapLibreMap } from "maplibre-gl";
import { type CampusData, ROOF_THICKNESS_METERS } from "./campusMap";

const BRICK_RED = "#a5472f";
const SIDING = "#e6dcc6";
const SHED_GRAY = "#b9b4aa";

const ROOF_COLORS: ExpressionSpecification = ["match", ["get", "look"], "brick", "#55595f", "house", "#6b4f3a", "#8c8c86"];
const WALL_COLORS: ExpressionSpecification = ["match", ["get", "look"], "brick", BRICK_RED, "house", SIDING, SHED_GRAY];

function firstLabelLayerId(map: MapLibreMap): string | undefined {
  return map.getStyle().layers.find((layer) => layer.type === "symbol")?.id;
}

type PaintProperty = Parameters<MapLibreMap["setPaintProperty"]>[1];
type PaintValue = Parameters<MapLibreMap["setPaintProperty"]>[2];

function setPaintIfPresent(map: MapLibreMap, layerId: string, property: PaintProperty, value: PaintValue): void {
  if (map.getLayer(layerId) !== undefined) {
    map.setPaintProperty(layerId, property, value);
  }
}

export function applyCampusStyle(map: MapLibreMap, campus: CampusData): void {
  // The map's own plain 3D buildings would stand in the same places as ours and cover them (and the
  // inside of a building the player walks into), so they're turned off. Its flat building outlines stay,
  // so buildings off campus still show on the map.
  if (map.getLayer("building-3d") !== undefined) {
    map.setLayoutProperty("building-3d", "visibility", "none");
  }

  map.addSource("campus-buildings", { type: "geojson", data: campus.buildings });
  map.addSource("campus-labels", { type: "geojson", data: campus.labels });
  const beforeLabels = firstLabelLayerId(map);

  // Solid colors stay crisp up close; patterned walls turned into noise at street level.
  map.addLayer(
    {
      id: "campus-walls",
      type: "fill-extrusion",
      source: "campus-buildings",
      paint: { "fill-extrusion-color": WALL_COLORS, "fill-extrusion-height": ["get", "height"] },
    },
    beforeLabels,
  );
  // A thin solid slab on top of each building, so roofs are slate or shingle instead of more wall.
  map.addLayer(
    {
      id: "campus-roofs",
      type: "fill-extrusion",
      source: "campus-buildings",
      paint: {
        "fill-extrusion-color": ROOF_COLORS,
        "fill-extrusion-base": ["get", "height"],
        "fill-extrusion-height": ["+", ["get", "height"], ROOF_THICKNESS_METERS],
        "fill-extrusion-vertical-gradient": false,
      },
    },
    beforeLabels,
  );
  map.addLayer({
    id: "campus-building-names",
    type: "symbol",
    source: "campus-labels",
    minzoom: 16,
    layout: {
      "text-field": ["get", "name"],
      "text-font": ["Noto Sans Bold"],
      "text-size": 14,
      "text-max-width": 8,
    },
    paint: { "text-color": "#ffffff", "text-halo-color": "#13294b", "text-halo-width": 2 },
  });

  // Shop and cafe icons inside buildings float on the walls at street level, so they're hidden.
  for (const layerId of ["poi_r1", "poi_r7", "poi_r20"]) {
    if (map.getLayer(layerId) !== undefined) {
      map.setLayoutProperty(layerId, "visibility", "none");
    }
  }

  // Greener lawns and brighter sidewalks, so it's clear where you can walk.
  setPaintIfPresent(map, "landcover_grass", "fill-color", "#9fd27f");
  setPaintIfPresent(map, "landcover_grass", "fill-opacity", 0.9);
  setPaintIfPresent(map, "park", "fill-color", "#a9d98a");
  setPaintIfPresent(map, "landuse_school", "fill-color", "#cfe8b8");
  setPaintIfPresent(map, "road_path_pedestrian", "line-color", "#fbf6ea");
  setPaintIfPresent(map, "road_path_pedestrian", "line-width", ["interpolate", ["exponential", 1.5], ["zoom"], 15, 1.5, 19, 9]);
  setPaintIfPresent(map, "road_path_pedestrian", "line-dasharray", [1, 0]);
}

// Hides one building's outside walls and roof while the player is inside it, so they can see in.
export function hideBuilding(map: MapLibreMap, buildingId: number | null): void {
  const filter: FilterSpecification | null = buildingId === null ? null : ["!=", ["get", "id"], buildingId];
  for (const layerId of ["campus-walls", "campus-roofs"]) {
    if (map.getLayer(layerId) !== undefined) {
      map.setFilter(layerId, filter);
    }
  }
}
