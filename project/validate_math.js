// Validation script for Dynamic Pricing Dashboard calculations
const fs = require('fs');
const path = require('path');

// Mock browser global INITIAL_CATALOG by loading data.js content
const dataJsPath = path.join(__dirname, 'data.js');
const dataJsContent = fs.readFileSync(dataJsPath, 'utf8');
// Extract variables defined in data.js by removing 'const INITIAL_CATALOG ='
const INITIAL_CATALOG = eval(dataJsContent.replace('const INITIAL_CATALOG =', ''));

// Optimization function (Grid Search with Constraint Violation Minimization)
function optimizePrice(sku, strategy, guardrails) {
  const { cost, currentPrice, competitorPrice, elasticity, baseDemand } = sku;
  const { maxPriceChange, minMargin, competitorBand } = guardrails;
  
  let bestPrice = currentPrice;
  let bestValue = -Infinity;
  let minViolations = Infinity;
  
  const rawCandidates = [];
  const steps = 1000;
  const minP = Math.max(0.1, currentPrice * 0.1);
  const maxP = currentPrice * 3.0;
  const stepSize = (maxP - minP) / steps;
  
  for (let i = 0; i <= steps; i++) {
    rawCandidates.push(minP + i * stepSize);
  }
  
  // Add critical boundary points to resolve narrow feasible regions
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
  
  // Filter and sort candidates
  const candidates = [...new Set(rawCandidates)]
    .filter(P => P > 0.01)
    .sort((a, b) => a - b);
    
  for (const P of candidates) {
    
    let violations = 0;
    
    // 1. Max price change guardrail
    if (maxPriceChange !== null && maxPriceChange !== undefined) {
      const change = Math.abs(P - currentPrice) / currentPrice;
      if (change > maxPriceChange + 1e-9) violations++;
    }
    
    // 2. Min margin guardrail
    if (minMargin !== null && minMargin !== undefined) {
      const margin = (P - cost) / P;
      if (margin < minMargin - 1e-9) violations++;
    }
    
    // 3. Competitor price band guardrail
    if (competitorBand !== null && competitorBand !== undefined) {
      const diff = Math.abs(P - competitorPrice) / competitorPrice;
      if (diff > competitorBand + 1e-9) violations++;
    }
    
    // Demand calculation: demand = baseDemand * (P / currentPrice) ^ elasticity
    const demand = baseDemand * Math.pow(P / currentPrice, elasticity);
    let value = 0;
    
    if (strategy === 'revenue') {
      value = P * demand;
    } else if (strategy === 'profit') {
      value = (P - cost) * demand;
    }
    
    // Rank price selection:
    // 1. Minimize constraint violations
    // 2. Maximize optimization target (revenue or profit)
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
  
  const demand = baseDemand * Math.pow(bestPrice / currentPrice, elasticity);
  return {
    recommendedPrice: Math.round(bestPrice * 100) / 100,
    violations: minViolations,
    demand: Math.round(demand * 10) / 10,
    revenue: Math.round(bestPrice * demand * 100) / 100,
    profit: Math.round((bestPrice - cost) * demand * 100) / 100,
    margin: Math.round(((bestPrice - cost) / bestPrice) * 1000) / 10
  };
}

// Run audit tests
console.log('--- START PRICING ENGINE MATHEMATICAL AUDIT ---');

const defaultGuardrails = {
  maxPriceChange: 0.20, // 20%
  minMargin: 0.15,      // 15%
  competitorBand: 0.15  // 15%
};

console.log('\nAudit 1: Profit Maximization Strategy');
INITIAL_CATALOG.slice(0, 3).forEach(sku => {
  const result = optimizePrice(sku, 'profit', defaultGuardrails);
  console.log(`SKU: ${sku.name}`);
  console.log(`  Current Price: $${sku.currentPrice}, Cost: $${sku.cost}`);
  console.log(`  Recommended Price: $${result.recommendedPrice} (Violations: ${result.violations})`);
  console.log(`  Projected Margin: ${result.margin}%, Projected Profit: $${result.profit}/day`);
});

console.log('\nAudit 2: Revenue Maximization Strategy');
INITIAL_CATALOG.slice(0, 3).forEach(sku => {
  const result = optimizePrice(sku, 'revenue', defaultGuardrails);
  console.log(`SKU: ${sku.name}`);
  console.log(`  Current Price: $${sku.currentPrice}, Competitor: $${sku.competitorPrice}`);
  console.log(`  Recommended Price: $${result.recommendedPrice} (Violations: ${result.violations})`);
  console.log(`  Projected Margin: ${result.margin}%, Projected Revenue: $${result.revenue}/day`);
});

console.log('\nAudit 3: Margin Constraint Enforcement (Extremely tight 55% margin required)');
INITIAL_CATALOG.slice(0, 3).forEach(sku => {
  const result = optimizePrice(sku, 'profit', { ...defaultGuardrails, minMargin: 0.55 });
  console.log(`SKU: ${sku.name}`);
  console.log(`  Cost: $${sku.cost}, Current Price: $${sku.currentPrice}`);
  console.log(`  Recommended Price: $${result.recommendedPrice} (Violations: ${result.violations})`);
  console.log(`  Projected Margin: ${result.margin}% (Must be >= 55% if 0 violations, or forced upward)`);
});

console.log('\n--- AUDIT COMPLETE ---');
