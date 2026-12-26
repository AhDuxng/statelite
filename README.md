# Statelite

Statelite is a Starlink-only speed test for Vietnam. It measures speed, latency and packet loss, and turns users' results into maps, reports and charts.

Live site: <https://statelite.duxng.io.vn/en> (English and Vietnamese)

Statelite is not affiliated with SpaceX or Starlink.

## Features

| Page | What it does |
|---|---|
| Speed test | Measures download, upload, idle and loaded latency, jitter, and packet loss in each direction. Browsing and video tests are optional. |
| Result | Gives every test a share link, with charts over time, what limited the download speed, ratings for video streaming, gaming and video calls, and a bufferbloat grade. |
| Dashboard | Shows the latest aggregates, a live monitor for connection interruptions, and the satellites currently overhead. |
| Charts | Shows distributions and changes over time for your own tests, a province or a country. |
| Map | Shows test points, with figures by province and by country. |
| Reports | Lists figures by province, next to the figures Starlink publishes. |
| Network | Lists the IP blocks Starlink publishes for Vietnam and how they change day by day. |
| Discussions | Lets users share a result with comments. Posting needs a Google sign-in; reading does not. |

Tests only run on a Starlink connection. The server recognises one by the IP list Starlink publishes.

## How a test works

All speed and latency figures are recorded by the measurement server (the node). Figures reported by the browser are not used for them.

1. The API checks that the IP belongs to Starlink, then issues a single-use session token that expires after 120 seconds.
2. **Idle, 6 seconds:** the node sends 60 probes over WebSocket to measure baseline latency.
3. **Download, 15 seconds:** 8 parallel connections. The node keeps measuring latency every 100 ms and reads the Linux kernel's TCP counters.
4. **Upload, 15 seconds:** 16 parallel connections, with latency measured at the same time.
5. During all three phases above, the node also sends a UDP packet over WebRTC every 5 ms to measure packet loss and delay variation.
6. The node writes the raw data to disk, then sends it to the central server. The worker computes the results from that raw data, so past tests can be recomputed when a formula changes.

Each load phase lasts 15 seconds because Starlink reassigns satellites on a 15-second cycle, so every phase contains exactly one reassignment. The parameters are in [config/measurement-params.yaml](config/measurement-params.yaml).

For province and country statistics, each device is first reduced to a single median, so someone who tests many times does not outweigh someone who tests once.

## Architecture

```
Browser ---- HTTPS ----> web (Next.js)
   |   \---- HTTPS ----> api (Go) ------> PostgreSQL + PostGIS
   |                      ^                    ^
   |                      | raw data           |
   \-- WebSocket, UDP --> node (Go)       worker (Go)
                                          results, aggregates
```

The node terminates TLS itself and speaks HTTP/1.1 only. Do not put a reverse proxy or CDN in front of it: the test would then measure the path to the proxy.

| Path | Contents |
|---|---|
| [apps/web](apps/web) | Next.js, React and Tailwind front end; both languages are in `messages/` |
| [packages/engine](packages/engine) | The part of the test that runs in the browser |
| [packages/api-client](packages/api-client) | TypeScript types generated from OpenAPI |
| [api/openapi.yaml](api/openapi.yaml) | API definition |
| [server](server) | Go code: `api`, `worker`, `node` and the `stlctl` command-line tool; migrations are in `db/migrations` |
| [config](config) | Test parameters, rating thresholds with their sources, Starlink IP list |
| [data](data) | Country and province boundaries; scripts that build the basemap and sample media |
| [deploy](deploy) | Docker Compose files for development and servers |
| [tools](tools) | Accuracy checks on an emulated network, data scripts |

## Run it locally

You need Docker, Go 1.26, Node.js 24 or later and pnpm 12.

Install dependencies, then create the keys, sample media and database:

```bash
git clone https://github.com/AhDuxng/statelite.git
cd statelite
pnpm install
go -C server run ./cmd/stlctl keys gen > deploy/dev/.env
make media
make migrate
```

Import the boundaries and a sample IP list, register the node, then start everything:

```bash
stlctl() { docker compose -f deploy/dev/docker-compose.yml run --rm -T --entrypoint stlctl api "$@"; }
stlctl geo import-countries /opt/statelite/geo/ne_10m_admin_0_countries_vnm.geojson
stlctl province import /opt/statelite/geo/vn-34.geojson
stlctl geofeed import --feed /opt/statelite/testdata/geofeed/feed.csv --pops /opt/statelite/testdata/geofeed/pops.csv
stlctl node add --id dev1 --name Dev --host localhost:18443 | grep NODE_API_KEY >> deploy/dev/.env
make dev
```

Wait about 30 seconds for the node to report ready, then run a test from the command line:

```bash
go -C server run ./cmd/stlctl run --api http://localhost:18080 --origin http://localhost:3000 --insecure
```

Start the web app:

```bash
DEV_API_URL=http://localhost:18080 \
DEV_DATA_URL=http://localhost:18090 \
DEV_BASEMAP_URL=http://localhost:18091 \
NODE_ORIGINS=https://localhost:18443 \
pnpm --filter web dev
```

Open <http://localhost:3000>. Before your first test in the browser, open <https://localhost:18443/healthz> once and accept the node's self-signed certificate.

Good to know:

- The country import prints warnings about provinces 48 and 56. This is expected, because the province boundaries are imported right after it.
- Tests on a development machine are labelled `test` and never reach the map or the statistics.
- The development node has UDP probes turned off, so its results do not include packet loss.
- The basemap is optional: run `data/basemap/build.sh` (needs the `pmtiles` tool and about 700 MB).
- Stop everything with `docker compose -f deploy/dev/docker-compose.yml down`; add `-v` to delete the data as well.

## Common commands

| Command | What it does |
|---|---|
| `make test` | Runs all tests |
| `make lint` | Runs `go vet`, `gofmt`, ESLint and TypeScript type checks |
| `make gen` | Regenerates the TypeScript types after a change to `api/openapi.yaml` |
| `make images TAG=...` | Builds the `api`, `worker`, `node` and `web` images for linux/amd64 |
| `make netem-test` | Compares the measurements with `iperf3` and `ping` on an emulated network (needs Linux and root) |

## Deployment

[deploy/single-host](deploy/single-host) runs everything on one Linux server that already has Docker, nginx and certbot:

1. Build the images with `make images TAG=...` and load them on the server with `docker save` and `docker load`.
2. Copy to the server the `deploy/` folder, the sample media (`data/media/out` to `/var/lib/stl-node/media`) and the basemap (`data/basemap/out` to `BASEMAP_HOST_DIR`).
3. Create `.env` and `node.env` from the two `.example` files and fill in real values. Keep `NODE_TLS_MODE=self` until you have a certificate.
4. Start Postgres, run the migrations, import the boundaries and register the node with `stlctl` as shown above, using the compose file in `deploy/single-host`. Skip the sample IP list: the worker downloads the real one.
5. Run `sudo ./install.sh`, then `sudo ./enable-tls.sh` once the domain points to the server.

Open ports 80/tcp, 443/tcp, 8443/tcp and 8443/udp in the firewall. To run the node on a separate machine, use [deploy/central](deploy/central) and [deploy/node](deploy/node).

Never commit `.env`, `node.env` or the signing key.

## Privacy

- Testing needs no account. Full IP addresses are not stored in the database.
- If you allow location access, your test point is shown publicly on the map.
- When you sign in with Google, Statelite receives only your email address and account ID.

See the [Privacy page](https://statelite.duxng.io.vn/en/privacy) for details.

## Data sources

- IP blocks and published figures: Starlink
- Satellite orbits: [CelesTrak](https://celestrak.org)
- Basemap: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, built by [Protomaps](https://protomaps.com)
- Country boundaries: [Natural Earth](https://www.naturalearthdata.com), Vietnam point-of-view edition
- Boundaries of the 34 provinces: [vietnamese-provinces-database](https://github.com/ThangLeQuoc/vietnamese-provinces-database) (MIT licence)

## Contact

Report bugs or send feedback through [GitHub Issues](https://github.com/AhDuxng/statelite/issues), or contact the [Applied AI Lab, Phenikaa University](https://a2i.phenikaa-uni.edu.vn/en).
