// Builds src/animalRoster.json from the hand-picked list in data/animalList.json by looking up each
// species on iNaturalist for its common name, animal group, photo, and worldwide sighting count.
// Run with `npm run build:animals` after editing the list.
import { readFile, writeFile } from "node:fs/promises";

const LIST_PATH = new URL("../data/animalList.json", import.meta.url);
const ROSTER_PATH = new URL("../src/animalRoster.json", import.meta.url);
// iNaturalist asks API users to stay around one request per second.
const DELAY_BETWEEN_REQUESTS_MS = 1100;

const ANIMAL_GROUPS = {
  Aves: "Bird",
  Mammalia: "Mammal",
  Reptilia: "Reptile",
  Amphibia: "Amphibian",
  Actinopterygii: "Fish",
  Mollusca: "Mollusk",
};

function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function fetchTaxa(path) {
  const response = await fetch(`https://api.inaturalist.org/v1${path}`);
  if (!response.ok) {
    throw new Error(`iNaturalist answered ${response.status} for ${path}`);
  }
  return (await response.json()).results;
}

// iNaturalist's name search misses a few species, so the list can give an exact taxonId instead.
async function findTaxon(animal) {
  if (animal.taxonId !== undefined) {
    return (await fetchTaxa(`/taxa/${animal.taxonId}`))[0] ?? null;
  }
  const params = new URLSearchParams({ q: animal.scientificName, is_active: "true", per_page: "10" });
  const matches = (await fetchTaxa(`/taxa?${params}`)).filter((taxon) => taxon.name === animal.scientificName);
  // Prefer the single species over a "complex" of look-alike species that shares its name.
  return matches.find((taxon) => taxon.rank === "species") ?? matches[0] ?? null;
}

// Photos on iNaturalist's open-data server are openly licensed and allowed in 3D (WebGL) graphics;
// photos elsewhere are often "all rights reserved" and can't be drawn in 3D.
const OPEN_PHOTO_HOST = "inaturalist-open-data.s3.amazonaws.com";

function isOpenPhoto(photo) {
  return photo !== null && photo !== undefined && new URL(photo.medium_url ?? photo.url).host === OPEN_PHOTO_HOST;
}

// The species' main photo if it's openly licensed, otherwise the first openly licensed one in its gallery.
async function openPhoto(taxon) {
  if (isOpenPhoto(taxon.default_photo)) {
    return taxon.default_photo;
  }
  await wait(DELAY_BETWEEN_REQUESTS_MS);
  const [fullTaxon] = await fetchTaxa(`/taxa/${taxon.id}`);
  return fullTaxon?.taxon_photos?.map((taxonPhoto) => taxonPhoto.photo).find(isOpenPhoto) ?? null;
}

const animalList = JSON.parse(await readFile(LIST_PATH, "utf8"));
const roster = [];
const missing = [];

for (const animal of animalList) {
  const taxon = await findTaxon(animal);
  await wait(DELAY_BETWEEN_REQUESTS_MS);
  const photo = taxon === null ? null : await openPhoto(taxon);
  if (taxon === null || photo === null) {
    missing.push(animal.scientificName);
    continue;
  }
  roster.push({
    taxonId: taxon.id,
    name: taxon.preferred_common_name ?? taxon.name,
    scientificName: taxon.name,
    // The list can name the group itself for animals iNaturalist has no group for, like sharks.
    animalGroup: animal.animalGroup ?? ANIMAL_GROUPS[taxon.iconic_taxon_name] ?? "Animal",
    nativeTo: animal.nativeTo,
    fact: animal.fact,
    isLocal: animal.isLocal,
    // Indoor animals only spawn inside buildings; everything else spawns outdoors.
    habitat: animal.habitat ?? "outdoor",
    worldSightings: taxon.observations_count,
    thumbnailUrl: photo.square_url ?? photo.url,
    photoUrl: photo.medium_url ?? photo.url.replace("/square.", "/medium."),
    photoCredit: photo.attribution,
  });
  process.stdout.write(`${taxon.preferred_common_name ?? taxon.name}: ${taxon.observations_count}\n`);
}

await writeFile(ROSTER_PATH, `${JSON.stringify(roster, null, 2)}\n`);
console.log(`Saved ${roster.length} animals.`);
if (missing.length > 0) {
  console.log(`Not found on iNaturalist, or no openly licensed photo: ${missing.join(", ")}`);
}
