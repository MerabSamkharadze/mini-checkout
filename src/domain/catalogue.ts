/**
 * What the shop opens with. The seed writes it to the database; from then on the
 * database is what counts, and only the public demo comes back to these numbers.
 *
 * Stock is deliberately uneven — one product has a single unit left and one is
 * sold out — because that is what makes the interesting paths (out of stock,
 * concurrent checkout) demonstrable by hand.
 */
export const CATALOGUE = [
  {
    slug: "cold-brew-kit",
    name: "Cold Brew Kit",
    description: "Borosilicate carafe, stainless filter, 1.3 L. Makes tomorrow's coffee tonight.",
    priceCents: 4200,
    stock: 24,
    emoji: "🧋",
  },
  {
    slug: "burr-grinder",
    name: "Hand Burr Grinder",
    description: "40 mm conical burrs, 32 clicks of adjustment, folds into a jacket pocket.",
    priceCents: 8900,
    stock: 12,
    emoji: "⚙️",
  },
  {
    slug: "espresso-scale",
    name: "Espresso Scale",
    description: "0.1 g resolution with a built-in shot timer. Flat enough for any drip tray.",
    priceCents: 5400,
    stock: 7,
    emoji: "⚖️",
  },
  {
    slug: "gooseneck-kettle",
    name: "Gooseneck Kettle",
    description: "1 L, variable temperature to the degree, holds it for an hour.",
    priceCents: 11500,
    stock: 5,
    emoji: "🫖",
  },
  {
    slug: "ceramic-dripper",
    name: "Ceramic Dripper",
    description: "Single-cup pour-over cone, glazed inside and out. Dishwasher safe.",
    priceCents: 2600,
    stock: 40,
    emoji: "☕",
  },
  {
    slug: "travel-press",
    name: "Travel Press",
    description: "Double-walled 350 ml press that drinks like a tumbler. Brews on the move.",
    priceCents: 3800,
    stock: 1,
    emoji: "🧳",
  },
  {
    slug: "roasters-sampler",
    name: "Roaster's Sampler",
    description: "Four 100 g single origins, roasted to order, shipped the same week.",
    priceCents: 3200,
    stock: 18,
    emoji: "📦",
  },
  {
    slug: "limited-tamper",
    name: "Limited Edition Tamper",
    description: "58.5 mm walnut and steel. This run is finished.",
    priceCents: 7600,
    stock: 0,
    emoji: "🪵",
  },
];
