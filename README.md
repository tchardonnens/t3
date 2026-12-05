# T3: Tailored Tourist Tours

Helps tourist agencies propose trips that fit a tourist's place and time constraints.

- `back/`: Go API that plans multi-day itineraries over a SQLite database of French tourist sites. Served at https://api-t3.verycurious.xyz. See [back/README.md](back/README.md).
- `front/`: Next.js map UI that calls the API. Served at https://map.verycurious.xyz.

## Data

`back/cmd/import` rebuilds the sites from open data:
- the Ministry of Culture's [Base des lieux culturels ouverts](https://www.data.gouv.fr/datasets/base-des-lieux-culturels-ouverts), updated daily, for places, descriptions and photos;
- [Fréquentation des musées de France](https://www.data.gouv.fr/datasets/frequentation-des-musees-de-france-1) for yearly museum visitors;
- Wikidata, for a Wikimedia Commons photo of sites the ministry has no photo for (matched on Mérimée and Muséofile ids).

It builds `t3.db.new`, then swaps every row of `t3.db` in one transaction, so the running API serves the new data without a restart. It refuses the swap if the new data has under 90% of the current sites.

The cluster runs it every day at 05:30 Paris time (`t3-refresh` CronJob in `tchardonnens/k8s-cluster`, `apps/t3-api.yaml`). By hand:

```sh
cd back && go run ./cmd/import -o t3.db
```

## Deploy

Each push to `main` builds `ghcr.io/tchardonnens/t3-back` and `ghcr.io/tchardonnens/t3-front`. The front build needs the `MAPBOX_ACCESS_TOKEN` repository secret, a public Mapbox token inlined into the page. Both images run on the k3s cluster defined in `tchardonnens/k8s-cluster` (`apps/t3-api.yaml`, `apps/t3-front.yaml`).

Project report: https://thomascdnns.notion.site/Report-Final-Algorithmic-project-f6187ac598a2498683973aaf503013b5?pvs=4
