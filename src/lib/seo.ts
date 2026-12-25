export const SITE_URL = "https://skinora-sand.vercel.app";
export const BRAND_NAME = "Skinbeauty4u";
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
    name: "Subhranshu Sekhar",
    designation: "Co-Founder & CEO",
    organizationDesignation: "Co-Founder & CEO of Skinbeauty4u",
    pageTitle: "Subhranshu Sekhar – Co-Founder & CEO of Skinbeauty4u",
    shortBio:
      "Subhranshu Sekhar is Co-Founder & CEO of Skinbeauty4u, an AI-powered skin analysis and personalised skincare guidance online platform.",
    paragraphs: [
      "Subhranshu Sekhar is the Co-Founder & CEO of Skinbeauty4u, leading product strategy, customer experience, and digital operations for the online beauty-technology platform.",
      "At Skinbeauty4u, Subhranshu focuses on making structured, visual skin analysis and personalised skincare routines accessible online — combining computer-vision image assessment, transparent AI reporting, and practical daily care education.",
      "Under his leadership as Co-Founder & CEO, Skinbeauty4u prioritizes honest communication, clear distinctions between cosmetic observations and medical care, and strict protection of user privacy across every report and analysis session.",
    ],
    whyFounded: [
      "Everyday consumers often navigate conflicting skincare advice, confusing ingredient lists, and expensive guesswork without knowing which visible characteristics matter most for their routine.",
      "Skinbeauty4u was created to remove unnecessary complexity: giving individuals a quiet, thoughtful online space to examine visible skin indicators, learn what their skin may respond to, and build consistent morning and evening habits with confidence.",
    ],
    vision:
      "To make intelligent, understandable, and transparent skincare education accessible to everyone — free from intimidating jargon or unrealistic promises.",
    mission:
      "To empower individuals with accessible AI-assisted visible skin insights, structured cosmetic routine guidance, and honest reporting that respects personal privacy and clarity.",
    platformOverview:
      "Skinbeauty4u combines guided facial photo assessment, AI-assisted visual analysis across key surface dimensions (texture appearance, tone evenness, visible blemish activity, surface oil balance, and pore appearance), personalised routine steps, and verifiable digital reports designed strictly for informational and cosmetic self-care guidance.",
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
      "Skinbeauty4u is an AI-powered online skin analysis and personalised skincare guidance startup platform.",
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
    jobTitle: cofounder.designation,
    description: cofounder.shortBio,
    url: `${SITE_URL}${cofounder.slug}`,
    image: resolveCofounderImageUrl(hasPortrait),
    knowsAbout: [
      "AI Skin Analysis",
      "Personalised Skincare Guidance",
      "Digital Beauty Intelligence",
    ],
    worksFor: {
      "@id": `${SITE_URL}/#organization`,
    },
    sameAs: personSameAs,
  };
}

export function buildRootGraphJsonLd() {
  return {
    "@context": "https://schema.org",
    "@graph": [buildWebsiteJsonLd(), buildOrganizationJsonLd()],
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
            name: "Skinbeauty4u",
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
