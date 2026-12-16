#!/usr/bin/env node
/* Check the "Explain more" layer before shipping.
   usage: node tools/validate-deep.mjs
   Loads the four deep-*.js files plus both question sets and verifies that
   every item has a complete, self-contained explanation in both languages. */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const js = (f) => path.join(root, "assets/js", f);

const ctx = { window: {} };
ctx.window.window = ctx.window;
vm.createContext(ctx);
for (const f of ["bank-sample-1.js", "bank-sample-2.js", "official.js", "deep-1.js", "deep-2.js", "deep-3.js", "deep-4.js"]) {
  const p = js(f);
  if (!fs.existsSync(p)) { console.error("missing file:", p); process.exit(1); }
  vm.runInContext(fs.readFileSync(p, "utf8"), ctx, { filename: f });
}
const W = ctx.window;
const DEEP = W.DEEP || {};
const sample = W.SAMPLE_BANK || [];
const official = W.OFFICIAL_BANK || [];

const errors = [], warns = [];
const need = (label, s, min) => {
  if (!s || typeof s !== "string" || s.trim().length < min) { errors.push(label + " is missing or too short (min " + min + " chars)"); return false; }
  return true;
};
const BOOK = /(aptd handbook|appendix c|page\s*\d+|p\.\s*\d+|chapter\s*\d+)/i;

const pairs = [...new Set(sample.map((q) => q.pair || q.id))];
const ids = pairs.concat(official.map((q) => "off-" + q.n));

ids.forEach((id) => {
  const rec = DEEP[id];
  if (!rec) { errors.push(id + ": no explain-more entry"); return; }
  ["en", "ar"].forEach((lang) => {
    const d = rec[lang];
    if (!d) { errors.push(id + " [" + lang + "]: missing language"); return; }
    need(id + " [" + lang + "] idea", d.idea, 60);
    need(id + " [" + lang + "] example", d.example, 60);
    need(id + " [" + lang + "] options", d.options, 60);
    need(id + " [" + lang + "] hook", d.hook, 15);
    const all = [d.idea, d.example, d.options, d.hook].join(" ");
    if (BOOK.test(all)) errors.push(id + " [" + lang + "]: mentions a book title, chapter or page number");
    if (d.hook && d.hook.length > 140) warns.push(id + " [" + lang + "]: hook is long for a memory line (" + d.hook.length + " chars)");
    if (lang === "ar" && !/[\u0600-\u06FF]/.test(all)) errors.push(id + " [ar]: no Arabic text");
    if (lang === "en" && /[\u0600-\u06FF]/.test(all)) warns.push(id + " [en]: contains Arabic characters");
  });
});

const extra = Object.keys(DEEP).filter((k) => ids.indexOf(k) < 0);
if (extra.length) warns.push("entries with no matching item: " + extra.join(", "));

const n = ids.length;
const complete = ids.filter((id) => DEEP[id] && DEEP[id].en && DEEP[id].ar).length;
console.log("items checked: " + n + " (" + pairs.length + " sample pairs, " + official.length + " official)");
console.log("complete in en + ar: " + complete + "/" + n);
if (warns.length) { console.log("\nwarnings:"); warns.forEach((w) => console.log("  - " + w)); }
if (errors.length) { console.log("\nerrors:"); errors.forEach((e) => console.log("  x " + e)); process.exit(1); }
console.log("\nOK: every item has a full four-part explanation in both languages.");
