const DEFAULT_SITE_URL = "https://skinora-sand.vercel.app";
export const SITE_URL =
  (process.env.NEXT_PUBLIC_SITE_URL || DEFAULT_SITE_URL)
    .trim()
    .replace(/\/+$/, "") || DEFAULT_SITE_URL;
export const BRAND_NAME = "GlowAi4U";
export const BRAND_TAGLINE = "YOUR SKIN, YOUR HAIR, OUR SCIENCE";
export const OFFICIAL_LOGO_URL = `${SITE_URL}/images/skinbeauty-logo.png`;
export const INSTAGRAM_HANDLE = "@care.skinbeauty4u";
export const INSTAGRAM_URL = "https://www.instagram.com/care.skinbeauty4u/";
export const COFOUNDER_PORTRAIT_REL = "/images/subhranshu-sekhar.jpg";

export interface PublicLeadershipProfile {
  id: string;
  slug: string;
  name: string;
  designation: string;
  organizationDesignation: string;
  pageTitle: string;
  shortBio: string;
  paragraphs: string[];
  whyFounded: string[];
  vision: string;
  mission: string;
  platformOverview: string;
  portraitRelPath: string;
  instagramUrl: string;
  instagramHandle: string;
  /** Populate with verified LinkedIn URL when supplied; kept null until provided. */
  linkedInUrl: string | null;
  isPublic: boolean;
}

/**
 * Extensible leadership registry.
 * Only profiles explicitly marked `isPublic: true` are ever exposed on public pages,
 * sitemaps, metadata, or JSON-LD structured data.
 */
const LEADERSHIP_REGISTRY: PublicLeadershipProfile[] = [
  {
    id: "subhranshu-sekhar",
    slug: "/cofounder",
    name: "Subhranshu Sekhar Panda",
    designation: "Co-Founder & CEO",
    organizationDesignation: "Co-Founder and CEO of GlowAi4U",
    pageTitle: "Subhranshu Sekhar – Co-Founder & CEO of GlowAi4U",
    shortBio:
      "Subhranshu Sekhar Panda is Co-Founder & CEO of GlowAi4U, an AI-powered skin analysis and personalised skincare guidance online platform.",
    paragraphs: [
      "Subhranshu Sekhar Panda (publicly known as Subhranshu Sekhar) serves as Co-Founder and Chief Executive Officer (CEO) of GlowAi4U, guiding the platform's overall product vision, architecture direction, and digital customer experience.",
      "Background & Journey: Driven by a strong interest in practical beauty-technology and accessible self-care education, Subhranshu co-founded GlowAi4U to transform fragmented online skincare guesswork into a structured, transparent, digital-first experience.",
      "Role & Contributions to GlowAi4U: As Co-Founder and CEO, he oversees the core AI skin and visible hair analysis workflows, structured AI assessment report design, user privacy safeguards, transparent pricing governance, and end-to-end platform quality across the GlowAi4U ecosystem.",
      "Leadership Principle: Subhranshu champions calm, honest beauty-tech communication — clearly separating cosmetic visual insights from medical diagnosis while helping everyday users make informed personal-care choices with confidence.",
    ],
    whyFounded: [
      "Everyday consumers often navigate conflicting skincare advice, confusing ingredient lists, and expensive guesswork without knowing which visible characteristics matter most for their routine.",
      "GlowAi4U was created to remove unnecessary complexity: giving individuals a quiet, thoughtful online space to examine visible skin indicators, learn what their skin may respond to, and build consistent morning and evening habits with confidence.",
    ],
    vision:
      "To make intelligent, understandable, and transparent skincare education accessible to everyone — free from intimidating jargon or unrealistic promises.",
    mission:
      "To empower individuals with accessible AI-assisted visible skin insights, structured cosmetic routine guidance, and honest reporting that respects personal privacy and clarity.",
    platformOverview:
      "GlowAi4U combines guided facial photo assessment, AI-assisted visual analysis across key surface dimensions (texture appearance, tone evenness, visible blemish activity, surface oil balance, and pore appearance), personalised routine steps, and verifiable digital reports designed strictly for informational and cosmetic self-care guidance.",
    portraitRelPath: COFOUNDER_PORTRAIT_REL,
    instagramUrl: INSTAGRAM_URL,
    instagramHandle: INSTAGRAM_HANDLE,
    linkedInUrl: null,
    isPublic: true,
  },
];

export function getPublicLeadershipProfiles(): PublicLeadershipProfile[] {
  return LEADERSHIP_REGISTRY.filter((profile) => profile.isPublic);
}

export function getPrimaryPublicCofounder(): PublicLeadershipProfile {
  return LEADERSHIP_REGISTRY[0];
}

export function resolveCofounderImageUrl(hasPortrait = false): string {
  return hasPortrait ? `${SITE_URL}${COFOUNDER_PORTRAIT_REL}` : OFFICIAL_LOGO_URL;
}

export function buildWebsiteJsonLd() {
  return {
    "@type": "WebSite",
    "@id": `${SITE_URL}/#website`,
    url: SITE_URL,
    name: BRAND_NAME,
    description: `${BRAND_NAME} — ${BRAND_TAGLINE}. AI-powered online skin analysis and personalised skincare guidance platform.`,
    publisher: { "@id": `${SITE_URL}/#organization` },
  };
}

export function buildOrganizationJsonLd() {
  const cofounder = getPrimaryPublicCofounder();
  const orgSameAs = [INSTAGRAM_URL];
  if (cofounder.linkedInUrl) {
    orgSameAs.push(cofounder.linkedInUrl);
  }

  return {
    "@type": "Organization",
    "@id": `${SITE_URL}/#organization`,
    name: BRAND_NAME,
    url: SITE_URL,
    logo: {
      "@type": "ImageObject",
      url: OFFICIAL_LOGO_URL,
    },
    description:
      "GlowAi4U is an AI-powered online skin analysis and personalised skincare guidance startup platform.",
    founder: {
      "@id": `${SITE_URL}${cofounder.slug}#person`,
    },
    sameAs: orgSameAs,
  };
}

export function buildCofounderPersonJsonLd(hasPortrait = false) {
  const cofounder = getPrimaryPublicCofounder();
  const personSameAs = [cofounder.instagramUrl];
  if (cofounder.linkedInUrl) {
    personSameAs.push(cofounder.linkedInUrl);
  }

  return {
    "@type": "Person",
    "@id": `${SITE_URL}${cofounder.slug}#person`,
    name: cofounder.name,
    alternateName: "Subhranshu Sekhar",
    jobTitle: "Co-Founder and CEO",
    description: cofounder.shortBio,
    url: `${SITE_URL}${cofounder.slug}`,
    mainEntityOfPage: `${SITE_URL}${cofounder.slug}`,
    image: resolveCofounderImageUrl(hasPortrait),
    knowsAbout: [
      "AI Skin Analysis",
      "Personalised Skincare Guidance",
      "Digital Beauty Intelligence",
    ],
    worksFor: {
      "@id": `${SITE_URL}/#organization`,
    },
    affiliation: {
      "@id": `${SITE_URL}/#organization`,
    },
    sameAs: personSameAs,
  };
}

export function buildRootGraphJsonLd(hasPortrait = false) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      buildWebsiteJsonLd(),
      buildOrganizationJsonLd(),
      buildCofounderPersonJsonLd(hasPortrait),
    ],
  };
}

export function buildCofounderProfilePageGraphJsonLd(hasPortrait = false) {
  const cofounder = getPrimaryPublicCofounder();
  const personEntity = buildCofounderPersonJsonLd(hasPortrait);

  return {
    "@context": "https://schema.org",
    "@graph": [
      personEntity,
      {
        "@type": "BreadcrumbList",
        "@id": `${SITE_URL}${cofounder.slug}#breadcrumb`,
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: "GlowAi4U",
            item: SITE_URL,
          },
          {
            "@type": "ListItem",
            position: 2,
            name: `${cofounder.name} – ${cofounder.designation}`,
            item: `${SITE_URL}${cofounder.slug}`,
          },
        ],
      },
      {
        "@type": "ProfilePage",
        "@id": `${SITE_URL}${cofounder.slug}#profilepage`,
        url: `${SITE_URL}${cofounder.slug}`,
        name: cofounder.pageTitle,
        description: cofounder.shortBio,
        isPartOf: { "@id": `${SITE_URL}/#website` },
        breadcrumb: { "@id": `${SITE_URL}${cofounder.slug}#breadcrumb` },
        about: { "@id": `${SITE_URL}${cofounder.slug}#person` },
        mainEntity: { "@id": `${SITE_URL}${cofounder.slug}#person` },
      },
    ],
  };
}
