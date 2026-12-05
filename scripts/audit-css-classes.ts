/**
 * Dev-only: compare class selectors in public CSS to literals under src/.
 * Run: bun scripts/audit-css-classes.ts
 *
 * False positives are expected (Datastar fragments, state classes). Review before deleting rules.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { MINIFIED_STYLESHEETS } from "../src/lib/minified-styles";

const ROOT = join(import.meta.dir, "..");
const CSS_PATHS = MINIFIED_STYLESHEETS.map((name) => join(ROOT, "public", name));
const SRC_DIR = join(ROOT, "src");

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

function walkTs(dir: string): string[] {
  const out: string[] = [];
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkTs(p));
    else if (ent.name.endsWith(".ts")) out.push(p);
  }
  return out;
}

function classesFromSource(text: string): Set<string> {
  const found = new Set<string>();
  const patterns = [
    /class\s*=\s*["']([^"']+)["']/g,
    /className\s*:\s*["']([^"']+)["']/g,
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
for (const file of walkTs(SRC_DIR)) {
  const text = readFileSync(file, "utf8");
  for (const c of classesFromSource(text)) used.add(c);
}

const unused = [...cssClasses].filter((c) => !used.has(c)).sort();
const unreferenced = [...used].filter((c) => !cssClasses.has(c) && !c.includes("/")).sort();

console.log(`CSS files: ${MINIFIED_STYLESHEETS.join(", ")}`);
console.log(`CSS classes (approx): ${cssClasses.size}`);
console.log(`Referenced in src (approx): ${used.size}`);
console.log("\nPossibly unused CSS classes (manual review):");
for (const c of unused) console.log(`  .${c}`);
console.log(`\nTotal possibly unused: ${unused.length}`);
if (unreferenced.length) {
  console.log("\nClasses in src without a matching .rule in public CSS:");
  for (const c of unreferenced.slice(0, 40)) console.log(`  ${c}`);
  if (unreferenced.length > 40) console.log(`  … and ${unreferenced.length - 40} more`);
}
