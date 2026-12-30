/**
 * Compare class selectors to literals in Blood, native templates and first-party scripts.
 * Run: npm run audit:css
 *
 * False positives are expected (Datastar fragments, state classes). Review before deleting rules.
 */
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { MINIFIED_STYLESHEETS, PUBLIC, ROOT } from "./assets.ts";

const CSS_PATHS = MINIFIED_STYLESHEETS.map((name) => join(PUBLIC, name));
const sources = globSync(
  ["{src,native,templates}/**/*.{blood,bl,bld,c,h,html}", "*.blood", "public/*.js"],
  { cwd: ROOT, exclude: ["package.blood", "public/datastar.js", "public/popover.min.js"] },
);

const ALWAYS_USED = new Set([
  "icon",
  "icon-start",
  "icon-end",
  "icon-only",
  "with-sidebar",
  "visually-hidden",
  "desktop-only",
  "mobile-only",
  "is-active",
  "is-open",
  "is-loading",
  "is-error",
  "is-success",
  "pulse",
  "pressed",
  "sidebar-toggle-input",
  "sidebar-scrim",
  "theme-toggle",
  "skip-link",
]);

function classesFromSource(text: string): Set<string> {
  const found = new Set<string>();
  const patterns = [
    /class\s*=\s*["']([^"']+)["']/g,
    /(?:class|className)\s*:\s*["']([^"']+)["']/g,
    /\bclassList\.(?:add|remove|toggle)\(\s*["']([^"']+)["']/g,
    /(?:^|[\s"'`{])\.([a-z][\w-]*)/gim,
  ];
  for (const re of patterns) {
    for (const m of text.matchAll(re)) {
      const chunk = m[1] ?? "";
      for (const part of chunk.split(/\s+/)) {
        const name = part.replace(/^\./, "").trim();
        if (name && /^[\w-]+$/.test(name)) found.add(name);
      }
    }
  }
  return found;
}

function classesFromCss(text: string): Set<string> {
  const stripped = text.replace(/url\([^)]+\)/g, " ");
  const found = new Set<string>();
  const re = /\.([a-zA-Z_][\w-]*)/g;
  for (const m of stripped.matchAll(re)) {
    const name = m[1];
    if (name && !name.startsWith("-")) found.add(name);
  }
  return found;
}

const cssClasses = new Set<string>();
for (const cssPath of CSS_PATHS) {
  const css = readFileSync(cssPath, "utf8");
  for (const name of classesFromCss(css)) cssClasses.add(name);
}

const used = new Set<string>(ALWAYS_USED);
for (const file of sources) {
  const text = readFileSync(join(ROOT, file), "utf8").replace(/\\(["'])/g, "$1");
  for (const c of classesFromSource(text)) used.add(c);
}

const unused = [...cssClasses].filter((c) => !used.has(c)).sort();
const unreferenced = [...used].filter((c) => !cssClasses.has(c) && !c.includes("/")).sort();

console.log(`CSS files: ${MINIFIED_STYLESHEETS.join(", ")}`);
console.log(`CSS classes (approx): ${cssClasses.size}`);
console.log(`Referenced in source (approx): ${used.size} across ${sources.length} files`);
console.log("\nPossibly unused CSS classes (manual review):");
for (const c of unused) console.log(`  .${c}`);
console.log(`\nTotal possibly unused: ${unused.length}`);
if (unreferenced.length) {
  console.log("\nClasses in source without a matching .rule in public CSS:");
  for (const c of unreferenced.slice(0, 40)) console.log(`  ${c}`);
  if (unreferenced.length > 40) console.log(`  … and ${unreferenced.length - 40} more`);
}
