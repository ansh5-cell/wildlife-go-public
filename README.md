# Wildlife Go

A Pokémon Go–style game on the UIUC campus with real animals from around the world. Walk the 3D campus, catch animals with Illini Balls, fill your dex, restock at the Illini Center, battle trainers (1v1 to 6v6), grow your animals up, Apex Evolve them, and battle other players you meet on campus.

## Setup

Install [Node.js](https://nodejs.org) (LTS), then from this folder:

```bash
npm install
```

## Run

```bash
npm run dev
```

Open http://localhost:5173 in a browser. That plays offline. For sign-in and other players, also run the game server in a second terminal:

```bash
npm run dev:server
```

It needs a `.dev.vars` file in this folder (git ignores it) with a random `SESSION_SECRET=...` line, and `TEST_SIGN_IN=true` to sign in as made-up test players without Google.

## Test

```bash
npm test
```

## Refresh game data

The animals and the campus map are saved in `src/` so the game needs no server. To rebuild them:

```bash
npm run build:animals
```

re-fetches names, photos, and sighting counts from iNaturalist for the animals listed in `data/animalList.json`, and

```bash
npm run build:campus
```

re-fetches UIUC buildings, names, entrances, rooms, and bus stops from OpenStreetMap into `public/campusMap.json`.

## Build

```bash
npm run build
```

The finished site goes in `dist/`.

## Deploy

The game and its server are hosted on [Cloudflare](https://www.cloudflare.com) (free, https, so iPhones share location and camera) at https://wildlife-go.wildlife-go.workers.dev. The first time, sign in and set the server's secret:

```bash
npx wrangler login
```

```bash
openssl rand -hex 32 | npx wrangler secret put SESSION_SECRET
```

Then build and publish:

```bash
npm run deploy
```

Google sign-in needs a Google Cloud OAuth client ID (Web application, with the site, `http://localhost:5173`, and `http://localhost` as authorized JavaScript origins) in `GOOGLE_CLIENT_ID` in `wrangler.jsonc`. It isn't a secret.

## Copies on GitHub

Saves go to the course repository (`origin`) and a private copy, `ansh5-cell/wildlife-go` (`git push mine main`). The public copy, `ansh5-cell/wildlife-go-public`, has only the game (no session transcripts or course files) and is updated with:

```
npm run publish:public
```

## Credits

Map tiles from [OpenFreeMap](https://openfreemap.org), map and campus building data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors. Animal photos and data from [iNaturalist](https://www.inaturalist.org); each photo's credit is shown on its card. Each animal's 3D model comes from [Poly Pizza](https://poly.pizza) (mostly CC-BY 3.0, many by Poly by Google); its maker and license are shown on the animal's card and listed in `src/speciesModels.json`. The explorer and the fallback animals are models by [Quaternius](https://quaternius.com) (CC0), drawn with [three.js](https://threejs.org). Map rendering by [MapLibre GL JS](https://maplibre.org).

## License

Wildlife Go is Ansh's, under the [Apache License 2.0](LICENSE); see [NOTICE](NOTICE). The models, photos, map data, and libraries listed under Credits keep their own licenses.
