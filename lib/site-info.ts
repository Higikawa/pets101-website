export interface SiteInfoSection {
  key: string;
  title: string;
  content: string;
  is_visible: boolean;
  sort_order: number;
  updated_at?: string;
}

export const SITE_INFO_KEYS = [
  "our_story",
  "privacy_policy",
  "terms_and_conditions",
  "cancellation_refund_policy",
  "shipping_policy",
] as const;

export type SiteInfoKey = (typeof SITE_INFO_KEYS)[number];

export const SITE_INFO_ANCHOR_BY_KEY: Record<string, string> = {
  our_story: "our-story",
  privacy_policy: "privacy-policy",
  terms_and_conditions: "terms-and-conditions",
  cancellation_refund_policy: "cancellation-refund-policy",
  shipping_policy: "shipping-policy",
};

export const STORE_CONTACT_EMAIL = "petsandhuman04@gmail.com";

export function isValidSiteInfoKey(raw: string): raw is SiteInfoKey {
  return (SITE_INFO_KEYS as readonly string[]).includes(raw);
}

export const DEFAULT_SITE_INFO_SECTIONS: SiteInfoSection[] = [
  {
    key: "our_story",
    title: "Our Story",
    content:
      "Welcome to Pets & Human — a health and wellness store crafted for pets and the people who care for them.\n\nWe bring together thoughtful pet nutrition, calm everyday accessories, and wholesome dry fruits, nuts, and spices under one trusted roof.",
    is_visible: true,
    sort_order: 1,
  },
  {
    key: "privacy_policy",
    title: "Privacy Policy",
    content: "",
    is_visible: true,
    sort_order: 2,
  },
  {
    key: "terms_and_conditions",
    title: "Terms & Conditions",
    content: "",
    is_visible: true,
    sort_order: 3,
  },
  {
    key: "cancellation_refund_policy",
    title: "Cancellation & Refund Policy",
    content: "",
    is_visible: true,
    sort_order: 4,
  },
  {
    key: "shipping_policy",
    title: "Shipping & Delivery Policy",
    content: "",
    is_visible: true,
    sort_order: 5,
  },
];
