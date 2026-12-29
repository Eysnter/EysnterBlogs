import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import test from "node:test";

const pagesDir = fileURLToPath(new URL("../src/pages/", import.meta.url));
const footerFile = fileURLToPath(
	new URL("../src/components/organisms/Footer.astro", import.meta.url),
);

test("page-scope agent instructions are not an Astro route", () => {
	assert.equal(existsSync(join(pagesDir, "AGENTS.md")), false);
	assert.equal(existsSync(join(pagesDir, "_AGENTS.md")), true);
});

test("package footer preserves current Eysnter Blog branding and feed/version links", async () => {
 const footer = await readFile(footerFile, "utf8");
 const pkg = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
 assert.equal(pkg.name, "eysnter-blog-web");
 assert.match(pkg.repository.url, /github\.com\/Eysnter\/EysnterBlog/);
 assert.match(footer, /label: "Eysnter Blog", href: "https:\/\/github\.com\/Eysnter\/EysnterBlog"/);
 assert.match(footer, /version=\{packageMetadata\.version\}/);
 assert.match(footer, /versionHref="https:\/\/github\.com\/Eysnter\/EysnterBlog"/);
 assert.match(footer, /label: "RSS", href: url\("rss\/"\)/);
 assert.match(footer, /label: "Atom", href: url\("atom\/"\)/);
 assert.match(footer, /label: "Sitemap", href: url\("sitemap-index\.xml"\)/);
 assert.doesNotMatch(footer, /github\.com\/yCENzh\/shirones|npmjs\.com\/package\/shirones/);
});