// Dynamic Pricing Dashboard - Logic Controller

// --- Application State ---
const state = {
  activeTab: "overview",
  searchQuery: "",
  categoryFilter: "All",
  sortKey: "uplift",
  sortOrder: "desc", // "asc" or "desc"
  
  // Strategy Settings
  objective: "profit", // "profit" or "revenue"
  guardrails: {
    maxPriceChange: 0.20, // 20%
    minMargin: 0.15,      // 15%
    competitorBand: 0.15  // 15%
  },
  
  // Simulator State
  selectedProductId: "elec-headphones",
  simulatedPrice: 149.00,
  sidebarSearchQuery: "",
  
  // Cache for optimized calculations
  optimizationCache: {},
  
  // Theme state
  theme: "dark"
};

// --- Initialization ---
document.addEventListener("DOMContentLoaded", () => {
  // Sync state variables with UI inputs
  document.getElementById("guardrail-change-input").value = state.guardrails.maxPriceChange * 100;
  document.getElementById("guardrail-margin-input").value = state.guardrails.minMargin * 100;
  document.getElementById("guardrail-band-input").value = state.guardrails.competitorBand * 100;
  
  // Set up event listeners
  document.getElementById("sku-search").addEventListener("input", (e) => {
    state.searchQuery = e.target.value.trim().toLowerCase();
    renderOverviewTable();
  });
  
  // Initialize optimization calculations
  runOptimizationPipeline();
  
  // Load initial product details in Simulator
  loadProductInSimulator(state.selectedProductId);
  
  // Run initial 30-day timeline simulation
  runMarketSimulation();
  
  // Initial page renders
  renderOverviewKPIs();
  renderOverviewTable();
  renderSimulatorSidebar();
  
  // Check system preference for theme
  if (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) {
    toggleTheme(true); // force light theme if system prefers it
  }
});

// --- Dark/Light Theme Manager ---
function toggleTheme(forceLight = null) {
  const root = document.documentElement;
  const btnText = document.getElementById("theme-text");
  
  if (forceLight === true || (forceLight === null && state.theme === "dark")) {
    state.theme = "light";
    root.classList.add("light-theme");
    btnText.textContent = "Dark Mode";
  } else {
    state.theme = "dark";
    root.classList.remove("light-theme");
    btnText.textContent = "Light Mode";
  }
  
  // Re-draw active charts to sync colors if needed
  if (state.activeTab === "simulator") {
    drawSimulatorChart();
  } else if (state.activeTab === "strategy") {
    drawTimelineChart();
  }
}

// --- Tab Router ---
function switchTab(tabId) {
  state.activeTab = tabId;
  
  // Toggle Nav classes
  const tabs = ["overview", "simulator", "strategy"];
  tabs.forEach(t => {
    const navItem = document.getElementById(`nav-${t}`);
    const panel = document.getElementById(`panel-${t}`);
    if (t === tabId) {
      navItem.classList.add("active");
      navItem.querySelector("button").setAttribute("aria-selected", "true");
      panel.classList.add("active");
    } else {
      navItem.classList.remove("active");
      navItem.querySelector("button").setAttribute("aria-selected", "false");
      panel.classList.remove("active");
    }
  });
  
  // Specific Tab re-renders or chart redraws
  if (tabId === "overview") {
    runOptimizationPipeline();
    renderOverviewKPIs();
    renderOverviewTable();
  } else if (tabId === "simulator") {
    // Sync price slider to the selected product's current or recommended price
    const prod = INITIAL_CATALOG.find(p => p.id === state.selectedProductId);
    const opt = state.optimizationCache[state.selectedProductId];
    state.simulatedPrice = opt ? opt.recommendedPrice : prod.currentPrice;
    
    // Sync UI slider
    const slider = document.getElementById("sim-price-slider");
    const minP = Math.max(0.01, prod.currentPrice * 0.5);
    const maxP = prod.currentPrice * 1.5;
    slider.min = minP.toFixed(2);
    slider.max = maxP.toFixed(2);
    slider.value = state.simulatedPrice.toFixed(2);
    
    loadProductInSimulator(state.selectedProductId);
  } else if (tabId === "strategy") {
    runMarketSimulation();
  }
}

// --- Math & Optimization Core Engine ---

// Core demand equation: Demand = baseDemand * (P / P_curr) ^ elasticity
function calculateDemand(price, currentPrice, baseDemand, elasticity) {
  if (price <= 0) return 0;
  return baseDemand * Math.pow(price / currentPrice, elasticity);
}

// Calculates metrics for a given price point
function evaluatePricePoint(price, sku) {
  const demand = calculateDemand(price, sku.currentPrice, sku.baseDemand, sku.elasticity);
  const revenue = price * demand;
  const profit = (price - sku.cost) * demand;
  const margin = (price - sku.cost) / price;
  
  return {
    price,
    demand,
    revenue,
    profit,
    margin
  };
}

// Constrained Grid-Search Optimizer
function optimizeSkuPrice(sku) {
  const { cost, currentPrice, competitorPrice } = sku;
  const { maxPriceChange, minMargin, competitorBand } = state.guardrails;
  
  let bestPrice = currentPrice;
  let bestValue = -Infinity;
  let minViolations = Infinity;
  
  // Define standard search range
  const rawCandidates = [];
  const steps = 1000;
  const minRange = Math.max(0.1, currentPrice * 0.1);
  const maxRange = currentPrice * 3.0;
  const stepSize = (maxRange - minRange) / steps;
  
  for (let i = 0; i <= steps; i++) {
    rawCandidates.push(minRange + i * stepSize);
  }
  
  // Add critical boundary values to resolve narrow feasible regions
  rawCandidates.push(currentPrice);
  rawCandidates.push(competitorPrice);
  if (maxPriceChange !== null && maxPriceChange !== undefined) {
    rawCandidates.push(currentPrice * (1 - maxPriceChange));
    rawCandidates.push(currentPrice * (1 + maxPriceChange));
  }
  if (minMargin !== null && minMargin !== undefined && minMargin < 1.0) {
    rawCandidates.push(cost / (1 - minMargin));
  }
  if (competitorBand !== null && competitorBand !== undefined) {
    rawCandidates.push(competitorPrice * (1 - competitorBand));
    rawCandidates.push(competitorPrice * (1 + competitorBand));
  }
  
  // Filter out invalid candidates and sort
  const candidates = [...new Set(rawCandidates)]
    .filter(P => P > 0.01)
    .sort((a, b) => a - b);
    
  // Evaluate all candidates
  for (const P of candidates) {
    let violations = 0;
    
    // 1. Max price change guardrail
    if (maxPriceChange !== null && maxPriceChange !== undefined) {
      const change = Math.abs(P - currentPrice) / currentPrice;
      if (change > maxPriceChange + 1e-6) violations++;
    }
    
    // 2. Min margin guardrail
    if (minMargin !== null && minMargin !== undefined) {
      const margin = (P - cost) / P;
      if (margin < minMargin - 1e-6) violations++;
    }
    
    // 3. Competitor price band guardrail
    if (competitorBand !== null && competitorBand !== undefined) {
      const diff = Math.abs(P - competitorPrice) / competitorPrice;
      if (diff > competitorBand + 1e-6) violations++;
    }
    
    // Objective values
    const metrics = evaluatePricePoint(P, sku);
    const value = state.objective === "revenue" ? metrics.revenue : metrics.profit;
    
    // Optimization selection logic:
    // Minimize violations first, then maximize objective value
    if (violations < minViolations) {
      minViolations = violations;
      bestValue = value;
      bestPrice = P;
    } else if (violations === minViolations) {
      if (value > bestValue) {
        bestValue = value;
        bestPrice = P;
      }
    }
  }
  
  const optimizedMetrics = evaluatePricePoint(bestPrice, sku);
  const baselineMetrics = evaluatePricePoint(currentPrice, sku);
  
  // Compute uplifts
  const revenueUplift = optimizedMetrics.revenue - baselineMetrics.revenue;
  const profitUplift = optimizedMetrics.profit - baselineMetrics.profit;
  
  // Decide badge status (threshold: 1.5% difference)
  let status = "Optimal";
  const pctDiff = (bestPrice - currentPrice) / currentPrice;
  if (pctDiff > 0.015) {
    status = "Underpriced";
  } else if (pctDiff < -0.015) {
    status = "Overpriced";
  }
  
  return {
    skuId: sku.id,
    recommendedPrice: bestPrice,
    violations: minViolations,
    status,
    pctDiff,
    currentMetrics: baselineMetrics,
    optimizedMetrics,
    revenueUplift,
    profitUplift
  };
}

// Runs optimizer for all 18 SKUs and caches results
function runOptimizationPipeline() {
  state.optimizationCache = {};
  INITIAL_CATALOG.forEach(sku => {
    state.optimizationCache[sku.id] = optimizeSkuPrice(sku);
  });
}

// --- Overview Tab Renderers ---

function renderOverviewKPIs() {
  let currentTotalRevenue = 0;
  let optimizedTotalRevenue = 0;
  let currentTotalProfit = 0;
  let optimizedTotalProfit = 0;
  let opportunitiesCount = 0;
  let totalSKUs = INITIAL_CATALOG.length;
  let compliantSKUs = 0;
  
  INITIAL_CATALOG.forEach(sku => {
    const opt = state.optimizationCache[sku.id];
    if (!opt) return;
    
    currentTotalRevenue += opt.currentMetrics.revenue;
    optimizedTotalRevenue += opt.optimizedMetrics.revenue;
    currentTotalProfit += opt.currentMetrics.profit;
    optimizedTotalProfit += opt.optimizedMetrics.profit;
    
    if (opt.status !== "Optimal") {
      opportunitiesCount++;
    }
    
    if (opt.violations === 0) {
      compliantSKUs++;
    }
  });
  
  // Calculate uplifts
  const revUplift = optimizedTotalRevenue - currentTotalRevenue;
  const revPct = (revUplift / currentTotalRevenue) * 100;
  const profUplift = optimizedTotalProfit - currentTotalProfit;
  const profPct = (profUplift / currentTotalProfit) * 100;
  const compliancePct = (compliantSKUs / totalSKUs) * 100;
  
  // Render values
  document.getElementById("kpi-revenue-uplift").innerHTML = 
    `+$${formatCurrency(revUplift)} <span class="kpi-trend trend-up">+${revPct.toFixed(1)}%</span>`;
  document.getElementById("kpi-revenue-sub").textContent = 
    `Proj. $${formatCurrency(optimizedTotalRevenue)} vs. Current $${formatCurrency(currentTotalRevenue)}/day`;
    
  document.getElementById("kpi-profit-uplift").innerHTML = 
    `+$${formatCurrency(profUplift)} <span class="kpi-trend trend-up">+${profPct.toFixed(1)}%</span>`;
  document.getElementById("kpi-profit-sub").textContent = 
    `Proj. $${formatCurrency(optimizedTotalProfit)} vs. Current $${formatCurrency(currentTotalProfit)}/day`;
    
  document.getElementById("kpi-opportunities-count").textContent = opportunitiesCount;
  document.getElementById("kpi-opportunities-sub").textContent = 
    `${opportunitiesCount} of ${totalSKUs} SKUs require price shifts`;
    
  document.getElementById("kpi-compliance-pct").textContent = `${compliancePct.toFixed(0)}%`;
}

function renderOverviewTable() {
  const tbody = document.getElementById("sku-table-body");
  tbody.innerHTML = "";
  
  // Filter SKUs
  let filtered = INITIAL_CATALOG.filter(sku => {
    const matchesCategory = state.categoryFilter === "All" || sku.category === state.categoryFilter;
    const matchesSearch = sku.name.toLowerCase().includes(state.searchQuery) ||
                          sku.description.toLowerCase().includes(state.searchQuery) ||
                          sku.category.toLowerCase().includes(state.searchQuery);
    return matchesCategory && matchesSearch;
  });
  
  // Sort SKUs
  filtered.sort((a, b) => {
    const optA = state.optimizationCache[a.id];
    const optB = state.optimizationCache[b.id];
    
    let valA, valB;
    
    switch (state.sortKey) {
      case "name":
        valA = a.name;
        valB = b.name;
        break;
      case "category":
        valA = a.category;
        valB = b.category;
        break;
      case "currentPrice":
        valA = a.currentPrice;
        valB = b.currentPrice;
        break;
      case "competitorPrice":
        valA = a.competitorPrice;
        valB = b.competitorPrice;
        break;
      case "recommendedPrice":
        valA = optA.recommendedPrice;
        valB = optB.recommendedPrice;
        break;
      case "priceChange":
        valA = optA.pctDiff;
        valB = optB.pctDiff;
        break;
      case "margin":
        valA = optA.optimizedMetrics.margin;
        valB = optB.optimizedMetrics.margin;
        break;
      case "uplift":
        valA = state.objective === "revenue" ? optA.revenueUplift : optA.profitUplift;
        valB = state.objective === "revenue" ? optB.revenueUplift : optB.profitUplift;
        break;
      case "status":
        valA = optA.status;
        valB = optB.status;
        break;
      default:
        valA = 0;
        valB = 0;
    }
    
    if (typeof valA === "string") {
      return state.sortOrder === "asc" 
        ? valA.localeCompare(valB) 
        : valB.localeCompare(valA);
    } else {
      return state.sortOrder === "asc" 
        ? valA - valB 
        : valB - valA;
    }
  });
  
  // Draw Rows
  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="9" style="text-align: center; color: var(--text-muted); padding: 2rem;">No matching SKUs found.</td></tr>`;
    return;
  }
  
  filtered.forEach(sku => {
    const opt = state.optimizationCache[sku.id];
    if (!opt) return;
    
    const tr = document.createElement("tr");
    tr.setAttribute("tabindex", "0");
    tr.addEventListener("click", () => {
      state.selectedProductId = sku.id;
      switchTab("simulator");
    });
    tr.addEventListener("keypress", (e) => {
      if (e.key === "Enter") {
        state.selectedProductId = sku.id;
        switchTab("simulator");
      }
    });
    
    // Format Status Badge
    let statusClass = "badge-optimal";
    let statusLabel = "Optimal";
    if (opt.status === "Underpriced") {
      statusClass = "badge-under";
      statusLabel = "▲ Underpriced";
    } else if (opt.status === "Overpriced") {
      statusClass = "badge-over";
      statusLabel = "▼ Overpriced";
    }
    
    const priceChangePct = opt.pctDiff * 100;
    const priceChangeText = priceChangePct >= 0 
      ? `+${priceChangePct.toFixed(1)}%` 
      : `${priceChangePct.toFixed(1)}%`;
      
    const activeUplift = state.objective === "revenue" ? opt.revenueUplift : opt.profitUplift;
    
    tr.innerHTML = `
      <td>
        <div class="sku-name">${sku.name}</div>
        <div class="sku-desc">${sku.description}</div>
      </td>
      <td><span style="font-size: 0.85rem; color: var(--text-secondary);">${sku.category}</span></td>
      <td>$${sku.currentPrice.toFixed(2)}</td>
      <td style="font-weight: 600; color: var(--success);">$${opt.recommendedPrice.toFixed(2)}</td>
      <td>$${sku.competitorPrice.toFixed(2)}</td>
      <td style="color: ${priceChangePct >= 0 ? "var(--warning)" : "var(--accent)"}; font-weight: 500;">
        ${priceChangeText}
      </td>
      <td>${(opt.optimizedMetrics.margin * 100).toFixed(1)}%</td>
      <td style="font-weight: 600; color: var(--success);">
        +$${activeUplift.toFixed(2)}
      </td>
      <td>
        <span class="status-badge ${statusClass}">${statusLabel}</span>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

function filterCategory(cat) {
  state.categoryFilter = cat;
  
  // Toggle active button
  const btns = document.querySelectorAll("#category-filters .filter-btn");
  btns.forEach(btn => {
    if (btn.getAttribute("data-category") === cat) {
      btn.classList.add("active");
    } else {
      btn.classList.remove("active");
    }
  });
  
  renderOverviewTable();
}

function sortTable(key) {
  if (state.sortKey === key) {
    state.sortOrder = state.sortOrder === "asc" ? "desc" : "asc";
  } else {
    state.sortKey = key;
    state.sortOrder = "desc"; // default to descending
  }
  
  // Update UI indicators
  const columns = ["name", "category", "currentPrice", "recommendedPrice", "competitorPrice", "priceChange", "margin", "uplift", "status"];
  columns.forEach(col => {
    const el = document.getElementById(`sort-${col}`);
    if (col === key) {
      el.textContent = state.sortOrder === "asc" ? "▲" : "▼";
      el.style.stroke = "var(--text-primary)";
    } else {
      el.textContent = "↕";
      el.style.stroke = "var(--text-muted)";
    }
  });
  
  renderOverviewTable();
}

// --- Simulator Tab Renderers ---

function renderSimulatorSidebar() {
  const list = document.getElementById("sim-product-list");
  list.innerHTML = "";
  
  const query = state.sidebarSearchQuery.toLowerCase();
  
  INITIAL_CATALOG.forEach(sku => {
    if (query && !sku.name.toLowerCase().includes(query) && !sku.category.toLowerCase().includes(query)) {
      return;
    }
    
    const opt = state.optimizationCache[sku.id];
    let dotClass = "dot-optimal";
    if (opt.status === "Underpriced") dotClass = "dot-under";
    if (opt.status === "Overpriced") dotClass = "dot-over";
    
    const li = document.createElement("li");
    li.className = `product-item ${sku.id === state.selectedProductId ? "active" : ""}`;
    
    li.innerHTML = `
      <button type="button" onclick="selectSimulatorProduct('${sku.id}')">
        <div class="product-item-header">
          <span class="product-item-name">${sku.name}</span>
          <div class="product-item-status-dot ${dotClass}" title="Status: ${opt.status}"></div>
        </div>
        <span class="product-item-category">${sku.category} &middot; $${sku.currentPrice.toFixed(2)}</span>
      </button>
    `;
    list.appendChild(li);
  });
}

function filterSimulatorSidebar() {
  state.sidebarSearchQuery = document.getElementById("sidebar-product-search").value.trim();
  renderSimulatorSidebar();
}

function selectSimulatorProduct(id) {
  state.selectedProductId = id;
  
  // Highlight active
  const items = document.querySelectorAll("#sim-product-list .product-item");
  items.forEach(item => {
    item.classList.remove("active");
  });
  
  // Recalculate slider boundaries for new product
  const prod = INITIAL_CATALOG.find(p => p.id === id);
  const opt = state.optimizationCache[id];
  state.simulatedPrice = opt ? opt.recommendedPrice : prod.currentPrice;
  
  const slider = document.getElementById("sim-price-slider");
  const minP = Math.max(0.01, prod.currentPrice * 0.5);
  const maxP = prod.currentPrice * 1.5;
  slider.min = minP.toFixed(2);
  slider.max = maxP.toFixed(2);
  slider.value = state.simulatedPrice.toFixed(2);
  
  loadProductInSimulator(id);
  renderSimulatorSidebar();
}

function loadProductInSimulator(id) {
  const prod = INITIAL_CATALOG.find(p => p.id === id);
  if (!prod) return;
  
  document.getElementById("sim-product-name").textContent = prod.name;
  document.getElementById("sim-product-desc").textContent = prod.description;
  document.getElementById("sim-product-category").textContent = prod.category;
  
  document.getElementById("sim-card-cost").textContent = `$${prod.cost.toFixed(2)}`;
  document.getElementById("sim-card-competitor").textContent = `$${prod.competitorPrice.toFixed(2)}`;
  document.getElementById("sim-card-elasticity").textContent = prod.elasticity.toFixed(1);
  
  // Update tick labels
  const minP = Math.max(0.01, prod.currentPrice * 0.5);
  const maxP = prod.currentPrice * 1.5;
  document.getElementById("slider-tick-min").textContent = `$${minP.toFixed(2)}`;
  document.getElementById("slider-tick-curr").textContent = `Current: $${prod.currentPrice.toFixed(2)}`;
  document.getElementById("slider-tick-max").textContent = `$${maxP.toFixed(2)}`;
  
  updatePriceSimulation(state.simulatedPrice);
}

function updatePriceSimulation(price) {
  state.simulatedPrice = price;
  
  // Update price display
  document.getElementById("slider-price-display").textContent = `$${price.toFixed(2)}`;
  
  const prod = INITIAL_CATALOG.find(p => p.id === state.selectedProductId);
  const opt = state.optimizationCache[prod.id];
  
  // Calculate simulated metrics
  const sim = evaluatePricePoint(price, prod);
  const base = opt.currentMetrics;
  
  // Render Output metrics
  // 1. Demand units
  document.getElementById("sim-val-demand").textContent = `${sim.demand.toFixed(1)} units/day`;
  const demandChange = ((sim.demand - base.demand) / base.demand) * 100;
  document.getElementById("sim-diff-demand").textContent = `${demandChange >= 0 ? "+" : ""}${demandChange.toFixed(1)}% vs baseline`;
  document.getElementById("sim-diff-demand").className = `sim-output-diff ${demandChange >= 0 ? "trend-up" : "trend-down"}`;
  
  // 2. Revenue
  document.getElementById("sim-val-revenue").textContent = `$${formatCurrency(sim.revenue)}/day`;
  const revDiff = sim.revenue - base.revenue;
  document.getElementById("sim-diff-revenue").textContent = `${revDiff >= 0 ? "+" : ""}$${formatCurrency(revDiff)}`;
  document.getElementById("sim-diff-revenue").className = `sim-output-diff ${revDiff >= 0 ? "trend-up" : "trend-down"}`;
  
  // 3. Profit
  document.getElementById("sim-val-profit").textContent = `$${formatCurrency(sim.profit)}/day`;
  const profDiff = sim.profit - base.profit;
  document.getElementById("sim-diff-profit").textContent = `${profDiff >= 0 ? "+" : ""}$${formatCurrency(profDiff)}`;
  document.getElementById("sim-diff-profit").className = `sim-output-diff ${profDiff >= 0 ? "trend-up" : "trend-down"}`;
  
  // 4. Margin
  document.getElementById("sim-val-margin").textContent = `${(sim.margin * 100).toFixed(1)}%`;
  const marginDiff = (sim.margin - base.margin) * 100;
  document.getElementById("sim-diff-margin").textContent = `${marginDiff >= 0 ? "+" : ""}${marginDiff.toFixed(1)}% vs baseline`;
  document.getElementById("sim-diff-margin").className = `sim-output-diff ${marginDiff >= 0 ? "trend-up" : "trend-down"}`;
  
  // Re-draw simulator curves
  drawSimulatorChart();
}

// Draw the demand and revenue curves in SVG
function drawSimulatorChart() {
  const svg = document.getElementById("demand-svg-chart");
  const container = document.getElementById("demand-chart-container");
  
  // Clear previous drawing elements (except defs)
  const elements = svg.querySelectorAll("path, line, circle, text, g");
  elements.forEach(el => el.remove());
  
  const width = 600;
  const height = 300;
  const paddingLeft = 50;
  const paddingRight = 50;
  const paddingTop = 30;
  const paddingBottom = 40;
  
  const prod = INITIAL_CATALOG.find(p => p.id === state.selectedProductId);
  const opt = state.optimizationCache[prod.id];
  
  // Generate curve coordinates
  const minP = Math.max(0.01, prod.currentPrice * 0.5);
  const maxP = prod.currentPrice * 1.5;
  const range = maxP - minP;
  
  // We evaluate 100 price points for high-density rendering
  const pointsCount = 100;
  const dataPoints = [];
  let maxD = 0;
  let maxRev = 0;
  
  for (let i = 0; i <= pointsCount; i++) {
    const p = minP + (i / pointsCount) * range;
    const m = evaluatePricePoint(p, prod);
    dataPoints.push(m);
    
    if (m.demand > maxD) maxD = m.demand;
    
    // Choose either revenue or profit curve depending on active strategy
    const yVal = state.objective === "revenue" ? m.revenue : m.profit;
    if (yVal > maxRev) maxRev = yVal;
  }
  
  // Add some buffer space to Y axes
  maxD = maxD * 1.1;
  maxRev = maxRev * 1.1;
  if (maxRev <= 0) maxRev = 100; // prevent divide-by-zero
  
  // Helper to map values to SVG coords
  function mapX(price) {
    return paddingLeft + ((price - minP) / range) * (width - paddingLeft - paddingRight);
  }
  
  function mapYLeft(demand) {
    return height - paddingBottom - (demand / maxD) * (height - paddingTop - paddingBottom);
  }
  
  function mapYRight(rev) {
    // Rev can be negative in profit mode, map accordingly
    const minRevMapped = state.objective === "profit" ? -maxRev * 0.2 : 0;
    const spread = maxRev - minRevMapped;
    const ratio = (rev - minRevMapped) / spread;
    return height - paddingBottom - ratio * (height - paddingTop - paddingBottom);
  }
  
  // Create axis gridlines and ticks
  const gGrid = document.createElementNS("http://www.w3.org/2000/svg", "g");
  
  // Horizontal gridlines (5 steps)
  for (let i = 0; i <= 4; i++) {
    const yRatio = i / 4;
    const y = paddingTop + yRatio * (height - paddingTop - paddingBottom);
    
    // Gridline
    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    line.setAttribute("class", "chart-grid-line");
    line.setAttribute("x1", paddingLeft);
    line.setAttribute("y1", y);
    line.setAttribute("x2", width - paddingRight);
    line.setAttribute("y2", y);
    gGrid.appendChild(line);
    
    // Left Y label (Demand)
    const demandVal = ((1 - yRatio) * maxD);
    const textL = document.createElementNS("http://www.w3.org/2000/svg", "text");
    textL.setAttribute("class", "chart-axis-text");
    textL.setAttribute("x", paddingLeft - 10);
    textL.setAttribute("y", y + 4);
    textL.setAttribute("text-anchor", "end");
    textL.textContent = Math.round(demandVal);
    gGrid.appendChild(textL);
    
    // Right Y label (Revenue or Profit)
    const minRevMapped = state.objective === "profit" ? -maxRev * 0.2 : 0;
    const revVal = minRevMapped + (1 - yRatio) * (maxRev - minRevMapped);
    const textR = document.createElementNS("http://www.w3.org/2000/svg", "text");
    textR.setAttribute("class", "chart-axis-text");
    textR.setAttribute("x", width - paddingRight + 10);
    textR.setAttribute("y", y + 4);
    textR.setAttribute("text-anchor", "start");
    textR.textContent = `$${Math.round(revVal)}`;
    gGrid.appendChild(textR);
  }
  
  // Vertical X Ticks (5 steps)
  for (let i = 0; i <= 4; i++) {
    const xRatio = i / 4;
    const priceVal = minP + xRatio * range;
    const x = mapX(priceVal);
    
    const textX = document.createElementNS("http://www.w3.org/2000/svg", "text");
    textX.setAttribute("class", "chart-axis-text");
    textX.setAttribute("x", x);
    textX.setAttribute("y", height - paddingBottom + 18);
    textX.setAttribute("text-anchor", "middle");
    textX.textContent = `$${priceVal.toFixed(2)}`;
    gGrid.appendChild(textX);
  }
  
  // Axes title labels
  const titleL = document.createElementNS("http://www.w3.org/2000/svg", "text");
  titleL.setAttribute("class", "chart-axis-text");
  titleL.setAttribute("x", 12);
  titleL.setAttribute("y", paddingTop - 12);
  titleL.style.fontWeight = "600";
  titleL.textContent = "Demand (Units)";
  gGrid.appendChild(titleL);
  
  const titleR = document.createElementNS("http://www.w3.org/2000/svg", "text");
  titleR.setAttribute("class", "chart-axis-text");
  titleR.setAttribute("x", width - 12);
  titleR.setAttribute("y", paddingTop - 12);
  titleR.setAttribute("text-anchor", "end");
  titleR.style.fontWeight = "600";
  titleR.textContent = state.objective === "revenue" ? "Revenue ($)" : "Gross Profit ($)";
  gGrid.appendChild(titleR);
  
  svg.appendChild(gGrid);
  
  // Draw Paths for Curves
  let pathDCoords = "";
  let pathRevCoords = "";
  
  dataPoints.forEach((pt, index) => {
    const x = mapX(pt.price);
    const yD = mapYLeft(pt.demand);
    const yRev = mapYRight(state.objective === "revenue" ? pt.revenue : pt.profit);
    
    if (index === 0) {
      pathDCoords = `M ${x} ${yD}`;
      pathRevCoords = `M ${x} ${yRev}`;
    } else {
      pathDCoords += ` L ${x} ${yD}`;
      pathRevCoords += ` L ${x} ${yRev}`;
    }
  });
  
  // Demand Curve Path
  const pDemand = document.createElementNS("http://www.w3.org/2000/svg", "path");
  pDemand.setAttribute("class", "chart-line-demand");
  pDemand.setAttribute("d", pathDCoords);
  svg.appendChild(pDemand);
  
  // Revenue/Profit Curve Path
  const pRev = document.createElementNS("http://www.w3.org/2000/svg", "path");
  pRev.setAttribute("class", "chart-line-revenue");
  pRev.setAttribute("d", pathRevCoords);
  svg.appendChild(pRev);
  
  // Reference points to highlight
  // 1. Current Price
  const currX = mapX(prod.currentPrice);
  const currD = evaluatePricePoint(prod.currentPrice, prod);
  const currY_D = mapYLeft(currD.demand);
  const currY_R = mapYRight(state.objective === "revenue" ? currD.revenue : currD.profit);
  
  // 2. Recommended Price
  const recX = mapX(opt.recommendedPrice);
  const recD = evaluatePricePoint(opt.recommendedPrice, prod);
  const recY_D = mapYLeft(recD.demand);
  const recY_R = mapYRight(state.objective === "revenue" ? recD.revenue : recD.profit);
  
  // 3. Simulated Price
  const simX = mapX(state.simulatedPrice);
  const simD = evaluatePricePoint(state.simulatedPrice, prod);
  const simY_D = mapYLeft(simD.demand);
  const simY_R = mapYRight(state.objective === "revenue" ? simD.revenue : simD.profit);
  
  // Draw Vertical Guide Lines
  drawGuideLine(svg, currX, paddingTop, height - paddingBottom, "ref-current");
  drawGuideLine(svg, recX, paddingTop, height - paddingBottom, "ref-recommended");
  drawGuideLine(svg, simX, paddingTop, height - paddingBottom, "ref-simulated");
  
  // Draw Markers
  // Current markers
  drawMarker(svg, currX, currY_D, "marker-current", 5);
  drawMarker(svg, currX, currY_R, "marker-current", 5);
  
  // Recommended markers
  drawMarker(svg, recX, recY_D, "marker-recommended", 6);
  drawMarker(svg, recX, recY_R, "marker-recommended", 6);
  
  // Simulated markers
  drawMarker(svg, simX, simY_D, "marker-simulated", 6);
  drawMarker(svg, simX, simY_R, "marker-simulated", 6);
  
  // Sync the screen reader backing data table
  syncA11yTable(dataPoints);
}

function drawGuideLine(svg, x, y1, y2, className) {
  const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
  line.setAttribute("class", `chart-ref-line ${className}`);
  line.setAttribute("x1", x);
  line.setAttribute("y1", y1);
  line.setAttribute("x2", x);
  line.setAttribute("y2", y2);
  svg.appendChild(line);
}

function drawMarker(svg, cx, cy, className, radius) {
  const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
  circle.setAttribute("class", `chart-marker ${className}`);
  circle.setAttribute("cx", cx);
  circle.setAttribute("cy", cy);
  circle.setAttribute("r", radius);
  svg.appendChild(circle);
}

// Sync the hidden backing screen reader table for a11y compliance
function syncA11yTable(points) {
  const tbody = document.getElementById("demand-a11y-tbody");
  tbody.innerHTML = "";
  
  // Take a sample of 10 points to avoid bloating the screen reader buffer
  const sampleStep = Math.floor(points.length / 10);
  for (let i = 0; i < points.length; i += sampleStep) {
    const pt = points[i];
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>$${pt.price.toFixed(2)}</td>
      <td>${pt.demand.toFixed(1)}</td>
      <td>$${pt.revenue.toFixed(2)}</td>
      <td>$${pt.profit.toFixed(2)}</td>
    `;
    tbody.appendChild(tr);
  }
}

// --- Strategy Tab Renderers ---

function updateGuardrail(key, value) {
  state.guardrails[key] = value;
  
  // Update Displays
  if (key === "maxPriceChange") {
    document.getElementById("guardrail-change-display").textContent = `${Math.round(value * 100)}%`;
  } else if (key === "minMargin") {
    document.getElementById("guardrail-margin-display").textContent = `${Math.round(value * 100)}%`;
  } else if (key === "competitorBand") {
    document.getElementById("guardrail-band-display").textContent = `${Math.round(value * 100)}%`;
  }
  
  // Re-run pipeline to update cached recommendations
  runOptimizationPipeline();
}

function setObjective(obj) {
  state.objective = obj;
  
  // Toggle UI buttons
  const btnProfit = document.getElementById("btn-goal-profit");
  const btnRev = document.getElementById("btn-goal-revenue");
  
  if (obj === "profit") {
    btnProfit.classList.add("active");
    btnRev.classList.remove("active");
  } else {
    btnProfit.classList.remove("active");
    btnRev.classList.add("active");
  }
  
  // Re-run optimizer
  runOptimizationPipeline();
}

// 30-Day Simulation calculations
function runMarketSimulation() {
  const timelineData = [];
  
  // Deterministic seeded random generator (for fair strategy comparison)
  let seedValue = 42;
  function randomShock() {
    // Returns value in [-0.10, +0.10]
    const x = Math.sin(seedValue++) * 10000;
    const r = x - Math.floor(x);
    return -0.10 + r * 0.20;
  }
  
  let cumulativeStatic = 0;
  let cumulativeDynamic = 0;
  
  // Execute simulation day-by-day
  for (let day = 1; day <= 30; day++) {
    let dayStatic = 0;
    let dayDynamic = 0;
    
    // Check for weekend (Friday=5, Saturday=6, Sunday=7/0)
    const isWeekend = (day % 7 === 5 || day % 7 === 6 || day % 7 === 0);
    const seasonalityMultiplier = isWeekend ? 1.2 : 1.0;
    
    INITIAL_CATALOG.forEach(sku => {
      // Shocks are generated once per day per SKU so they are identical in both calculations
      const shock = randomShock();
      const multiplier = seasonalityMultiplier * (1.0 + shock);
      
      const opt = state.optimizationCache[sku.id];
      if (!opt) return;
      
      // 1. Static strategy (selling at current baseline price)
      const demStatic = opt.currentMetrics.demand * multiplier;
      const staticVal = state.objective === "revenue"
        ? sku.currentPrice * demStatic
        : (sku.currentPrice - sku.cost) * demStatic;
      dayStatic += staticVal;
      
      // 2. Dynamic strategy (selling at recommended price)
      const demDynamic = calculateDemand(opt.recommendedPrice, sku.currentPrice, sku.baseDemand, sku.elasticity) * multiplier;
      const dynamicVal = state.objective === "revenue"
        ? opt.recommendedPrice * demDynamic
        : (opt.recommendedPrice - sku.cost) * demDynamic;
      dayDynamic += dynamicVal;
    });
    
    cumulativeStatic += dayStatic;
    cumulativeDynamic += dayDynamic;
    
    timelineData.push({
      day,
      staticVal: cumulativeStatic,
      dynamicVal: cumulativeDynamic
    });
  }
  
  // Render KPI values
  document.getElementById("sim-kpi-static").textContent = `$${formatCurrency(cumulativeStatic)}`;
  document.getElementById("sim-kpi-dynamic").textContent = `$${formatCurrency(cumulativeDynamic)}`;
  
  const upliftPct = ((cumulativeDynamic - cumulativeStatic) / cumulativeStatic) * 100;
  document.getElementById("sim-kpi-uplift").textContent = `+${upliftPct.toFixed(1)}%`;
  
  // Draw timeline SVG chart
  drawTimelineChart(timelineData);
}

function drawTimelineChart(data) {
  if (!data) return;
  
  const svg = document.getElementById("timeline-svg-chart");
  const elements = svg.querySelectorAll("path, line, circle, text, g");
  elements.forEach(el => el.remove());
  
  const width = 600;
  const height = 300;
  const paddingLeft = 60;
  const paddingRight = 20;
  const paddingTop = 20;
  const paddingBottom = 45;
  
  const maxVal = Math.max(data[data.length - 1].dynamicVal, data[data.length - 1].staticVal) * 1.05;
  
  function mapX(day) {
    return paddingLeft + ((day - 1) / 29) * (width - paddingLeft - paddingRight);
  }
  
  function mapY(val) {
    return height - paddingBottom - (val / maxVal) * (height - paddingTop - paddingBottom);
  }
  
  const gGrid = document.createElementNS("http://www.w3.org/2000/svg", "g");
  
  // Horizontal gridlines (5 steps)
  for (let i = 0; i <= 4; i++) {
    const yRatio = i / 4;
    const y = paddingTop + yRatio * (height - paddingTop - paddingBottom);
    
    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    line.setAttribute("class", "chart-grid-line");
    line.setAttribute("x1", paddingLeft);
    line.setAttribute("y1", y);
    line.setAttribute("x2", width - paddingRight);
    line.setAttribute("y2", y);
    gGrid.appendChild(line);
    
    const val = (1 - yRatio) * maxVal;
    const textY = document.createElementNS("http://www.w3.org/2000/svg", "text");
    textY.setAttribute("class", "chart-axis-text");
    textY.setAttribute("x", paddingLeft - 10);
    textY.setAttribute("y", y + 4);
    textY.setAttribute("text-anchor", "end");
    textY.textContent = `$${Math.round(val/1000)}k`;
    gGrid.appendChild(textY);
  }
  
  // Vertical X Ticks (representing weekly marks: Day 1, 7, 14, 21, 28, 30)
  const xDays = [1, 7, 14, 21, 28, 30];
  xDays.forEach(day => {
    const x = mapX(day);
    
    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    line.setAttribute("class", "chart-axis-line");
    line.setAttribute("x1", x);
    line.setAttribute("y1", height - paddingBottom);
    line.setAttribute("x2", x);
    line.setAttribute("y2", height - paddingBottom + 5);
    gGrid.appendChild(line);
    
    const textX = document.createElementNS("http://www.w3.org/2000/svg", "text");
    textX.setAttribute("class", "chart-axis-text");
    textX.setAttribute("x", x);
    textX.setAttribute("y", height - paddingBottom + 18);
    textX.setAttribute("text-anchor", "middle");
    textX.textContent = `Day ${day}`;
    gGrid.appendChild(textX);
  });
  
  // Axis titles
  const titleX = document.createElementNS("http://www.w3.org/2000/svg", "text");
  titleX.setAttribute("class", "chart-axis-text");
  titleX.setAttribute("x", paddingLeft + (width - paddingLeft - paddingRight)/2);
  titleX.setAttribute("y", height - 10);
  titleX.setAttribute("text-anchor", "middle");
  titleX.style.fontWeight = "600";
  titleX.textContent = "Simulation Timeline";
  gGrid.appendChild(titleX);
  
  svg.appendChild(gGrid);
  
  // Build Paths
  let pathStatic = "";
  let pathDynamic = "";
  let areaStatic = "";
  let areaDynamic = "";
  
  data.forEach((pt, index) => {
    const x = mapX(pt.day);
    const yS = mapY(pt.staticVal);
    const yD = mapY(pt.dynamicVal);
    
    if (index === 0) {
      pathStatic = `M ${x} ${yS}`;
      pathDynamic = `M ${x} ${yD}`;
      areaStatic = `M ${x} ${height - paddingBottom} L ${x} ${yS}`;
      areaDynamic = `M ${x} ${height - paddingBottom} L ${x} ${yD}`;
    } else {
      pathStatic += ` L ${x} ${yS}`;
      pathDynamic += ` L ${x} ${yD}`;
      areaStatic += ` L ${x} ${yS}`;
      areaDynamic += ` L ${x} ${yD}`;
    }
    
    if (index === data.length - 1) {
      areaStatic += ` L ${x} ${height - paddingBottom} Z`;
      areaDynamic += ` L ${x} ${height - paddingBottom} Z`;
    }
  });
  
  // Draw Area dynamic
  const aDyn = document.createElementNS("http://www.w3.org/2000/svg", "path");
  aDyn.setAttribute("class", "chart-area-dynamic");
  aDyn.setAttribute("d", areaDynamic);
  svg.appendChild(aDyn);
  
  // Draw Area static
  const aStat = document.createElementNS("http://www.w3.org/2000/svg", "path");
  aStat.setAttribute("class", "chart-area-static");
  aStat.setAttribute("d", areaStatic);
  svg.appendChild(aStat);
  
  // Draw Lines
  const lStat = document.createElementNS("http://www.w3.org/2000/svg", "path");
  lStat.setAttribute("class", "chart-line-static");
  lStat.setAttribute("d", pathStatic);
  svg.appendChild(lStat);
  
  const lDyn = document.createElementNS("http://www.w3.org/2000/svg", "path");
  lDyn.setAttribute("class", "chart-line-dynamic");
  lDyn.setAttribute("d", pathDynamic);
  svg.appendChild(lDyn);
  
  // Highlight final day endpoints
  const lastPt = data[data.length - 1];
  const lastX = mapX(lastPt.day);
  drawMarker(svg, lastX, mapY(lastPt.staticVal), "marker-current", 4);
  drawMarker(svg, lastX, mapY(lastPt.dynamicVal), "marker-recommended", 4);
  
  // Sync the screen reader table
  const tbody = document.getElementById("timeline-a11y-tbody");
  tbody.innerHTML = "";
  data.forEach(pt => {
    if (pt.day % 5 === 0 || pt.day === 1 || pt.day === 30) {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>Day ${pt.day}</td>
        <td>$${pt.staticVal.toFixed(2)}</td>
        <td>$${pt.dynamicVal.toFixed(2)}</td>
      `;
      tbody.appendChild(tr);
    }
  });
}

// --- Utility Functions ---

function formatCurrency(val) {
  return val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
