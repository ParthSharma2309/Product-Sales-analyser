// Dynamic Pricing Dashboard - Catalog Data
// 18 SKUs across 5 categories: Electronics, Home & Kitchen, Sports & Outdoors, Beauty, Apparel.

const INITIAL_CATALOG = [
  // --- Electronics ---
  {
    id: "elec-headphones",
    name: "AeroSound Max Pro Headphones",
    category: "Electronics",
    description: "Premium over-ear active noise cancelling wireless headphones with 40h battery life.",
    cost: 80.00,
    currentPrice: 149.00,
    competitorPrice: 155.00,
    elasticity: -1.8,
    baseDemand: 15
  },
  {
    id: "Iphone17",
    name: "Iphone 17 Pro",
    category: "Electronics",
    description: "Premium flagship apple smartphone .",
    cost: 200.00,
    currentPrice: 1099.00,
    competitorPrice: 1199.00,
    elasticity: -1.8,
    baseDemand: 40
  },
  {
    id: "elec-projector",
    name: "VividView 4K Smart Projector",
    category: "Electronics",
    description: "Ultra short throw LED home theater projector with built-in streaming apps and speakers.",
    cost: 300.00,
    currentPrice: 599.00,
    competitorPrice: 580.00,
    elasticity: -2.2,
    baseDemand: 4
  },
  {
    id: "elec-smartwatch",
    name: "PulseFit Smartwatch Series 5",
    category: "Electronics",
    description: "Waterproof fitness tracker with heart rate, blood oxygen monitoring, and GPS.",
    cost: 50.00,
    currentPrice: 129.00,
    competitorPrice: 119.00,
    elasticity: -1.5,
    baseDemand: 25
  },
  {
    id: "elec-charger",
    name: "VoltCharge 3-in-1 Wireless Hub",
    category: "Electronics",
    description: "15W fast charging station for smartphones, smartwatches, and wireless earbuds.",
    cost: 15.00,
    currentPrice: 39.99,
    competitorPrice: 45.00,
    elasticity: -1.2,
    baseDemand: 40
  },

  // --- Home & Kitchen ---
  {
    id: "home-espresso",
    name: "BaristaCraft Espresso Machine",
    category: "Home & Kitchen",
    description: "15-bar semi-automatic espresso maker with integrated steam wand for milk frothing.",
    cost: 120.00,
    currentPrice: 249.00,
    competitorPrice: 239.00,
    elasticity: -2.0,
    baseDemand: 8
  },
  {
    id: "home-purifier",
    name: "PureAir HEPA Air Purifier",
    category: "Home & Kitchen",
    description: "True HEPA filtration system for large rooms, capturing 99.97% of airborne particles.",
    cost: 45.00,
    currentPrice: 89.99,
    competitorPrice: 99.99,
    elasticity: -1.6,
    baseDemand: 18
  },
  {
    id: "home-airfryer",
    name: "ThermaCook Digital Air Fryer",
    category: "Home & Kitchen",
    description: "6-quart oil-free convection air fryer with 8 one-touch cooking presets.",
    cost: 40.00,
    currentPrice: 79.99,
    competitorPrice: 85.00,
    elasticity: -1.9,
    baseDemand: 22
  },
  {
    id: "home-pillow",
    name: "ErgoSleep Memory Foam Pillow",
    category: "Home & Kitchen",
    description: "Orthopedic contour pillow for neck pain relief, designed for back and side sleepers.",
    cost: 18.00,
    currentPrice: 44.99,
    competitorPrice: 39.99,
    elasticity: -1.4,
    baseDemand: 30
  },

  // --- Sports & Outdoors ---
  {
    id: "sports-tent",
    name: "ApexTrail Waterproof Tent (4P)",
    category: "Sports & Outdoors",
    description: "Double-layer 4-person dome camping tent with rainfly and easy setup poles.",
    cost: 75.00,
    currentPrice: 149.00,
    competitorPrice: 160.00,
    elasticity: -1.7,
    baseDemand: 6
  },
  {
    id: "sports-flask",
    name: "HydroSip Insulated Flask (32oz)",
    category: "Sports & Outdoors",
    description: "Double-walled vacuum insulated stainless steel water bottle with straw lid.",
    cost: 10.00,
    currentPrice: 49.99,
    competitorPrice: 55.00,
    elasticity: -1.3,
    baseDemand: 55
  },
  {
    id: "sports-dumbbells",
    name: "FlexGrip Adjustable Dumbbell Set",
    category: "Sports & Outdoors",
    description: "All-in-one selectorized dumbbells adjustable from 5 to 52.5 lbs.",
    cost: 110.00,
    currentPrice: 229.00,
    competitorPrice: 219.00,
    elasticity: -2.1,
    baseDemand: 5
  },

  // --- Beauty ---
  {
    id: "beauty-serum",
    name: "GlowHydrate Hyaluronic Serum",
    category: "Beauty",
    description: "Pure hyaluronic acid hydrating serum for face, enriched with Vitamin B5.",
    cost: 8.00,
    currentPrice: 99.99,
    competitorPrice: 100.00,
    elasticity: -1.1,
    baseDemand: 80
  },
  {
    id: "beauty-flatiron",
    name: "SilkSmooth Ceramic Flat Iron",
    category: "Beauty",
    description: "1-inch tourmaline ceramic hair straightener with adjustable temperature up to 450°F.",
    cost: 25.00,
    currentPrice: 69.99,
    competitorPrice: 75.00,
    elasticity: -1.6,
    baseDemand: 28
  },
  {
    id: "beauty-cream",
    name: "Rejuvenate Anti-Aging Cream",
    category: "Beauty",
    description: "Night repair moisturizer cream with retinol and peptides for reducing wrinkles.",
    cost: 15.00,
    currentPrice: 49.99,
    competitorPrice: 48.00,
    elasticity: -1.5,
    baseDemand: 35
  },
  {
    id: "beauty-mascara",
    name: "LashDefine Waterproof Mascara",
    category: "Beauty",
    description: "Volumizing and lengthening black mascara, smudge-proof and water-resistant.",
    cost: 4.00,
    currentPrice: 14.99,
    competitorPrice: 15.99,
    elasticity: -1.2,
    baseDemand: 95
  },

  // --- Apparel ---
  {
    id: "apparel-tee",
    name: "UrbanDri Moisture-Wicking Tee",
    category: "Apparel",
    description: "Lightweight, breathable polyester athletic t-shirt for training and running.",
    cost: 7.00,
    currentPrice: 19.99,
    competitorPrice: 22.00,
    elasticity: -1.3,
    baseDemand: 110
  },
  {
    id: "apparel-shoes",
    name: "ApexRunner Cushion Road Shoes",
    category: "Apparel",
    description: "High-cushion neutral road running shoes with breathable mesh and rubber sole.",
    cost: 45.00,
    currentPrice: 99.99,
    competitorPrice: 110.00,
    elasticity: -2.3,
    baseDemand: 14
  },
  {
    id: "apparel-jacket",
    name: "WindShield Packable Jacket",
    category: "Apparel",
    description: "Windproof and water-resistant ultra-lightweight running windbreaker.",
    cost: 20.00,
    currentPrice: 49.99,
    competitorPrice: 45.00,
    elasticity: -1.8,
    baseDemand: 20
  }
];
