#!/usr/bin/env python3
"""T3 MCP server: search France's cultural sites and plan trips, with a map rendered as an MCP App."""

import os
import time
import unicodedata
from urllib.parse import quote
from pathlib import Path
from typing import Annotated, Literal

import httpx
from fastmcp import FastMCP
from fastmcp.apps import AppConfig, ResourceCSP
from fastmcp.exceptions import ToolError
from pydantic import Field

BACKEND_URL = os.getenv("T3_BACKEND_URL", "https://api-t3.verycurious.xyz")
HOST = os.getenv("MCP_HOST", "127.0.0.1")
PORT = int(os.getenv("MCP_PORT", "8000"))

MAP_VIEW_URI = "ui://trip-planner/map"
TEMPLATE_DIR = Path(__file__).parent
FIELDS = ("id", "name", "type", "lat", "lng", "city", "department", "region", "visitors", "image", "hours", "labels", "access")

SiteType = Literal["museum", "monument", "garden", "illustrium"]
Label = Literal[
    "unesco", "musee-de-france", "monument-historique", "monument-national",
    "jardin-remarquable", "maison-des-illustres", "architecture-contemporaine",
]

mcp = FastMCP(
    "t3",
    instructions=(
        "T3 knows the 6,600+ cultural sites the French Ministry of Culture lists: museums, historic monuments, "
        "remarkable gardens and 'Maisons des illustres' (houses of famous people), with yearly visitor counts for museums. "
        "Use search_sites to find places, get_site for a description, opening hours (OpenStreetMap syntax), accessibility, "
        "the nearest train station, upcoming events and nearby restaurants and hotels, and plan_trip for a day-by-day itinerary."
    ),
)
client = httpx.AsyncClient(base_url=BACKEND_URL, timeout=30.0)
_sites: tuple[float, list[dict]] = (0.0, [])


def fold(s: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", s.lower()) if unicodedata.category(c) != "Mn")


async def all_sites() -> list[dict]:
    """Every site, most visited first. The data changes once a day, so an hour of cache is plenty."""
    global _sites
    if time.time() - _sites[0] > 3600:
        resp = await client.get("/api/v1/sites")
        resp.raise_for_status()
        _sites = (time.time(), [dict(zip(FIELDS, row)) for row in resp.json()["sites"]])
    return _sites[1]


def maps_url(site: dict) -> str:
    return "https://www.google.com/maps/search/?api=1&query=" + quote(f"{site['name']} {site['city']}")


@mcp.tool(annotations={"readOnlyHint": True})
async def search_sites(
    query: Annotated[str, Field(description="Words in the site's name, e.g. 'louvre', 'château'. Empty matches every site.")] = "",
    place: Annotated[str, Field(description="City, department or region, e.g. 'Lyon', 'Gironde', 'Bretagne'. Empty means all of France.")] = "",
    type: Annotated[SiteType | None, Field(description="Only this kind of site.")] = None,
    label: Annotated[Label | None, Field(description="Only sites with this label, e.g. 'unesco' for World Heritage.")] = None,
    step_free: Annotated[bool, Field(description="Only sites with a step-free entrance.")] = False,
    limit: Annotated[int, Field(ge=1, le=100)] = 20,
) -> dict:
    """Find French cultural sites by name, place, type and label, most visited first."""
    words, where = fold(query).split(), fold(place).strip()
    hits = [
        s for s in await all_sites()
        if (not type or s["type"] == type)
        and (not label or label in (s["labels"] or []))
        and (not step_free or "wheelchair" in (s["access"] or []))
        and (not where or where in (fold(s["city"]), fold(s["department"]), fold(s["region"])))
        and all(w in fold(s["name"]) for w in words)
    ]
    return {"total": len(hits), "sites": [{**s, "google_maps": maps_url(s)} for s in hits[:limit]]}


@mcp.tool(annotations={"readOnlyHint": True})
async def get_site(id: Annotated[int, Field(description="Site id from search_sites or plan_trip.")]) -> dict:
    """Everything about one site: address, descriptions, Wikipedia summary, website, photo, yearly visitors, labels,
    opening hours, accessibility, nearest train station, upcoming events, and the closest restaurants and hotels."""
    resp = await client.get(f"/api/v1/sites/{id}")
    if resp.status_code == 404:
        raise ToolError(f"No site with id {id}")
    resp.raise_for_status()
    site = resp.json()
    return {**site, "google_maps": maps_url(site)}


@mcp.tool(app=AppConfig(resource_uri=MAP_VIEW_URI), annotations={"readOnlyHint": True})
async def plan_trip(
    location: Annotated[str, Field(description="City, department or region, e.g. 'Paris', 'Gironde', 'Bretagne'.")],
    days: Annotated[int, Field(ge=1, le=14)],
    type: Annotated[SiteType, Field(description="Kind of site to visit.")] = "museum",
) -> dict:
    """Plan a multi-day trip: each day starts at the most visited site and follows the nearest next stop. Shows a map when the client supports MCP Apps."""
    resp = await client.post("/api/v1/tsp", json={"location": location, "days": days, "types": type})
    if resp.status_code == 400:
        raise ToolError(f"{resp.json().get('message', 'Bad request')}. Use a French city, department or region name.")
    resp.raise_for_status()
    data = resp.json()
    plan = [[{**s, "google_maps": maps_url(s)} for s in day] for day in data["TSP"] if day]
    if not plan:
        raise ToolError(f"No {type} found in {location}.")
    return {"location": data["Location"], "type": type, "days": plan}


@mcp.resource(
    MAP_VIEW_URI,
    app=AppConfig(
        csp=ResourceCSP(
            resource_domains=["https://unpkg.com", "https://tiles.openfreemap.org"],
            connect_domains=["https://tiles.openfreemap.org"],
        )
    ),
)
def trip_map() -> str:
    """Interactive map of a planned trip."""
    return (
        (TEMPLATE_DIR / "template.html").read_text()
        .replace("__STYLES__", (TEMPLATE_DIR / "style.css").read_text())
        .replace("__SCRIPTS__", (TEMPLATE_DIR / "map.js").read_text())
    )


if __name__ == "__main__":
    mcp.run(transport="http", host=HOST, port=PORT, stateless_http=True)
