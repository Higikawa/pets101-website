import { PRODUCTS, type BudgetTier, type Product } from "@/data/products";

export interface QuizOption {
  value: string;
  label: string;
  description: string;
}

export interface QuizQuestion {
  id: string;
  title: string;
  subtitle: string;
  options: QuizOption[];
}

export interface RecommendationPick {
  tier: BudgetTier;
  tierLabel: string;
  tierBadge: string;
  tierSubtitle: string;
  product: Product;
  whyRecommended: string;
  specialty: string;
}

export interface RecommendationResult {
  headline: string;
  summary: string;
  picks: RecommendationPick[];
}

// Placeholder starter questions — easy to replace with your exact questions & options later
export const QUIZ_QUESTIONS: QuizQuestion[] = [
  {
    id: "recipient",
    title: "Who are you shopping for today?",
    subtitle:
      "Pick one companion or wellness category so we match from the right curated shelf.",
    options: [
      {
        value: "dogs",
        label: "Dog",
        description: "Canine nutrition, gentle skin care, and everyday essentials.",
      },
      {
        value: "cats",
        label: "Cat",
        description: "Balanced feline recipes, indoor calm, and hydration support.",
      },
      {
        value: "human-wellness",
        label: "Human Wellness",
        description: "Handpicked dry fruits, raw nuts, and estate-sourced spices.",
      },
    ],
  },
  {
    id: "stage",
    title: "Which life stage or household routine fits best?",
    subtitle:
      "Helps us tune portion nutrition, texture, and daily nourishment level.",
    options: [
      {
        value: "young",
        label: "Early Growth (Under 1 Year / Active Starter)",
        description: "Focused on healthy development, energy, and easy digestion.",
      },
      {
        value: "adult",
        label: "Everyday Adult (1–7 Years / Daily Routine)",
        description: "Steady balance for coat, stamina, and daily wellbeing.",
      },
      {
        value: "senior",
        label: "Gentle Care (7+ Years / Sensitive Needs)",
        description: "Soothing, light, and easy-to-absorb wellness formulas.",
      },
    ],
  },
  {
    id: "focus",
    title: "What is your main wellness focus right now?",
    subtitle: "Choose the primary benefit you want this pick to prioritize.",
    options: [
      {
        value: "daily",
        label: "Clean Everyday Nutrition",
        description: "Dependable staple ingredients without harsh fillers.",
      },
      {
        value: "comfort",
        label: "Digestion & Skin Comfort",
        description: "Gentle fibers, soothing botanicals, and calm formulations.",
      },
      {
        value: "vitality",
        label: "Coat, Immunity & Pure Energy",
        description: "Nutrient-dense recipes rich in omega oils and natural vitamins.",
      },
    ],
  },
  {
    id: "priority",
    title: "How do you usually prefer to shop for wellness?",
    subtitle:
      "We will still show you all three budget tiers side by side so you can compare clearly.",
    options: [
      {
        value: "practical",
        label: "Smart & Practical Value",
        description: "Reliable everyday quality at an approachable monthly cost.",
      },
      {
        value: "balanced",
        label: "Balanced All-Rounder",
        description: "Strong ingredient upgrades with steady day-to-day value.",
      },
      {
        value: "artisan",
        label: "Top-Shelf & Reserve Quality",
        description: "Highest-grade, small-batch, or grain-free premium picks.",
      },
    ],
  },
];

function findProductById(id: string): Product {
  const match = PRODUCTS.find((item) => item.id === id);
  return match ?? PRODUCTS[0];
}

// Deterministic rule engine — zero AI calls; swap in your exact rule matrix anytime
export function getRecommendationResult(
  answers: Record<string, string>
): RecommendationResult {
  const recipient = answers.recipient ?? "dogs";
  const stage = answers.stage ?? "adult";
  const focus = answers.focus ?? "daily";

  // ================= DOGS RULES =================
  if (recipient === "dogs") {
    const lowProduct = findProductById("dog-everyday-kibble");
    const midProduct =
      stage === "young"
        ? findProductById("dog-puppy-starter")
        : stage === "senior" && focus === "comfort"
          ? findProductById("dog-oatmeal-wash")
          : findProductById("dog-balanced-nutrition");
    const premiumProduct = findProductById("dog-premium-salmon");

    return {
      headline: "Curated Canine Wellness Picks",
      summary:
        "Based on your answers, we matched three dependable options across Everyday, Balanced, and Premium Quality budgets.",
      picks: [
        {
          tier: "low",
          tierLabel: "Low Budget · Smart Everyday",
          tierBadge: "Everyday Value",
          tierSubtitle: "Honest daily nutrition without overpaying",
          product: lowProduct,
          whyRecommended:
            "Chosen as a clean, reliable baseline that keeps daily meals gentle on the stomach while staying practical for regular monthly refills.",
          specialty: lowProduct.specialty,
        },
        {
          tier: "mid",
          tierLabel: "Mid-Range · Balanced Care",
          tierBadge: "Most Popular",
          tierSubtitle: "Upgraded targeted support for your selected stage",
          product: midProduct,
          whyRecommended:
            stage === "young"
              ? "Tailored specifically for early growth under 1 year—delivers DHA and balanced calcium without overwhelming young digestion."
              : stage === "senior" && focus === "comfort"
                ? "Picked for gentle senior comfort—calms dry, sensitive skin naturally while keeping grooming stress-free."
                : "Strikes the sweet spot between price and functional nutrition, combining real poultry with gut-friendly pumpkin and flaxseed.",
          specialty: midProduct.specialty,
        },
        {
          tier: "premium",
          tierLabel: "High Budget · Premium Quality",
          tierBadge: "Premium Reserve",
          tierSubtitle: "Top-tier grain-free nourishment & omega richness",
          product: premiumProduct,
          whyRecommended:
            "Our highest-grade formula for pet parents prioritizing lustrous coat health, natural joint support, and clean Norwegian salmon protein.",
          specialty: premiumProduct.specialty,
        },
      ],
    };
  }

  // ================= CATS RULES =================
  if (recipient === "cats") {
    const lowProduct = findProductById("cat-everyday-ocean");
    const midProduct =
      stage === "young"
        ? findProductById("cat-kitten-mousse")
        : findProductById("cat-indoor-hairball");
    const premiumProduct = findProductById("cat-premium-tuna");

    return {
      headline: "Curated Feline Wellness Picks",
      summary:
        "Here are three calm, structured feline matches spanning Everyday Value, Balanced Care, and Premium Quality.",
      picks: [
        {
          tier: "low",
          tierLabel: "Low Budget · Smart Everyday",
          tierBadge: "Everyday Value",
          tierSubtitle: "Complete daily feline staple with essential taurine",
          product: lowProduct,
          whyRecommended:
            "Selected for dependable everyday indoor feeding—covers essential taurine and savory ocean protein at a budget-friendly price.",
          specialty: lowProduct.specialty,
        },
        {
          tier: "mid",
          tierLabel: "Mid-Range · Balanced Care",
          tierBadge: "Most Popular",
          tierSubtitle: "Targeted indoor comfort & life-stage support",
          product: midProduct,
          whyRecommended:
            stage === "young"
              ? "Formulated for kittens under 1 year with a smooth, easy-to-eat texture that supports healthy early growth."
              : "Specifically balanced for indoor cats to reduce hairballs gently while keeping urinary mineral levels in check.",
          specialty: midProduct.specialty,
        },
        {
          tier: "premium",
          tierLabel: "High Budget · Premium Quality",
          tierBadge: "Premium Reserve",
          tierSubtitle: "High-moisture broth reserve for peak hydration",
          product: premiumProduct,
          whyRecommended:
            "Our top pick for hydration and picky appetites—real shredded tuna in slow-simmered broth with zero gums or grain fillers.",
          specialty: premiumProduct.specialty,
        },
      ],
    };
  }

  // ================= HUMAN WELLNESS RULES =================
  const lowProduct = findProductById("human-wellness-mix");
  const midProduct =
    focus === "comfort"
      ? findProductById("human-cardamom-spice")
      : findProductById("human-roasted-cashews");
  const premiumProduct = findProductById("human-mamra-almonds");

  return {
    headline: "Curated Human Wellness Picks",
    summary:
      "Three pure, unhurried pantry upgrades matched across Everyday, Balanced, and Premium Quality tiers.",
    picks: [
      {
        tier: "low",
        tierLabel: "Low Budget · Smart Everyday",
        tierBadge: "Everyday Value",
        tierSubtitle: "Wholesome daily snacking with zero refined sugar",
        product: lowProduct,
        whyRecommended:
          "An easy everyday nutrient upgrade combining seeds, walnuts, and berries for steady natural energy at an approachable price.",
        specialty: lowProduct.specialty,
      },
      {
        tier: "mid",
        tierLabel: "Mid-Range · Balanced Care",
        tierBadge: "Most Popular",
        tierSubtitle: "Clean small-batch pantry favorite",
        product: midProduct,
        whyRecommended:
          focus === "comfort"
            ? "Sourced from high-altitude Idukki estates for naturally soothing aroma in daily tea and home cooking."
            : "Lightly dry-roasted without palm oil, giving you crisp, creamy nutrition for balanced daily snacking.",
        specialty: midProduct.specialty,
      },
      {
        tier: "premium",
        tierLabel: "High Budget · Premium Quality",
        tierBadge: "Premium Reserve",
        tierSubtitle: "Unpolished heritage harvest rich in natural oils",
        product: premiumProduct,
        whyRecommended:
          "Our finest reserve dry fruit—unblanched Kashmiri Mamra almonds prized for superior vitamin E content and rich natural sweetness.",
        specialty: premiumProduct.specialty,
      },
    ],
  };
}