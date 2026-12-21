(() => {
  "use strict";
  // Ordered to match PROJECT_DIAGRAMS_INDEX.md. A catalog entry is not an integration.
  const projects = [
    "Wildfire Intelligence AI", "Agricultural Intelligence AI", "Flood Intelligence AI",
    "Coastal Intelligence AI", "Urban Heat Intelligence AI", "Air Quality Intelligence AI",
    "NEO Analytics", "Water Resource Intelligence AI", "Landslide Susceptibility AI",
    "Space Life Science AI", "Methane Intelligence AI", "Marine Ecosystem Intelligence AI",
    "Snow & Glacier Intelligence AI", "Coral Reef Environmental Stress AI",
    "Dust Storm & Aerosol Intelligence AI", "Ocean Environmental Intelligence AI",
    "Solar Energy Site Intelligence AI", "Land Subsidence & Ground Change Intelligence AI",
    "Forest Carbon & Ecosystem Intelligence AI", "Urban Growth & Infrastructure Intelligence AI",
  ];
  const list = document.getElementById("project-list");
  const filter = document.getElementById("project-filter");
  const counter = document.getElementById("catalog-count");
  const rows = projects.map((name, index) => {
    const row = document.createElement("li");
    const number = String(index + 1).padStart(2, "0");
    const integrated = index === 0;
    row.className = integrated ? "project active" : "project";
    const code = document.createElement("span");
    code.className = "number";
    code.textContent = number;
    const title = document.createElement(integrated ? "a" : "span");
    title.textContent = name;
    if (integrated) {
      title.href = "#workspace";
      title.setAttribute("aria-current", "page");
    }
    const state = document.createElement("span");
    state.className = "state";
    state.textContent = integrated ? "Integrated" : "Not yet integrated";
    row.append(code, title, state);
    list.append(row);
    return { row, search: [number, name].join(" ").toLowerCase() };
  });
  filter.addEventListener("input", () => {
    const query = filter.value.trim().toLowerCase();
    let visible = 0;
    for (const { row, search } of rows) {
      row.hidden = !search.includes(query);
      if (!row.hidden) visible += 1;
    }
    counter.textContent = query ? visible + " of " + projects.length + " projects shown" : "20 projects · 1 integrated";
  });
})();
