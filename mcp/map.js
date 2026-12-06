import { App } from "https://unpkg.com/@modelcontextprotocol/ext-apps@0.4.0/app-with-deps";

let map = null;
let currentTsp = [];

// ── Shared rendering logic ────────────────────────────────────────────────────

const COLORS = ["#1d4ed8", "#dc2626", "#059669", "#d97706", "#7c3aed", "#0891b2", "#db2777", "#4b5563"];

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function renderTrip({ location, days: tsp }) {
  const colors = COLORS;
  currentTsp = tsp;

  document.getElementById("trip-title").textContent = location;
  document.getElementById("trip-meta").textContent =
    `${tsp.length}-day itinerary · ${tsp.flat().length} sites`;

  buildSidebar(tsp, colors);
  initMap(tsp, colors);
}

function buildSidebar(tsp, colors) {
  const body = document.getElementById("sidebar-body");
  body.innerHTML = "";

  tsp.forEach((day, i) => {
    const color = colors[i % colors.length];
    const block = document.createElement("div");
    block.className = "day-block";

    const header = document.createElement("div");
    header.className = "day-header";
    header.style.borderLeft = `4px solid ${color}`;
    header.innerHTML = `<span>Day ${i + 1}</span><span class="day-count">${day.length} sites</span>`;
    header.addEventListener("click", () => focusDay(i));
    block.appendChild(header);

    day.forEach((site, j) => {
      const meta = [site.type, site.city].filter(Boolean).join(" · ");
      const item = document.createElement("div");
      item.className = "site-item";
      item.innerHTML = `
        <span class="site-num" style="background:${color}">${j + 1}</span>
        <div>
          <div class="site-name">${esc(site.name)}</div>
          <div class="site-meta">${esc(meta)}</div>
        </div>`;
      item.addEventListener("click", () => focusSite(site.lng, site.lat, i, j));
      block.appendChild(item);
    });

    body.appendChild(block);
  });
}

function initMap(tsp, colors) {
  if (map) map.remove();

  const allSites = tsp.flat();
  const centerLng = allSites.reduce((s, p) => s + p.lng, 0) / allSites.length;
  const centerLat = allSites.reduce((s, p) => s + p.lat, 0) / allSites.length;

  map = new maplibregl.Map({
    container: "map",
    style: "https://tiles.openfreemap.org/styles/positron",
    center: [centerLng, centerLat],
    zoom: 11,
  });

  map.addControl(new maplibregl.NavigationControl(), "top-right");
  map.addControl(new maplibregl.ScaleControl({ maxWidth: 120, unit: "metric" }));

  map.on("load", () => {
    tsp.forEach((day, di) => {
      const color = colors[di % colors.length];

      if (day.length > 1) {
        const coords = day.map(s => [s.lng, s.lat]);
        map.addSource(`route-${di}`, {
          type: "geojson",
          data: { type: "Feature", geometry: { type: "LineString", coordinates: coords } },
        });
        map.addLayer({
          id: `route-${di}`,
          type: "line",
          source: `route-${di}`,
          paint: { "line-color": color, "line-width": 3, "line-opacity": 0.7 },
        });
      }

      day.forEach((site, si) => {
        const el = document.createElement("div");
        Object.assign(el.style, {
          width: "26px", height: "26px", borderRadius: "50%",
          background: color, border: "2.5px solid #fff",
          boxShadow: "0 2px 8px rgba(0,0,0,.28)", cursor: "pointer",
          display: "flex", alignItems: "center", justifyContent: "center",
          fontSize: "11px", fontWeight: "700", color: "#fff", fontFamily: "sans-serif",
        });
        el.textContent = si + 1;

        const descHtml = site.description
          ? `<div class="popup-desc">${esc(site.description)}</div>` : "";
        const linkHtml = site.website
          ? `<a class="popup-link" href="${esc(site.website)}" target="_blank">Visit website →</a>` : "";

        const popup = new maplibregl.Popup({ offset: 16, maxWidth: "260px", closeButton: false })
          .setHTML(`
            <div class="popup-header" style="background:${color}">Day ${di + 1} — stop ${si + 1}</div>
            <div class="popup-body">
              <div class="popup-title">${esc(site.name)}</div>
              <div class="popup-type">${esc(site.type)}</div>
              <div class="popup-city">${esc(site.city)}</div>
              ${descHtml}
              ${linkHtml}
            </div>`);

        new maplibregl.Marker({ element: el })
          .setLngLat([site.lng, site.lat])
          .setPopup(popup)
          .addTo(map);
      });
    });

    fitAll(tsp);
  });
}

function fitAll(tsp) {
  const coords = tsp.flat().map(s => [s.lng, s.lat]);
  if (!coords.length) return;
  const bounds = coords.reduce(
    (b, c) => b.extend(c),
    new maplibregl.LngLatBounds(coords[0], coords[0])
  );
  map.fitBounds(bounds, { padding: 60, maxZoom: 14 });
}

function focusDay(di) {
  if (!map || !currentTsp.length) return;
  const day = currentTsp[di];
  if (!day?.length) return;

  const bounds = day.reduce(
    (b, s) => b.extend([s.lng, s.lat]),
    new maplibregl.LngLatBounds([day[0].lng, day[0].lat], [day[0].lng, day[0].lat])
  );
  map.fitBounds(bounds, { padding: 80, maxZoom: 14, duration: 900 });

  currentTsp.forEach((_, i) => {
    if (map.getLayer(`route-${i}`)) {
      map.setPaintProperty(`route-${i}`, "line-opacity", i === di ? 1 : 0.15);
      map.setPaintProperty(`route-${i}`, "line-width", i === di ? 5 : 1.5);
    }
  });
}

function focusSite(lng, lat, di, si) {
  if (!map || !currentTsp.length) return;
  focusDay(di);
  map.flyTo({ center: [lng, lat], zoom: 15, duration: 800 });

  const allItems = document.querySelectorAll(".site-item");
  allItems.forEach(el => el.classList.remove("active"));
  let idx = 0;
  currentTsp.forEach((day, d) => day.forEach((_, s) => {
    if (d === di && s === si) allItems[idx]?.classList.add("active");
    idx++;
  }));
}

// ── Entry point ───────────────────────────────────────────────────────────────

const app = new App({ name: "T3 Trip Planner", version: "1.0.0" });

app.ontoolresult = (result) => {
  const text = result.content?.find(c => c.type === "text")?.text;
  const trip = result.structuredContent ?? (text && JSON.parse(text));
  if (trip?.days) renderTrip(trip);
};

await app.connect();
