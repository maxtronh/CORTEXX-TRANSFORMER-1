"use strict";

const form = document.querySelector("#query-form");
const refreshButton = document.querySelector("#refresh-button");
const applyFiltersButton = document.querySelector("#apply-filters");
const confidenceSelect = document.querySelector("#confidence");
const filterStart = document.querySelector("#filter-start");
const filterEnd = document.querySelector("#filter-end");
const message = document.querySelector("#message");
const emptyState = document.querySelector("#empty-state");
const markers = L.layerGroup();
const map = L.map("map", { zoomControl: true }).setView([38.5, -120.5], 5);
let hasLoadedData = false;
let lastQuery = null;

L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  maxZoom: 19,
}).addTo(map);
markers.addTo(map);

function showMessage(text, kind = "") {
  message.textContent = text;
  message.className = `message ${kind}`.trim();
}

function formatNumber(value, digits = 1) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return "—";
  }
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: digits }).format(value);
}

function filterParams() {
  const params = new URLSearchParams();
  if (confidenceSelect.value) params.set("confidence", confidenceSelect.value);
  if (filterStart.value) params.set("start_date", filterStart.value);
  if (filterEnd.value) params.set("end_date", filterEnd.value);
  return params;
}

async function getJson(url, options) {
  const response = await fetch(url, options);
  const contentType = response.headers.get("content-type") || "";
  const payload = contentType.includes("application/json") ? await response.json() : null;
  if (!response.ok) {
    const detail = payload && typeof payload.detail === "string"
      ? payload.detail
      : `Request failed with HTTP ${response.status}`;
    throw new Error(detail);
  }
  return payload;
}

function popupContent(properties) {
  const container = document.createElement("div");
  const title = document.createElement("div");
  const details = document.createElement("div");
  title.className = "popup-title";
  details.className = "popup-detail";
  title.textContent = properties.confidence_level
    ? `${properties.confidence_level} confidence observation`
    : "Unclassified confidence observation";
  const lines = [
    `Acquired: ${properties.acquired_at_utc || "not provided"}`,
    `Source: ${properties.source || "not provided"}`,
    `Satellite: ${properties.satellite || "not provided"}`,
    `FRP: ${properties.frp_mw == null ? "not reported" : `${properties.frp_mw} MW`}`,
  ];
  details.textContent = lines.join("\n");
  container.append(title, details);
  return container;
}

function markerColor(level) {
  if (level === "high") return "#ef745f";
  if (level === "nominal") return "#e6b458";
  return "#82a7a4";
}

function renderMap(featureCollection) {
  markers.clearLayers();
  const points = [];
  for (const feature of featureCollection.features || []) {
    const coordinates = feature.geometry && feature.geometry.coordinates;
    if (!Array.isArray(coordinates) || coordinates.length < 2) continue;
    const [longitude, latitude] = coordinates;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;
    points.push([latitude, longitude]);
    const frp = Number(feature.properties.frp_mw);
    const radius = Number.isFinite(frp) ? Math.min(9, Math.max(4, 4 + Math.sqrt(frp))) : 5;
    L.circleMarker([latitude, longitude], {
      color: markerColor(feature.properties.confidence_level),
      fillColor: markerColor(feature.properties.confidence_level),
      fillOpacity: 0.78,
      opacity: 0.9,
      radius,
      weight: 1,
    }).bindPopup(popupContent(feature.properties)).addTo(markers);
  }
  if (points.length) {
    map.fitBounds(points, { padding: [24, 24], maxZoom: 10 });
  }
  emptyState.hidden = points.length > 0;
}

function renderTimeline(observations) {
  const timeline = document.querySelector("#timeline");
  timeline.replaceChildren();
  if (!observations.length) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "No observations match the selected filters.";
    timeline.append(empty);
    return;
  }
  const maxCount = Math.max(...observations.map((item) => item.count));
  for (const item of observations) {
    const group = document.createElement("div");
    const barWrap = document.createElement("div");
    const bar = document.createElement("div");
    const label = document.createElement("span");
    group.className = "timeline-item";
    barWrap.className = "timeline-bar-wrap";
    bar.className = "timeline-bar";
    bar.style.height = `${Math.max(5, (item.count / maxCount) * 55)}px`;
    bar.title = `${item.count} observations`;
    label.textContent = item.date.slice(5);
    barWrap.append(bar);
    group.append(barWrap, label);
    timeline.append(group);
  }
}

function setExportLinks(params) {
  const suffix = params.toString() ? `?${params}` : "";
  for (const id of ["export-csv", "export-geojson"]) {
    const link = document.querySelector(`#${id}`);
    link.href = `/api/v1/export/${id === "export-csv" ? "csv" : "geojson"}${suffix}`;
    link.classList.remove("disabled");
    link.removeAttribute("aria-disabled");
  }
}

async function applyCurrentFilters() {
  if (!hasLoadedData) {
    showMessage("Fetch an observation set before applying filters.", "error");
    return;
  }
  const params = filterParams();
  const suffix = params.toString() ? `?${params}` : "";
  try {
    const [fires, summary, timeline, clusters] = await Promise.all([
      getJson(`/api/v1/fires${suffix}`),
      getJson(`/api/v1/fires/summary${suffix}`),
      getJson(`/api/v1/fires/timeline${suffix}`),
      getJson(`/api/v1/fires/clusters${suffix}`),
    ]);
    renderMap(fires);
    document.querySelector("#metric-observations").textContent =
      formatNumber(summary.observation_count, 0);
    document.querySelector("#metric-frp").textContent =
      summary.mean_frp_mw == null ? "—" : `${formatNumber(summary.mean_frp_mw)} MW`;
    document.querySelector("#metric-clusters").textContent =
      formatNumber(clusters.cluster_count, 0);
    document.querySelector("#metric-rejected").textContent =
      formatNumber(summary.query.rejected_rows, 0);
    renderTimeline(timeline.observations || []);
    setExportLinks(params);
    showMessage(
      `${summary.observation_count} satellite observation(s) shown. Clusters describe nearby points, not fire incidents.`,
      "success",
    );
  } catch (error) {
    showMessage(error.message || "Unable to load the filtered observations.", "error");
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!form.reportValidity()) return;
  const values = new FormData(form);
  const request = {
    source: values.get("source"),
    west: Number(values.get("west")),
    south: Number(values.get("south")),
    east: Number(values.get("east")),
    north: Number(values.get("north")),
    days: Number(values.get("days")),
  };
  if (values.get("start_date")) request.start_date = values.get("start_date");

  refreshButton.disabled = true;
  refreshButton.querySelector("span:last-child").textContent = "Fetching…";
  showMessage("Requesting the selected FIRMS product. The MAP_KEY stays on the server.");
  try {
    lastQuery = await getJson("/api/v1/fires/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    });
    hasLoadedData = true;
    emptyState.hidden = true;
    await applyCurrentFilters();
    const dateText = lastQuery.start_date
      ? `from ${lastQuery.start_date} · ${lastQuery.days} day(s)`
      : `latest ${lastQuery.days} day(s)`;
    document.querySelector("#query-summary").textContent =
      `${lastQuery.source} · ${dateText} · retrieved ${lastQuery.retrieved_at_utc}`;
  } catch (error) {
    showMessage(error.message || "FIRMS refresh failed.", "error");
  } finally {
    refreshButton.disabled = false;
    refreshButton.querySelector("span:last-child").textContent = "Fetch observations";
  }
});

applyFiltersButton.addEventListener("click", applyCurrentFilters);

getJson("/health")
  .then((health) => {
    const status = document.querySelector("#api-status");
    status.textContent = health.firms_map_key_configured
      ? "API ready · FIRMS key configured"
      : "API ready · FIRMS key not configured";
    document.querySelector(".live-dot").classList.add("ready");
  })
  .catch(() => {
    document.querySelector("#api-status").textContent = "API unavailable";
    showMessage("The API health check failed. Check that the local server is running.", "error");
  });
