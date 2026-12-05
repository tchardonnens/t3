# T3: Tailored Tourist Tours

Helps tourist agencies propose trips that fit a tourist's place and time constraints.

- `back/`: Go API that plans multi-day itineraries over a SQLite database of French tourist sites. Served at https://api-t3.verycurious.xyz. See [back/README.md](back/README.md).
- `front/`: Next.js map UI that calls the API. Served at https://map.verycurious.xyz.

## Data

`back/cmd/import` rebuilds the sites database from the Ministry of Culture's open data on data.gouv.fr: the [Base des lieux culturels ouverts](https://www.data.gouv.fr/datasets/base-des-lieux-culturels-ouverts) (updated daily) for places, photos and descriptions, and [Fréquentation des musées de France](https://www.data.gouv.fr/datasets/frequentation-des-musees-de-france-1) for yearly museum visitors. Trips start from the most visited site.

```sh
cd back && go run ./cmd/import -o t3.db
scp t3.db vps:/home/debian/t3/t3.db.new && ssh vps 'mv ~/t3/t3.db.new ~/t3/t3.db && sudo k3s kubectl -n apps rollout restart deploy/t3-api'
```

## Deploy

Each push to `main` builds `ghcr.io/tchardonnens/t3-back` and `ghcr.io/tchardonnens/t3-front`. The front build needs the `MAPBOX_ACCESS_TOKEN` repository secret, a public Mapbox token inlined into the page. Both images run on the k3s cluster defined in `tchardonnens/k8s-cluster` (`apps/t3-api.yaml`, `apps/t3-front.yaml`).

Project report: https://thomascdnns.notion.site/Report-Final-Algorithmic-project-f6187ac598a2498683973aaf503013b5?pvs=4
