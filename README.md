# T3: Tailored Tourist Tours

Helps tourist agencies propose trips that fit a tourist's place and time constraints.

- `back/`: Go API that plans multi-day itineraries over a SQLite database of French tourist sites. Served at https://api-t3.verycurious.xyz. See [back/README.md](back/README.md).
- `front/`: Next.js map UI that calls the API. Served at https://map.verycurious.xyz.
- `mcp/`: MCP server for agents over the same API. Served at https://map.verycurious.xyz/mcp.

## Use it from an agent

The MCP server has three tools:
- `search_sites` finds sites by name, place (city, department or region) and type, most visited first.
- `get_site` returns one site's address, description, website, photo and yearly visitors.
- `plan_trip` plans a day-by-day itinerary. Clients that support MCP Apps, such as Claude Desktop, also show it on a map.

Install it as a Claude Code plugin:

```sh
claude plugin marketplace add tchardonnens/t3
claude plugin install t3@t3
```

Or add the server directly, in any MCP client that supports remote servers:

```sh
claude mcp add --transport http t3 https://map.verycurious.xyz/mcp
```

The server needs no account or key. To run it locally: `cd mcp && uv run server.py`, which listens on http://127.0.0.1:8000/mcp and uses the public API unless `T3_BACKEND_URL` is set.

## Data

`back/cmd/import` rebuilds the sites from open data:
- the Ministry of Culture's [Base des lieux culturels ouverts](https://www.data.gouv.fr/datasets/base-des-lieux-culturels-ouverts), updated daily, for places, labels, descriptions and photos;
- [Fréquentation des musées de France](https://www.data.gouv.fr/datasets/frequentation-des-musees-de-france-1) and [Fréquentation des monuments nationaux](https://www.data.gouv.fr/datasets/frequentation-des-monuments-nationaux) for yearly visitors.

It then adds, from other sources:
- Wikidata, through the [QLever](https://qlever.cs.uni-freiburg.de) endpoint: a photo, the Wikipedia article and UNESCO World Heritage status, matched on Mérimée and Muséofile ids. The article's intro comes from the Wikipedia API, in English when there is an English article.
- OpenStreetMap, also through QLever: opening hours and wheelchair access, matched on Mérimée, Muséofile and Wikidata ids.
- [acceslibre](https://www.data.gouv.fr/datasets/accessibilite-des-etablissements-recevant-du-public-erp-pour-les-personnes-en-situation-de-handicap): step-free entrance, accessible toilets, disabled parking, hearing loop and audio description.
- [SNCF stations](https://www.data.gouv.fr/datasets/gares-de-voyageurs-1): the nearest station.
- [OpenAgenda](https://public.opendatasoft.com/explore/dataset/evenements-publics-openagenda/): events in the next two months.
- [DATAtourisme](https://www.data.gouv.fr/datasets/datatourisme-la-plateforme-nationale-des-donnees-touristiques): the five closest restaurants and hotels within 1 km.

acceslibre, OpenAgenda and the monument visitor counts have no shared id with the ministry's data. They are matched to the closest site within 200 m (or in the same commune, for visitors) whose name shares a distinctive word, ignoring generic words such as "musée" and the town's name. If one of these sources fails, the import logs it and goes on without it.

It builds `t3.db.new`, then swaps every row of `t3.db` in one transaction, so the running API serves the new data without a restart. It refuses the swap if the new data has under 90% of the current sites.

The cluster runs it every day at 05:30 Paris time (`t3-refresh` CronJob in `tchardonnens/k8s-cluster`, `apps/t3-api.yaml`). By hand:

```sh
cd back && go run ./cmd/import -o t3.db
```

## Deploy

Each push to `main` builds `ghcr.io/tchardonnens/t3-back`, `t3-front` and `t3-mcp`. The front build needs the `MAPBOX_ACCESS_TOKEN` repository secret, a public Mapbox token inlined into the page. The images run on the k3s cluster defined in `tchardonnens/k8s-cluster` (`apps/t3-api.yaml`, `apps/t3-front.yaml`, `apps/t3-mcp.yaml`).

Project report: https://thomascdnns.notion.site/Report-Final-Algorithmic-project-f6187ac598a2498683973aaf503013b5?pvs=4
