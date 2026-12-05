import type { IconName } from "@/components/Icons";

export interface ModalContent {
  title: string;
  message: string;
}

export interface NavLink {
  label: string;
  href: string;
  active?: boolean;
}

export interface CareFeature {
  icon: IconName;
  title: string;
  description: string;
}

export interface CareSectionContent {
  id: string;
  eyebrow: string;
  eyebrowAccent: "secondary" | "tertiary";
  title: string;
  summary: string;
  imageSrc: string;
  imageAlt: string;
  imageObjectPosition?: "center" | "top";
  imagePosition: "left" | "right";
  surface: "ivory" | "white";
  iconColorClass: string;
  features: CareFeature[];
}

export interface HowItWorksStep {
  label: string;
  icon: IconName;
  title: string;
  description: string;
  borderColorClass: string;
}

export const NAV_LINKS: NavLink[] = [
  { label: "Home", href: "#home", active: true },
  { label: "Skin Care", href: "#skin-care" },
  { label: "Hair Care", href: "#hair-care" },
  { label: "How It Works", href: "#how-it-works" },
  { label: "About", href: "#about" },
];

export const HERO_CONTENT = {
  eyebrow: "Personal Care Intelligence",
  headline: "Your Skin. Your Hair. Your Personal Care Journey.",
  description:
    "Discover personalized skin and hair care with intelligent insights designed around your individual needs.",
  primaryCta: "Start Your Skin Analysis",
  secondaryCta: "Explore Hair Care",
  imageSrc: "/images/hero-portrait.jpg",
  imageAlt:
    "Editorial portrait showcasing luminous natural skin and healthy hair in sculpted warm morning sunlight",
  snapshotMetrics: [
    { label: "Skin Hydration", value: "Balanced", tabular: true },
    { label: "Barrier Index", value: "88 / 100", tabular: true },
    { label: "Scalp Profile", value: "Calm", tabular: false },
  ],
};

export const INTRO_CONTENT = {
  eyebrow: "The Platform",
  headline: "Thoughtful daily care, simplified around you.",
  lead: "Everyday self-care shouldn't require decoding conflicting advice or guessing what your skin and hair need. SKINORA brings quiet intelligence to your daily routine—combining skin and hair insights in one calm, personal space.",
  body: "Designed for both men and women, the platform translates your concerns, environment, and habits into clear, sustainable rituals that evolve alongside you.",
  pillars: [
    {
      title: "Individualized Clarity",
      detail:
        "Guidance shaped around your unique complexion, scalp profile, and daily environment.",
    },
    {
      title: "Uncomplicated Rituals",
      detail:
        "Streamlined morning and evening routines built for consistency rather than clutter.",
    },
  ],
};

export const SKIN_CARE_CONTENT: CareSectionContent = {
  id: "skin-care",
  eyebrow: "Skin Care",
  eyebrowAccent: "secondary",
  title: "Precision insights for balanced, resilient skin.",
  summary:
    "Understand what your complexion needs today and adapt effortlessly as seasons and habits shift.",
  imageSrc: "/images/skincare-editorial.jpg",
  imageAlt:
    "Editorial close-up of healthy, balanced skin in soft warm morning window light",
  imageObjectPosition: "top",
  imagePosition: "left",
  surface: "ivory",
  iconColorClass: "text-secondary",
  features: [
    {
      icon: "face_retouching_natural",
      title: "Skin analysis",
      description:
        "Assess hydration, barrier comfort, and tone balance with guided intelligent evaluation.",
    },
    {
      icon: "spa",
      title: "Personalized routines",
      description:
        "Clear morning and evening step sequences curated around your specific sensitivities and goals.",
    },
    {
      icon: "monitoring",
      title: "Skin progress tracking",
      description:
        "Follow gradual changes over weeks to see what supports your skin.",
    },
  ],
};

export const HAIR_CARE_CONTENT: CareSectionContent = {
  id: "hair-care",
  eyebrow: "Hair Care",
  eyebrowAccent: "tertiary",
  title: "Targeted care from scalp foundation to strand.",
  summary:
    "Healthy hair begins with understanding your scalp environment, natural texture, and daily styling habits.",
  imageSrc: "/images/haircare-editorial.jpg",
  imageAlt:
    "High-editorial photograph of healthy natural hair texture in soft diffused daylight",
  imageObjectPosition: "center",
  imagePosition: "right",
  surface: "white",
  iconColorClass: "text-on-surface-variant",
  features: [
    {
      icon: "biotech",
      title: "Hair analysis",
      description:
        "Evaluate scalp balance, strand density, and moisture retention with structured diagnostics.",
    },
    {
      icon: "water_drop",
      title: "Personalized hair routines",
      description:
        "Receive balanced cleansing, scalp nourishment, and conditioning schedules tailored to your hair type.",
    },
    {
      icon: "timeline",
      title: "Hair progress tracking",
      description:
        "Track scalp comfort, strength, and seasonal adjustments across your personal care timeline.",
    },
  ],
};

export const HOW_IT_WORKS_CONTENT = {
  eyebrow: "How It Works",
  title: "Three calm steps toward lasting clarity.",
  subtitle:
    "A guided rhythm designed to take the guesswork out of daily skin and hair care.",
  steps: [
    {
      label: "Step 1",
      icon: "edit_note",
      title: "Understand",
      description:
        "Share your skin and hair concerns, daily habits, and environment.",
      borderColorClass: "border-primary",
    },
    {
      label: "Step 2",
      icon: "insights",
      title: "Discover",
      description:
        "Receive personalized care insights tailored to your profile.",
      borderColorClass: "border-secondary",
    },
    {
      label: "Step 3",
      icon: "check_circle",
      title: "Improve",
      description:
        "Follow your routine and track your journey with calm consistency.",
      borderColorClass: "border-tertiary",
    },
  ] satisfies HowItWorksStep[],
};

export const FINAL_CTA_CONTENT = {
  eyebrow: "Begin Your Routine",
  titlePrefix: "Ready for a personal care routine",
  titleEmphasis: "built around you?",
  description:
    "Start with a calm, structured understanding of your skin and hair—and build habits that last.",
  primaryCta: "Start Your Skin Analysis",
  secondaryCta: "Get Started",
};

export const MODAL_PRESETS = {
  login: {
    title: "Member Login",
    message:
      "Account sign-in and personal routine dashboards will be introduced in the next phase.",
  },
  getStarted: {
    title: "Get Started with SKINORA",
    message:
      "Your guided skin and hair care onboarding flow is scheduled for the next development phase.",
  },
  skinAnalysis: {
    title: "Skin Analysis Preview",
    message:
      "The interactive AI skin diagnostic will be connected in the next phase of SKINORA.",
  },
  journeyStart: {
    title: "Start Your Personal Care Journey",
    message:
      "Interactive skin and hair analysis onboarding will launch in the next phase.",
  },
  createProfile: {
    title: "Get Started with SKINORA",
    message:
      "Create your profile and begin tracking your personal care journey in the next phase.",
  },
  contact: {
    title: "Contact SKINORA",
    message:
      "Contact channels and consultation support will be available in the next phase.",
  },
  privacy: {
    title: "Privacy Policy",
    message:
      "SKINORA Privacy Policy documentation will be published prior to public launch.",
  },
  terms: {
    title: "Terms and Conditions",
    message:
      "SKINORA Terms and Conditions will be published prior to public launch.",
  },
  instagram: {
    title: "Instagram",
    message: "Official SKINORA social channels will open soon.",
  },
  linkedin: {
    title: "LinkedIn",
    message: "Official SKINORA social channels will open soon.",
  },
  twitter: {
    title: "X / Twitter",
    message: "Official SKINORA social channels will open soon.",
  },
} satisfies Record<string, ModalContent>;
