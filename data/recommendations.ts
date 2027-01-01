import {
  PRODUCTS,
  ageToMonths,
  cleanOptionalText,
  type BudgetTier,
  type DepartmentId,
  type Product,
} from "@/data/products";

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
  specialty: string | null;
}

export interface RecommendationResult {
  headline: string;
  summary: string;
  picks: RecommendationPick[];
}

export interface PetProfileRow {
  id: string;
  user_id: string;
  pet_name: string;
  pet_type: string;
  pet_age_years: number | null;
  life_stage: string;
  budget_tier: string;
  answers: Record<string, string> | null;
  quiz_answers?: Record<string, string> | null;
  active_combination_id?: string | null;
  active_combination_version?: number | null;
  active_recommendation_snapshot?: {
    high?: string[];
    mid?: string[];
    low?: string[];
  } | null;
  pending_combination_version?: number | null;
  pending_recommendation_snapshot?: {
    high?: string[];
    mid?: string[];
    low?: string[];
  } | null;
  dismissed_combination_version?: number | null;
  created_at: string;
}

export function buildQuizAnswersFromPetProfile(
  pet: PetProfileRow
): Record<string, string> {
  const base: Record<string, string> = {};
  if (pet.answers && typeof pet.answers === "object") {
    for (const [k, v] of Object.entries(pet.answers)) {
      if (typeof v === "string" && v.trim()) {
        base[k] = v.trim();
      }
    }
  }

  if (
    pet.pet_type === "dogs" ||
    pet.pet_type === "cats" ||
    pet.pet_type === "birds-small"
  ) {
    base.recipient = pet.pet_type;
  } else if (!base.recipient) {
    base.recipient = "dogs";
  }

  if (!base.stage) {
    if (pet.life_stage === "puppy-kitten") {
      base.stage = "young";
    } else if (pet.life_stage === "senior") {
      base.stage = "senior";
    } else if (pet.life_stage === "adult") {
      base.stage = "adult";
    } else if (
      pet.pet_age_years !== null &&
      pet.pet_age_years !== undefined &&
      Number.isFinite(Number(pet.pet_age_years))
    ) {
      const age = Number(pet.pet_age_years);
      base.stage = age < 1 ? "young" : age >= 7 ? "senior" : "adult";
    } else {
      base.stage = "adult";
    }
  }

  if (!base.focus) {
    base.focus = "daily";
  }

  if (!base.priority) {
    if (pet.budget_tier === "low") {
      base.priority = "practical";
    } else if (pet.budget_tier === "premium") {
      base.priority = "artisan";
    } else {
      base.priority = "balanced";
    }
  }

  return base;
}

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
        value: "birds-small",
        label: "Birds & Small Pets",
        description: "Clean seed blends, natural chews, and habitat care.",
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

function isProductInStock(product: Product): boolean {
  if (product.inStock === false) return false;
  if (product.stockQuantity !== undefined && product.stockQuantity <= 0) {
    return false;
  }
  return true;
}

function matchesStageHint(product: Product, stage: string): boolean {
  if (product.lifeStage === "all") return true;
  const minMonths = ageToMonths(product.minAgeYears, product.ageMinUnit);
  const maxMonths = ageToMonths(product.maxAgeYears, product.ageMaxUnit);
  if (stage === "young") {
    return (
      product.lifeStage === "puppy-kitten" ||
      (minMonths !== null && minMonths <= 12)
    );
  }
  if (stage === "senior") {
    return (
      product.lifeStage === "senior" ||
      (maxMonths !== null && maxMonths >= 84)
    );
  }
  return product.lifeStage === "adult" || !product.lifeStage;
}

function pickProductForTier(
  deptProducts: Product[],
  preferredId: string,
  tier: BudgetTier,
  stage: string,
  usedIds: Set<string>
): Product | null {
  const available = deptProducts.filter((item) => !usedIds.has(item.id));
  const pool = available.length > 0 ? available : deptProducts;

  const exactMatch = pool.find((item) => item.id === preferredId);
  if (exactMatch) {
    usedIds.add(exactMatch.id);
    return exactMatch;
  }

  const tierAndStageMatch = pool.find(
    (item) => item.budgetTier === tier && matchesStageHint(item, stage)
  );
  if (tierAndStageMatch) {
    usedIds.add(tierAndStageMatch.id);
    return tierAndStageMatch;
  }

  const tierMatch = pool.find((item) => item.budgetTier === tier);
  if (tierMatch) {
    usedIds.add(tierMatch.id);
    return tierMatch;
  }

  const fallback = pool[0] ?? null;
  if (fallback) {
    usedIds.add(fallback.id);
  }
  return fallback;
}

export function getRecommendationResult(
  answers: Record<string, string>,
  products: Product[] = PRODUCTS
): RecommendationResult {
  const recipient = (answers.recipient ?? "dogs") as DepartmentId;
  const stage = answers.stage ?? "adult";
  const focus = answers.focus ?? "daily";

  const inStockDeptProducts = products.filter(
    (item) => item.department === recipient && isProductInStock(item)
  );

  if (recipient === "dogs") {
    if (inStockDeptProducts.length === 0) {
      return {
        headline: "Curated Canine Wellness Picks",
        summary:
          "All items in our Dogs shelf are currently restocking. Please check our full store for upcoming arrivals or other departments.",
        picks: [],
      };
    }

    const usedIds = new Set<string>();
    const lowProduct = pickProductForTier(
      inStockDeptProducts,
      "dog-everyday-kibble",
      "low",
      stage,
      usedIds
    );
    const preferredMidId =
      stage === "young"
        ? "dog-puppy-starter"
        : stage === "senior" && focus === "comfort"
          ? "dog-oatmeal-wash"
          : "dog-balanced-nutrition";
    const midProduct = pickProductForTier(
      inStockDeptProducts,
      preferredMidId,
      "mid",
      stage,
      usedIds
    );
    const premiumProduct = pickProductForTier(
      inStockDeptProducts,
      "dog-premium-salmon",
      "premium",
      stage,
      usedIds
    );

    const candidatePicks: RecommendationPick[] = [];
    if (lowProduct) {
      candidatePicks.push({
        tier: "low",
        tierLabel: "Low Budget · Smart Everyday",
        tierBadge: "Everyday Value",
        tierSubtitle: "Honest daily nutrition without overpaying",
        product: lowProduct,
        whyRecommended:
          "Chosen as a clean, reliable baseline that keeps daily meals gentle on the stomach while staying practical for regular monthly refills.",
        specialty: cleanOptionalText(lowProduct.specialty),
      });
    }
    if (midProduct && midProduct.id !== lowProduct?.id) {
      candidatePicks.push({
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
        specialty: cleanOptionalText(midProduct.specialty),
      });
    }
    if (
      premiumProduct &&
      premiumProduct.id !== lowProduct?.id &&
      premiumProduct.id !== midProduct?.id
    ) {
      candidatePicks.push({
        tier: "premium",
        tierLabel: "High Budget · Premium Quality",
        tierBadge: "Premium Reserve",
        tierSubtitle: "Top-tier grain-free nourishment & omega richness",
        product: premiumProduct,
        whyRecommended:
          "Our highest-grade formula for pet parents prioritizing lustrous coat health, natural joint support, and clean Norwegian salmon protein.",
        specialty: cleanOptionalText(premiumProduct.specialty),
      });
    }

    return {
      headline: "Curated Canine Wellness Picks",
      summary:
        "Based on your answers, we matched live in-stock options across Everyday, Balanced, and Premium Quality budgets.",
      picks: candidatePicks,
    };
  }

  if (recipient === "cats") {
    if (inStockDeptProducts.length === 0) {
      return {
        headline: "Curated Feline Wellness Picks",
        summary:
          "All items in our Cats shelf are currently restocking. Please check our full store for upcoming arrivals or other departments.",
        picks: [],
      };
    }

    const usedIds = new Set<string>();
    const lowProduct = pickProductForTier(
      inStockDeptProducts,
      "cat-everyday-ocean",
      "low",
      stage,
      usedIds
    );
    const preferredMidId =
      stage === "young" ? "cat-kitten-mousse" : "cat-indoor-hairball";
    const midProduct = pickProductForTier(
      inStockDeptProducts,
      preferredMidId,
      "mid",
      stage,
      usedIds
    );
    const premiumProduct = pickProductForTier(
      inStockDeptProducts,
      "cat-premium-tuna",
      "premium",
      stage,
      usedIds
    );

    const candidatePicks: RecommendationPick[] = [];
    if (lowProduct) {
      candidatePicks.push({
        tier: "low",
        tierLabel: "Low Budget · Smart Everyday",
        tierBadge: "Everyday Value",
        tierSubtitle: "Complete daily feline staple with essential taurine",
        product: lowProduct,
        whyRecommended:
          "Selected for dependable everyday indoor feeding—covers essential taurine and savory ocean protein at a budget-friendly price.",
        specialty: cleanOptionalText(lowProduct.specialty),
      });
    }
    if (midProduct && midProduct.id !== lowProduct?.id) {
      candidatePicks.push({
        tier: "mid",
        tierLabel: "Mid-Range · Balanced Care",
        tierBadge: "Most Popular",
        tierSubtitle: "Targeted indoor comfort & life-stage support",
        product: midProduct,
        whyRecommended:
          stage === "young"
            ? "Formulated for kittens under 1 year with a smooth, easy-to-eat texture that supports healthy early growth."
            : "Specifically balanced for indoor cats to reduce hairballs gently while keeping urinary mineral levels in check.",
        specialty: cleanOptionalText(midProduct.specialty),
      });
    }
    if (
      premiumProduct &&
      premiumProduct.id !== lowProduct?.id &&
      premiumProduct.id !== midProduct?.id
    ) {
      candidatePicks.push({
        tier: "premium",
        tierLabel: "High Budget · Premium Quality",
        tierBadge: "Premium Reserve",
        tierSubtitle: "High-moisture broth reserve for peak hydration",
        product: premiumProduct,
        whyRecommended:
          "Our top pick for hydration and picky appetites—real shredded tuna in slow-simmered broth with zero gums or grain fillers.",
        specialty: cleanOptionalText(premiumProduct.specialty),
      });
    }

    return {
      headline: "Curated Feline Wellness Picks",
      summary:
        "Here are calm, live in-stock feline matches spanning Everyday Value, Balanced Care, and Premium Quality.",
      picks: candidatePicks,
    };
  }

  if (recipient === "birds-small") {
    if (inStockDeptProducts.length === 0) {
      return {
        headline: "Curated Birds & Small Pets Picks",
        summary:
          "All items in our Birds & Small Pets shelf are currently restocking. Please check our full store for upcoming arrivals or other departments.",
        picks: [],
      };
    }

    const usedIds = new Set<string>();
    const lowProduct = pickProductForTier(
      inStockDeptProducts,
      "",
      "low",
      stage,
      usedIds
    );
    const midProduct = pickProductForTier(
      inStockDeptProducts,
      "",
      "mid",
      stage,
      usedIds
    );
    const premiumProduct = pickProductForTier(
      inStockDeptProducts,
      "",
      "premium",
      stage,
      usedIds
    );

    const candidatePicks: RecommendationPick[] = [];
    if (lowProduct) {
      candidatePicks.push({
        tier: "low",
        tierLabel: "Low Budget · Smart Everyday",
        tierBadge: "Everyday Value",
        tierSubtitle: "Clean daily foraging & nutrition staples",
        product: lowProduct,
        whyRecommended:
          "Selected as a clean everyday seed and habitat blend for small companions without dusty fillers.",
        specialty: cleanOptionalText(lowProduct.specialty),
      });
    }
    if (midProduct && midProduct.id !== lowProduct?.id) {
      candidatePicks.push({
        tier: "mid",
        tierLabel: "Mid-Range · Balanced Care",
        tierBadge: "Most Popular",
        tierSubtitle: "Enrichment treats & daily digestive support",
        product: midProduct,
        whyRecommended:
          "Balances natural nibbles and foraging enrichment to keep smaller companions active and calm.",
        specialty: cleanOptionalText(midProduct.specialty),
      });
    }
    if (
      premiumProduct &&
      premiumProduct.id !== lowProduct?.id &&
      premiumProduct.id !== midProduct?.id
    ) {
      candidatePicks.push({
        tier: "premium",
        tierLabel: "High Budget · Premium Quality",
        tierBadge: "Premium Reserve",
        tierSubtitle: "Top-shelf botanical habitat & nutrition care",
        product: premiumProduct,
        whyRecommended:
          "Our finest small-pet reserve blend crafted for superior freshness and enrichment.",
        specialty: cleanOptionalText(premiumProduct.specialty),
      });
    }

    return {
      headline: "Curated Birds & Small Pets Picks",
      summary:
        "Live in-stock matches for your smaller companion spanning Everyday, Balanced, and Premium Quality tiers.",
      picks: candidatePicks,
    };
  }

  if (inStockDeptProducts.length === 0) {
    return {
      headline: "Curated Human Wellness Picks",
      summary:
        "All items in our Human Wellness shelf are currently restocking. Please check our full store for upcoming arrivals or other departments.",
      picks: [],
    };
  }

  const usedIds = new Set<string>();
  const lowProduct = pickProductForTier(
    inStockDeptProducts,
    "human-wellness-mix",
    "low",
    stage,
    usedIds
  );
  const preferredMidId =
    focus === "comfort" ? "human-cardamom-spice" : "human-roasted-cashews";
  const midProduct = pickProductForTier(
    inStockDeptProducts,
    preferredMidId,
    "mid",
    stage,
    usedIds
  );
  const premiumProduct = pickProductForTier(
    inStockDeptProducts,
    "human-mamra-almonds",
    "premium",
    stage,
    usedIds
  );

  const candidatePicks: RecommendationPick[] = [];
  if (lowProduct) {
    candidatePicks.push({
      tier: "low",
      tierLabel: "Low Budget · Smart Everyday",
      tierBadge: "Everyday Value",
      tierSubtitle: "Wholesome daily snacking with zero refined sugar",
      product: lowProduct,
      whyRecommended:
        "An easy everyday nutrient upgrade combining seeds, walnuts, and berries for steady natural energy at an approachable price.",
      specialty: cleanOptionalText(lowProduct.specialty),
    });
  }
  if (midProduct && midProduct.id !== lowProduct?.id) {
    candidatePicks.push({
      tier: "mid",
      tierLabel: "Mid-Range · Balanced Care",
      tierBadge: "Most Popular",
      tierSubtitle: "Clean small-batch pantry favorite",
      product: midProduct,
      whyRecommended:
        focus === "comfort"
          ? "Sourced from high-altitude Idukki estates for naturally soothing aroma in daily tea and home cooking."
          : "Lightly dry-roasted without palm oil, giving you crisp, creamy nutrition for balanced daily snacking.",
      specialty: cleanOptionalText(midProduct.specialty),
    });
  }
  if (
    premiumProduct &&
    premiumProduct.id !== lowProduct?.id &&
    premiumProduct.id !== midProduct?.id
  ) {
    candidatePicks.push({
      tier: "premium",
      tierLabel: "High Budget · Premium Quality",
      tierBadge: "Premium Reserve",
      tierSubtitle: "Unpolished heritage harvest rich in natural oils",
      product: premiumProduct,
      whyRecommended:
        "Our finest reserve dry fruit—unblanched Kashmiri Mamra almonds prized for superior vitamin E content and rich natural sweetness.",
      specialty: cleanOptionalText(premiumProduct.specialty),
    });
  }

  return {
    headline: "Curated Human Wellness Picks",
    summary:
      "Live, in-stock pantry upgrades matched across Everyday, Balanced, and Premium Quality tiers.",
    picks: candidatePicks,
  };
}
