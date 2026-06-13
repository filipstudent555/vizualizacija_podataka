const DATA_URL = "data/economic_data.csv";
const CRISES_URL = "data/crises.json";
const WORLD_GEOJSON_URL = "https://cdn.jsdelivr.net/gh/holtzy/D3-graph-gallery@master/DATA/world.geojson";

const indicators = {
  gdp_growth: { label: "Rast BDP-a", unit: "%", better: "higher" },
  inflation: { label: "Inflacija", unit: "%", better: "lower" },
  unemployment: { label: "Nezaposlenost", unit: "%", better: "lower" }
};

const fixedCountryOptions = ["Germany", "United States", "China", "Japan", "Croatia", "Brazil"];
const defaultCountries = [...fixedCountryOptions];
const color = d3.scaleOrdinal(d3.schemeTableau10);

const state = {
  data: [],
  crises: [],
  world: null,
  selectedIndicator: "gdp_growth",
  selectedCountries: new Set(defaultCountries),
  selectedYear: 1990,
  selectedCrisisName: null,
  selectedMapCountry: null,
  playing: false,
  mapZoom: null,
  timer: null
};

const els = {
  indicator: d3.select("#indicator-select"),
  countries: d3.select("#country-checkboxes"),
  crisisButtons: d3.select("#crisis-buttons"),
  slider: d3.select("#year-slider"),
  yearValue: d3.select("#year-value"),
  activeYear: d3.select("#active-year-label"),
  activeCrisis: d3.select("#active-crisis-label"),
  crisisDescription: d3.select("#crisis-description"),
  crisisDescriptionBlock: d3.select("#crisis-description-block"),
  mapInfo: d3.select("#map-country-info"),
  play: d3.select("#play-button"),
  reset: d3.select("#reset-button"),
  tooltip: d3.select("#tooltip"),
  selectedBarChart: d3.select("#selected-bar-chart")
};

Promise.all([
  d3.csv(DATA_URL, parseRow),
  d3.json(CRISES_URL),
  d3.json(WORLD_GEOJSON_URL)
]).then(([data, crises, world]) => {
  state.data = data.filter(d => d.country_name && Number.isFinite(d.year));
  state.crises = crises;
  state.world = world;

  const years = [...new Set(state.data.map(d => d.year))].sort(d3.ascending);
  state.selectedYear = years[0] ?? 1990;
  els.slider.attr("min", d3.min(years)).attr("max", d3.max(years)).property("value", state.selectedYear);

  setupControls();
  updateAll();
}).catch(error => {
  console.error(error);
  d3.select("body").append("pre")
    .style("padding", "20px")
    .style("color", "#fecaca")
    .text("Greška pri učitavanju podataka. Provjeri da postoji data/economic_data.csv i data/crises.json.\n\n" + error);
});

function parseRow(d) {
  return {
    country_code: d.country_code,
    country_name: d.country_name,
    region: d.region,
    year: +d.year,
    gdp_growth: toNumber(d.gdp_growth),
    inflation: toNumber(d.inflation),
    unemployment: toNumber(d.unemployment)
  };
}

function toNumber(value) {
  if (value === null || value === undefined || value === "") return NaN;
  const n = +String(value).replace(",", ".");
  return Number.isFinite(n) ? n : NaN;
}

function setupControls() {
  const availableCountries = new Set(state.data.map(d => d.country_name));
  const countries = [...new Set([...fixedCountryOptions, ...state.selectedCountries])]
    .filter(country => availableCountries.has(country));

  const labels = els.countries.selectAll("label")
    .data(countries, d => d)
    .join("label");

  labels.html("");
  labels.append("input")
    .attr("type", "checkbox")
    .property("checked", d => state.selectedCountries.has(d))
    .on("change", (event, d) => {
      if (event.target.checked) state.selectedCountries.add(d);
      else state.selectedCountries.delete(d);
      updateAll();
    });
  labels.append("span").text(d => d);

  const crisisButtons = els.crisisButtons.selectAll("button.crisis-button")
    .data(state.crises, d => d.name)
    .join("button")
    .attr("type", "button")
    .attr("class", d => `crisis-button${state.selectedCrisisName === d.name ? " active" : ""}`)
    .text(d => `${d.name} (${d.start}–${d.end})`)
    .on("click", (event, d) => {
      state.selectedCrisisName = state.selectedCrisisName === d.name ? null : d.name;
      if (state.selectedCrisisName) {
        state.selectedYear = d.start;
        els.slider.property("value", state.selectedYear);
      }
      setupControls();
      updateAll();
    });

  els.indicator.on("change", event => {
    state.selectedIndicator = event.target.value;
    updateAll();
  });


  els.slider.on("input", event => {
    state.selectedYear = +event.target.value;
    updateAll();
  });

  els.play.on("click", toggleAnimation);

  els.reset.on("click", () => {
    state.selectedIndicator = "gdp_growth";
    state.selectedCountries = new Set(defaultCountries);
    state.selectedCrisisName = null;
    state.selectedMapCountry = null;
    state.selectedYear = +els.slider.attr("min");
    els.indicator.property("value", state.selectedIndicator);

    els.slider.property("value", state.selectedYear);
    setupControls();
    updateAll();
  });
}

function updateAll() {
  els.yearValue.text(state.selectedYear);
  els.activeYear.text(state.selectedYear);

  const crisisForYear = getCrisisForYear(state.selectedYear);

  els.activeCrisis.text(crisisForYear ? crisisForYear.name : "");
  els.crisisDescription.text(crisisForYear ? crisisForYear.description : "");
  els.crisisDescriptionBlock.classed("empty", !crisisForYear);

  updateLineChart();
  updateSelectedCountriesBarChart();
  updateMap();
  updateSummary();
}

function getSelectedCrisis() {
  if (!state.selectedCrisisName) {
    return null;
  }

  return state.crises.find(c => c.name === state.selectedCrisisName) || null;
}

function getCrisisForYear(year) {
  return state.crises.find(c => year >= c.start && year <= c.end);
}

function indicatorValue(d) {
  return d[state.selectedIndicator];
}

function updateLineChart() {
  const svg = d3.select("#line-chart");
  const { width, height } = getSvgSize(svg, 760, 430);
  const margin = { top: 34, right: 120, bottom: 48, left: 64 };
  const innerW = width - margin.left - margin.right;
  const innerH = height - margin.top - margin.bottom;
  svg.attr("viewBox", `0 0 ${width} ${height}`);

  const data = state.data.filter(d => state.selectedCountries.has(d.country_name) && Number.isFinite(indicatorValue(d)));
  const years = d3.extent(state.data, d => d.year);
  const yExtent = d3.extent(data, indicatorValue);
  const pad = Math.max(1, (yExtent[1] - yExtent[0]) * 0.12 || 1);

  const x = d3.scaleLinear().domain(years).range([0, innerW]);
  const yDomain = [yExtent[0] - pad, yExtent[1] + pad];
  const y = d3.scaleLinear().domain(yDomain).nice().range([innerH, 0]);

  const root = svg.selectAll("g.chart-root").data([null]).join("g").attr("class", "chart-root").attr("transform", `translate(${margin.left},${margin.top})`);

  root.selectAll("g.grid-y").data([null]).join("g")
    .attr("class", "grid grid-y")
    .transition().duration(450)
    .call(d3.axisLeft(y).tickSize(-innerW).tickFormat(""));

  root.selectAll("g.x-axis").data([null]).join("g")
    .attr("class", "axis x-axis")
    .attr("transform", `translate(0,${innerH})`)
    .transition().duration(450)
    .call(d3.axisBottom(x).tickFormat(d3.format("d")).ticks(8));

  root.selectAll("g.y-axis").data([null]).join("g")
    .attr("class", "axis y-axis")
    .transition().duration(450)
    .call(d3.axisLeft(y).ticks(7));

  const selectedCrisis = getSelectedCrisis();
  const bandData = selectedCrisis ? [selectedCrisis] : [];

  root.selectAll("rect.crisis-band")
    .data(bandData, d => d.name)
    .join(
      enter => enter.append("rect")
        .attr("class", "crisis-band")
        .attr("y", 0)
        .attr("height", innerH)
        .attr("x", d => x(d.start))
        .attr("width", d => Math.max(3, x(d.end + 0.95) - x(d.start)))
        .attr("opacity", 0)
        .call(enter => enter.transition()
          .duration(350)
          .attr("opacity", 0.75)
        ),

      update => update.call(update => update.transition()
        .duration(350)
        .attr("x", d => x(d.start))
        .attr("width", d => Math.max(3, x(d.end + 0.95) - x(d.start)))
        .attr("opacity", 0.75)
      ),

      exit => exit.call(exit => exit.transition()
        .duration(250)
        .attr("opacity", 0)
        .remove()
      )
    );

  root.selectAll("text.crisis-label")
    .data(bandData, d => d.name)
    .join(
      enter => enter.append("text")
        .attr("class", "crisis-label")
        .attr("y", -10)
        .attr("x", d => x(d.start) + 6)
        .attr("opacity", 0)
        .text(d => d.name)
        .call(enter => enter.transition()
          .duration(350)
          .attr("opacity", 1)
        ),

      update => update.call(update => update.transition()
        .duration(350)
        .attr("x", d => x(d.start) + 6)
        .attr("opacity", 1)
        .text(d => d.name)
      ),

      exit => exit.call(exit => exit.transition()
        .duration(250)
        .attr("opacity", 0)
        .remove()
      )
    );

  const grouped = d3.groups(data, d => d.country_name).map(([country, values]) => ({
    country,
    values: values.sort((a, b) => d3.ascending(a.year, b.year))
  }));

  const line = d3.line()
    .defined(d => Number.isFinite(indicatorValue(d)))
    .x(d => x(d.year))
    .y(d => y(indicatorValue(d)));

  root.selectAll("path.country-line")
    .data(grouped, d => d.country)
    .join(
      enter => enter.append("path").attr("class", "country-line").attr("stroke", d => color(d.country)).attr("d", d => line(d.values)).attr("opacity", 0).call(e => e.transition().duration(450).attr("opacity", 1)),
      update => update.call(u => u.transition().duration(650).attr("stroke", d => color(d.country)).attr("d", d => line(d.values))),
      exit => exit.transition().duration(250).attr("opacity", 0).remove()
    );

  const points = root.selectAll("circle.country-point")
    .data(data.filter(d => d.year === state.selectedYear), d => `${d.country_name}-${d.year}`);

  points.join(
    enter => enter.append("circle")
      .attr("class", "country-point")
      .attr("r", 0)
      .attr("fill", d => color(d.country_name))
      .attr("cx", d => x(d.year))
      .attr("cy", d => y(indicatorValue(d)))
      .call(e => e.transition().duration(450).attr("r", 5)),
    update => update.call(u => u.transition().duration(450).attr("cx", d => x(d.year)).attr("cy", d => y(indicatorValue(d))).attr("fill", d => color(d.country_name))),
    exit => exit.transition().duration(250).attr("r", 0).remove()
  )
  .on("mousemove", showTooltip)
  .on("mouseleave", hideTooltip);

  const legend = root.selectAll("g.legend-line").data(grouped, d => d.country).join("g").attr("class", "legend-line");
  legend.transition().duration(450).attr("transform", (d, i) => `translate(${innerW + 18},${i * 22})`);
  legend.selectAll("circle").data(d => [d]).join("circle").attr("r", 5).attr("fill", d => color(d.country));
  legend.selectAll("text").data(d => [d]).join("text").attr("x", 10).attr("y", 4).attr("fill", "#cbd5e1").attr("font-size", 12).text(d => d.country);

  root.selectAll("text.y-label").data([null]).join("text")
    .attr("class", "chart-title-small y-label")
    .attr("transform", "rotate(-90)")
    .attr("x", -innerH / 2)
    .attr("y", -46)
    .attr("text-anchor", "middle")
    .text(`${indicators[state.selectedIndicator].label} (${indicators[state.selectedIndicator].unit})`);
}

function updateMap() {
  const svg = d3.select("#world-map");
  const { width, height } = getSvgSize(svg, 760, 460);
  svg.attr("viewBox", `0 0 ${width} ${height}`);

  const projection = d3.geoNaturalEarth1().fitSize([width, height], state.world);
  const path = d3.geoPath(projection);

  const zoomLayer = svg.selectAll("g.map-zoom-layer").data([null]).join("g").attr("class", "map-zoom-layer");
  const countryLayer = zoomLayer.selectAll("g.country-layer").data([null]).join("g").attr("class", "country-layer");

  const yearData = new Map(
    state.data
      .filter(d => d.year === state.selectedYear && Number.isFinite(indicatorValue(d)))
      .map(d => [normalizeName(d.country_name), d])
  );

  const values = [...yearData.values()].map(indicatorValue);
  const domain = d3.extent(values);
  const safeDomain = Number.isFinite(domain[0]) && Number.isFinite(domain[1]) ? domain : [0, 1];
  const mapColor = state.selectedIndicator === "gdp_growth"
    ? d3.scaleDiverging(safeDomain[0] < 0 && safeDomain[1] > 0 ? [safeDomain[0], 0, safeDomain[1]] : [safeDomain[0], (safeDomain[0] + safeDomain[1]) / 2, safeDomain[1]], d3.interpolateRdYlGn)
    : d3.scaleSequential(safeDomain, d3.interpolateYlOrRd);

  const zoom = d3.zoom()
    .scaleExtent([1, 8])
    .on("zoom", event => {
      zoomLayer.attr("transform", event.transform);
    });
  state.mapZoom = zoom;
  svg.call(zoom);
  svg.on("dblclick.zoom", null);
  svg.on("dblclick", event => {
    event.preventDefault();
    resetMapZoom(svg);
  });

  countryLayer.selectAll("path.map-country")
    .data(state.world.features, d => d.properties.name)
    .join("path")
    .attr("class", feature => {
      const datum = yearData.get(normalizeName(feature.properties.name));
      return `map-country${datum && datum.country_name === state.selectedMapCountry ? " selected" : ""}`;
    })
    .attr("d", path)
    .on("mousemove", (event, feature) => {
      const datum = yearData.get(normalizeName(feature.properties.name));
      if (datum) showTooltip(event, datum);
      else showTextTooltip(event, `<strong>${feature.properties.name}</strong><br>Nema podataka za ${state.selectedYear}.`);
    })
    .on("mouseleave", hideTooltip)
    .on("click", (event, feature) => {
      event.stopPropagation();
      const datum = yearData.get(normalizeName(feature.properties.name));
      if (!datum) return;
      state.selectedMapCountry = datum.country_name;
      updateMapCountryInfo(datum);
      zoomToFeature(svg, feature, path, width, height);
      countryLayer.selectAll("path.map-country")
        .classed("selected", f => yearData.get(normalizeName(f.properties.name))?.country_name === state.selectedMapCountry);
    })
    .transition().duration(650)
    .attr("fill", feature => {
      const datum = yearData.get(normalizeName(feature.properties.name));
      return datum ? mapColor(indicatorValue(datum)) : "#202b3d";
    })
    .attr("opacity", feature => {
      const datum = yearData.get(normalizeName(feature.properties.name));
      return datum ? 0.92 : 0.52;
    });

  const selectedDatum = state.selectedMapCountry
    ? state.data.find(d => d.country_name === state.selectedMapCountry && d.year === state.selectedYear)
    : null;
  updateMapCountryInfo(selectedDatum);

  drawLegend(svg, width, height, mapColor, safeDomain);
}

function zoomToFeature(svg, feature, path, width, height) {
  const bounds = path.bounds(feature);
  const dx = bounds[1][0] - bounds[0][0];
  const dy = bounds[1][1] - bounds[0][1];
  const x = (bounds[0][0] + bounds[1][0]) / 2;
  const y = (bounds[0][1] + bounds[1][1]) / 2;
  const scale = Math.max(1, Math.min(8, 0.82 / Math.max(dx / width, dy / height)));
  const translate = [width / 2 - scale * x, height / 2 - scale * y];
  svg.transition().duration(750).call(
    state.mapZoom.transform,
    d3.zoomIdentity.translate(translate[0], translate[1]).scale(scale)
  );
}

function resetMapZoom(svg) {
  state.selectedMapCountry = null;
  updateMapCountryInfo(null);
  if (state.mapZoom) {
    svg.transition().duration(650).call(state.mapZoom.transform, d3.zoomIdentity);
  }
  svg.selectAll("path.map-country").classed("selected", false);
}

function updateMapCountryInfo(datum) {
  if (!datum) {
    els.mapInfo.html("Klikni na državu na karti za prikaz rasta BDP-a, inflacije i nezaposlenosti u odabranoj godini.");
    return;
  }

  const gdp = formatValue(datum.gdp_growth);
  const inflation = formatValue(datum.inflation);
  const unemployment = formatValue(datum.unemployment);

  els.mapInfo.html(`
    <strong>${datum.country_name}</strong> • ${datum.year}
    <div class="map-values">
      <div class="metric"><span>Rast BDP-a</span><b>${gdp}</b></div>
      <div class="metric"><span>Inflacija</span><b>${inflation}</b></div>
      <div class="metric"><span>Nezaposlenost</span><b>${unemployment}</b></div>
    </div>
  `);
}

function drawLegend(svg, width, height, scale, domain) {
  const legendW = 190;
  const legendH = 10;
  const x0 = 24;
  const y0 = height - 34;

  const defs = svg.selectAll("defs").data([null]).join("defs");
  const grad = defs.selectAll("linearGradient#map-gradient").data([null]).join("linearGradient")
    .attr("id", "map-gradient").attr("x1", "0%").attr("x2", "100%");

  const stops = d3.range(0, 1.001, 0.1).map(t => ({ offset: `${t * 100}%`, color: scale(domain[0] + t * (domain[1] - domain[0])) }));
  grad.selectAll("stop").data(stops).join("stop").attr("offset", d => d.offset).attr("stop-color", d => d.color);

  const legend = svg.selectAll("g.legend").data([null]).join("g").attr("class", "legend");
  legend.selectAll("rect").data([null]).join("rect")
    .attr("x", x0).attr("y", y0).attr("width", legendW).attr("height", legendH)
    .attr("rx", 5).attr("fill", "url(#map-gradient)");
  legend.selectAll("text.min").data([null]).join("text").attr("class", "min").attr("x", x0).attr("y", y0 + 26).text(formatValue(domain[0]));
  legend.selectAll("text.max").data([null]).join("text").attr("class", "max").attr("x", x0 + legendW).attr("y", y0 + 26).attr("text-anchor", "end").text(formatValue(domain[1]));
}

function updateSummary() {
  const data = state.data.filter(d => d.year === state.selectedYear && Number.isFinite(indicatorValue(d)));
  const sortedAsc = [...data].sort((a, b) => d3.ascending(indicatorValue(a), indicatorValue(b)));
  const sortedDesc = [...data].sort((a, b) => d3.descending(indicatorValue(a), indicatorValue(b)));
  const avg = d3.mean(data, indicatorValue);
  const selected = state.data.filter(d => state.selectedCountries.has(d.country_name) && d.year === state.selectedYear && Number.isFinite(indicatorValue(d)));

  const cards = [
    { title: "Prosjek svih država", value: formatValue(avg), note: `${data.length} država s dostupnim podatkom` },
    { title: "Najniža vrijednost", value: sortedAsc[0] ? `${sortedAsc[0].country_name}: ${formatValue(indicatorValue(sortedAsc[0]))}` : "N/A", note: `godina ${state.selectedYear}` },
    { title: "Najviša vrijednost", value: sortedDesc[0] ? `${sortedDesc[0].country_name}: ${formatValue(indicatorValue(sortedDesc[0]))}` : "N/A", note: `godina ${state.selectedYear}` },
    { title: "Odabrane države", value: selected.length ? formatValue(d3.mean(selected, indicatorValue)) : "N/A", note: "prosjek selekcije na linijskom grafu" }
  ];

  const card = d3.select("#summary-cards").selectAll("div.summary-card").data(cards).join("div").attr("class", "summary-card");
  card.html(d => `<span>${d.title}</span><strong>${d.value}</strong><small>${d.note}</small>`);
}

function toggleAnimation() {
  state.playing = !state.playing;
  els.play.text(state.playing ? "⏸ Zaustavi animaciju" : "▶ Pokreni animaciju");

  if (state.playing) {
    const minYear = +els.slider.attr("min");
    const maxYear = +els.slider.attr("max");
    state.timer = d3.interval(() => {
      state.selectedYear = state.selectedYear >= maxYear ? minYear : state.selectedYear + 1;
      els.slider.property("value", state.selectedYear);
      updateAll();
    }, 950);
  } else if (state.timer) {
    state.timer.stop();
    state.timer = null;
  }
}

function showTooltip(event, d) {
  const crisis = getCrisisForYear(d.year);
  const html = `<strong>${d.country_name}</strong><br>${d.year}<br>${indicators[state.selectedIndicator].label}: <strong>${formatValue(indicatorValue(d))}</strong>${crisis ? `<br><em>${crisis.name}</em>` : ""}`;
  showTextTooltip(event, html);
}

function showTextTooltip(event, html) {
  els.tooltip
    .property("hidden", false)
    .html(html)
    .style("left", `${event.clientX + 14}px`)
    .style("top", `${event.clientY + 14}px`);
}

function hideTooltip() {
  els.tooltip.property("hidden", true);
}

function formatValue(v) {
  if (!Number.isFinite(v)) return "N/A";
  return `${d3.format("+.2f")(v)}%`;
}

function getSvgSize(svg, fallbackW, fallbackH) {
  const node = svg.node();
  const rect = node.getBoundingClientRect();
  return { width: Math.max(320, rect.width || fallbackW), height: Math.max(300, rect.height || fallbackH) };
}

function normalizeName(name) {
  const aliases = {
    "United States of America": "United States",
    "USA": "United States",
    "Russian Federation": "Russia",
    "Czechia": "Czech Republic",
    "Korea, Rep.": "South Korea",
    "Republic of Korea": "South Korea",
    "Iran, Islamic Rep.": "Iran",
    "Egypt, Arab Rep.": "Egypt",
    "Venezuela, RB": "Venezuela",
    "Viet Nam": "Vietnam",
    "Slovak Republic": "Slovakia",
    "Türkiye": "Turkey",
    "Turkiye": "Turkey"
  };
  return aliases[name] || name;
}

function updateSelectedCountriesBarChart() {
  if (!els.selectedBarChart || els.selectedBarChart.empty()) return;

  const svg = els.selectedBarChart;
  svg.selectAll("*").remove();

  const width = svg.node().clientWidth || 520;
  const height = svg.node().clientHeight || 430;

  const margin = {
    top: 28,
    right: 72,
    bottom: 44,
    left: 110
  };

  const innerW = width - margin.left - margin.right;
  const innerH = height - margin.top - margin.bottom;

  const indicator = state.selectedIndicator;
  const year = Number(state.selectedYear);

  const selectedCountriesArray = Array.from(state.selectedCountries);

  function normalizeName(value) {
    return String(value || "")
      .trim()
      .toLowerCase();
  }

  const selectedSet = new Set(selectedCountriesArray.map(normalizeName));

  const rows = state.data
    .filter(d => {
      const rowYear = Number(d.year);
      const countryName = d.country_name;
      const value = Number(d[indicator]);

      return (
        rowYear === year &&
        selectedSet.has(normalizeName(countryName)) &&
        Number.isFinite(value)
      );
    })
    .map(d => ({
      country_name: d.country_name,
      value: Number(d[indicator])
    }));

  const root = svg
    .attr("viewBox", `0 0 ${width} ${height}`)
    .append("g")
    .attr("transform", `translate(${margin.left},${margin.top})`);

  if (!rows.length) {
    root.append("text")
      .attr("x", innerW / 2)
      .attr("y", innerH / 2)
      .attr("text-anchor", "middle")
      .attr("fill", "#cbd5e1")
      .attr("font-size", 14)
      .text("Nema dostupnih podataka za odabrane države.");

    console.log("DEBUG bar graf:");
    console.log("Godina:", year);
    console.log("Indikator:", indicator);
    console.log("Odabrane države:", selectedCountriesArray);
    console.log("Broj redova u state.data:", state.data.length);

    return;
  }

  const minValue = d3.min(rows, d => d.value);
  const maxValue = d3.max(rows, d => d.value);

  const domainPadding = Math.max(
    1,
    Math.abs(minValue || 0) * 0.12,
    Math.abs(maxValue || 0) * 0.12
  );

  const x = d3.scaleLinear()
    .domain([
      Math.min(0, minValue - domainPadding),
      Math.max(0, maxValue + domainPadding)
    ])
    .nice()
    .range([0, innerW]);

  const y = d3.scaleBand()
    .domain(rows.map(d => d.country_name))
    .range([0, innerH])
    .padding(0.28);

  root.append("g")
    .attr("class", "grid")
    .selectAll("line")
    .data(x.ticks(5))
    .join("line")
    .attr("class", "grid-line")
    .attr("x1", d => x(d))
    .attr("x2", d => x(d))
    .attr("y1", 0)
    .attr("y2", innerH);

  root.append("line")
    .attr("class", "zero-line")
    .attr("x1", x(0))
    .attr("x2", x(0))
    .attr("y1", 0)
    .attr("y2", innerH);

  root.append("g")
    .attr("class", "axis")
    .attr("transform", `translate(0,${innerH})`)
    .call(
      d3.axisBottom(x)
        .ticks(5)
        .tickFormat(d => `${d}%`)
    );

  root.append("g")
    .attr("class", "axis")
    .call(d3.axisLeft(y).tickSize(0))
    .call(g => g.select(".domain").remove());

  root.selectAll("rect.country-bar")
    .data(rows, d => d.country_name)
    .join("rect")
    .attr("class", d => d.value >= 0 ? "country-bar bar-positive" : "country-bar bar-negative")
    .attr("x", x(0))
    .attr("y", d => y(d.country_name))
    .attr("height", y.bandwidth())
    .attr("width", 0)
    .transition()
    .duration(550)
    .attr("x", d => Math.min(x(0), x(d.value)))
    .attr("width", d => Math.abs(x(d.value) - x(0)));

  root.selectAll("text.bar-value")
    .data(rows, d => d.country_name)
    .join("text")
    .attr("class", "bar-value")
    .attr("y", d => y(d.country_name) + y.bandwidth() / 2 + 4)
    .attr("x", x(0))
    .attr("text-anchor", d => d.value >= 0 ? "start" : "end")
    .text(d => `${d.value >= 0 ? "+" : ""}${d.value.toFixed(2)}%`)
    .transition()
    .duration(550)
    .attr("x", d => {
      const offset = d.value >= 0 ? 8 : -8;
      return x(d.value) + offset;
    });

  root.append("text")
    .attr("x", innerW / 2)
    .attr("y", -10)
    .attr("text-anchor", "middle")
    .attr("fill", "#f8fafc")
    .attr("font-size", 13)
    .attr("font-weight", 700)
    .text(`${getIndicatorLabel(indicator)} — ${year}`);
}
function getIndicatorLabel(indicator) {
  const labels = {
    gdp_growth: "Rast BDP-a (%)",
    inflation: "Inflacija (%)",
    unemployment: "Nezaposlenost (%)"
  };

  return labels[indicator] || indicator;
}