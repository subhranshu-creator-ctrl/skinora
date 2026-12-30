import assert from "node:assert/strict";
import fs from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

const projectRoot = process.cwd();

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      const targetNoExt = path.join(projectRoot, "src", specifier.slice(2));
      const tsPath = targetNoExt + ".ts";
      if (fs.existsSync(tsPath)) {
        return { url: pathToFileURL(tsPath).href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});

const seoMod = await import("../src/lib/seo.ts");
const robotsMod = await import("../src/app/robots.ts");
const sitemapMod = await import("../src/app/sitemap.ts");

test("Co-founder SEO registry, JSON-LD, sitemap & robots enforce Co-Founder & CEO designation and second co-founder privacy", () => {
  const cofounder = seoMod.getPrimaryPublicCofounder();
  assert.equal(cofounder.name, "Subhranshu Sekhar Panda");
  assert.equal(cofounder.designation, "Co-Founder & CEO");
  assert.equal(
    cofounder.organizationDesignation,
    "Co-Founder and CEO of GlowAi4U"
  );
  assert.equal(cofounder.slug, "/cofounder");
  assert.equal(
    cofounder.pageTitle,
    "Subhranshu Sekhar – Co-Founder & CEO of GlowAi4U"
  );
  assert.equal(cofounder.linkedInUrl, null);
  assert.equal(seoMod.getPublicLeadershipProfiles().length, 1);

  // Validate Root JSON-LD Graph (WebSite + Organization + connected Person)
  const rootGraph = seoMod.buildRootGraphJsonLd(true);
  assert.equal(rootGraph["@context"], "https://schema.org");
  assert.equal(rootGraph["@graph"].length, 3);
  const org = rootGraph["@graph"].find((n) => n["@type"] === "Organization");
  assert.ok(org);
  assert.equal(org.name, "GlowAi4U");
  assert.equal(org.url, "https://skinora-sand.vercel.app");
  assert.equal(org.founder["@id"], "https://skinora-sand.vercel.app/cofounder#person");
  assert.deepEqual(org.sameAs, ["https://www.instagram.com/care.skinbeauty4u/"]);

  const rootPerson = rootGraph["@graph"].find((n) => n["@type"] === "Person");
  assert.ok(rootPerson);
  assert.equal(rootPerson.name, "Subhranshu Sekhar Panda");
  assert.equal(rootPerson.alternateName, "Subhranshu Sekhar");
  assert.equal(rootPerson.jobTitle, "Co-Founder and CEO");
  assert.equal(rootPerson.worksFor["@id"], "https://skinora-sand.vercel.app/#organization");
  assert.equal(rootPerson.affiliation["@id"], "https://skinora-sand.vercel.app/#organization");
  assert.deepEqual(rootPerson.sameAs, ["https://www.instagram.com/care.skinbeauty4u/"]);
  assert.equal(
    rootPerson.image,
    "https://skinora-sand.vercel.app/images/subhranshu-sekhar.jpg"
  );

  // Validate Cofounder ProfilePage JSON-LD Graph
  const profileGraph = seoMod.buildCofounderProfilePageGraphJsonLd(false);
  const serialized = JSON.stringify(profileGraph);
  const person = profileGraph["@graph"].find((n) => n["@type"] === "Person");
  const profilePage = profileGraph["@graph"].find(
    (n) => n["@type"] === "ProfilePage"
  );
  const breadcrumb = profileGraph["@graph"].find(
    (n) => n["@type"] === "BreadcrumbList"
  );
  assert.ok(person);
  assert.ok(profilePage);
  assert.ok(breadcrumb);
  assert.ok(Array.isArray(person.knowsAbout) && person.knowsAbout.length > 0);
  assert.equal(person.name, "Subhranshu Sekhar Panda");
  assert.equal(person.alternateName, "Subhranshu Sekhar");
  assert.equal(person.jobTitle, "Co-Founder and CEO");
  assert.equal(person.url, "https://skinora-sand.vercel.app/cofounder");
  assert.equal(person.worksFor["@id"], "https://skinora-sand.vercel.app/#organization");
  assert.deepEqual(person.sameAs, ["https://www.instagram.com/care.skinbeauty4u/"]);
  assert.equal(
    person.image,
    "https://skinora-sand.vercel.app/images/skinbeauty-logo.png"
  );
  assert.equal(serialized.includes("linkedin.com"), false);
  assert.equal(serialized.includes("Private Limited"), false);
  assert.equal(serialized.includes("Pvt"), false);
  assert.equal(/kanhu/i.test(serialized), false);

  // Validate Portrait URL when portrait exists
  const withPortraitGraph = seoMod.buildCofounderProfilePageGraphJsonLd(true);
  const personWithImg = withPortraitGraph["@graph"].find(
    (n) => n["@type"] === "Person"
  );
  assert.equal(
    personWithImg.image,
    "https://skinora-sand.vercel.app/images/subhranshu-sekhar.jpg"
  );

  // Validate Sitemap
  const sitemapEntries = sitemapMod.default();
  const urls = sitemapEntries.map((e) => e.url);
  assert.ok(urls.includes("https://skinora-sand.vercel.app/"));
  assert.ok(urls.includes("https://skinora-sand.vercel.app/cofounder"));
  assert.ok(urls.includes("https://skinora-sand.vercel.app/about"));
  assert.ok(urls.includes("https://skinora-sand.vercel.app/contact"));
  for (const u of urls) {
    assert.equal(u.includes("/ceo"), false);
    assert.equal(u.includes("/dashboard"), false);
    assert.equal(u.includes("/founder"), false);
    assert.equal(u.includes("/signin"), false);
    assert.equal(u.includes("/signup"), false);
  }

  // Validate Robots.txt
  const robotsCfg = robotsMod.default();
  assert.equal(robotsCfg.sitemap, "https://skinora-sand.vercel.app/sitemap.xml");
  assert.ok(robotsCfg.rules[0].disallow.includes("/ceo"));
  assert.ok(robotsCfg.rules[0].disallow.includes("/dashboard"));
  assert.ok(robotsCfg.rules[0].disallow.includes("/api/"));
  assert.ok(robotsCfg.rules[0].allow.includes("/cofounder"));

  // Verify homepage does NOT display the removed Consultancy leadership links,
  // while About Us links directly via Leadership Profile to /cofounder
  const homeShellContent = fs.readFileSync(
    path.join(projectRoot, "src/components/HomepageShell.tsx"),
    "utf8"
  );
  assert.equal(homeShellContent.includes("Led by Subhranshu Sekhar"), false);
  assert.equal(homeShellContent.includes('href="/cofounder"'), false);

  const aboutClientContent = fs.readFileSync(
    path.join(projectRoot, "src/components/AboutPageClient.tsx"),
    "utf8"
  );
  assert.ok(aboutClientContent.includes('href="/cofounder"'));
  assert.ok(aboutClientContent.includes("Leadership Profile"));

  const cofounderClientContent = fs.readFileSync(
    path.join(projectRoot, "src/components/CofounderProfileClient.tsx"),
    "utf8"
  );
  assert.equal(
    cofounderClientContent.includes("public/images/"),
    false,
    "Do not leak internal repository paths onto public HTML"
  );

  // Verify zero public exposure of second founder in public components
  for (const rel of [
    "src/app/cofounder/page.tsx",
    "src/components/CofounderProfileClient.tsx",
    "src/components/HomepageShell.tsx",
    "src/components/AboutPageClient.tsx",
    "src/components/Footer.tsx",
    "src/app/layout.tsx",
    "src/app/page.tsx",
    "src/app/about/page.tsx",
    "src/app/contact/page.tsx",
  ]) {
    const content = fs.readFileSync(path.join(projectRoot, rel), "utf8");
    assert.equal(
      /kanhu/i.test(content),
      false,
      `${rel} must not expose private co-founder identity`
    );
    assert.equal(
      /\bFounder\s*&\s*CEO\b/i.test(content) && !/Co-Founder\s*&\s*CEO/i.test(content),
      false,
      `${rel} must use Co-Founder & CEO designation`
    );
  }

  const rootLayoutSrc = fs.readFileSync(
    path.join(projectRoot, "src/app/layout.tsx"),
    "utf8"
  );
  assert.equal(
    rootLayoutSrc.includes("VHluGc1_1FTiOJ56N2KGQSREH5o_GIPq36DwyrMAVLk"),
    true,
    "Existing Google Search Console verification tag must be preserved"
  );
  assert.equal(
    rootLayoutSrc.includes("GIbKoYzItquwORol0vh2AWWBPMpr46gV7YLsdz6Dbxg"),
    true,
    "Second Google Search Console verification tag must be present in root layout"
  );
  assert.equal(
    fs.existsSync(path.join(projectRoot, "public/images/skinbeauty-logo.png")),
    true,
    "Official logo referenced by OFFICIAL_LOGO_URL must exist on disk"
  );
  assert.equal(
    aboutClientContent.includes("skinbeauty4u.in"),
    false,
    "About page link must use canonical SITE_URL rather than legacy .in domain"
  );
});
