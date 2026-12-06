# T3 MCP server

An MCP server over the T3 API, for agents. It is hosted at https://map.verycurious.xyz/mcp (Streamable HTTP, no key). See the root README to install it.

## Tools

| Tool | Parameters | Returns |
|------|------------|---------|
| `search_sites` | `query` (words in the name), `place` (city, department or region), `type`, `label`, `step_free`, `limit` (1 to 100, default 20) | Matching sites, most visited first, and the total count |
| `get_site` | `id` | Address, descriptions, Wikipedia summary, website, photo, yearly visitors, labels, opening hours, accessibility, nearest station, upcoming events, nearby restaurants and hotels |
| `plan_trip` | `location`, `days` (1 to 14), `type` (default `museum`) | The sites to visit, day by day |

`type` is one of `museum`, `monument`, `garden` or `illustrium` (Maisons des illustres). `label` is one of `unesco`, `musee-de-france`, `monument-historique`, `monument-national`, `jardin-remarquable`, `maison-des-illustres` or `architecture-contemporaine`. Every site comes with a `google_maps` link.

`plan_trip` is an MCP App: clients that render apps, such as Claude Desktop, show the itinerary on a MapLibre map (`ui://trip-planner/map`) with OpenFreeMap tiles, which need no token.

## Run locally

```sh
uv run server.py
```

It listens on http://127.0.0.1:8000/mcp.

| Variable | Default | Description |
|----------|---------|-------------|
| `T3_BACKEND_URL` | `https://api-t3.verycurious.xyz` | Base URL of the Go API |
| `MCP_HOST` | `127.0.0.1` | Address to bind |
| `MCP_PORT` | `8000` | Port to listen on |
