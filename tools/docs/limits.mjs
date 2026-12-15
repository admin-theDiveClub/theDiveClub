// The word limits that keep the docs readable (docs/how-we-work.md §7; UV, 15 Dec).
//   node tools/docs/limits.mjs   lists each limited page and its words; exits 1 if one is over
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PAGES = { "CLAUDE.md": 2200, "docs/how-we-work.md": 1100, "docs/how-we-design.md": 1500 };
const SUMMARY = 500; // "## What's true now", at the top of a system file

const words = s => s.split(/\s+/).filter(Boolean).length;
const read = p => fs.readFileSync(path.join(root, p), "utf8");
const over = [];
const look = (name, count, limit) => { if (count > limit) over.push(`${name}: ${count} words, limit ${limit}`); };

for (const [page, limit] of Object.entries(PAGES)) look(page, words(read(page)), limit);
for (const f of fs.readdirSync(path.join(root, "docs/systems")).filter(f => f.endsWith(".md"))) {
	const part = read(`docs/systems/${f}`).split(/^## /m).find(s => s.startsWith("What's true now"));
	if (part) look(`docs/systems/${f}, "What's true now"`, words(part), SUMMARY);
}

if (over.length) {
	console.error("[Docs] over the limit. Change a line or take one out (docs/how-we-work.md §7):");
	over.forEach(o => console.error("  " + o));
	process.exit(1);
}
console.log("[Docs] within the limits");
