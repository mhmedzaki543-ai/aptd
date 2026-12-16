#!/usr/bin/env node
/* Validate an APTD Prep question bank before importing it.
   usage: node tools/validate-bank.mjs bank.json */
import fs from "node:fs";

const file = process.argv[2];
if (!file) { console.error("usage: node tools/validate-bank.mjs bank.json"); process.exit(2); }

let data;
try { data = JSON.parse(fs.readFileSync(file, "utf8")); }
catch (e) { console.error("not valid JSON:", e.message); process.exit(1); }

const list = Array.isArray(data) ? data : (data && Array.isArray(data.questions) ? data.questions : null);
if (!list) { console.error('expected a list, or an object with a "questions" list'); process.exit(1); }

const CAPS = new Set(["1.1","1.2","1.3","1.4","1.5","1.6","2.1","2.2","2.3","2.4","2.5","2.6","2.7","2.8","3.1","3.2","3.3","3.4","3.5","3.6","3.7","3.8"]);
const errors = [], warns = [];
const seen = new Map(), answers = [0,0,0,0], byLang = {}, byCap = {};

list.forEach((q, i) => {
  const at = `item ${i + 1}${q && q.id ? " (" + q.id + ")" : ""}`;
  if (!q || typeof q !== "object") { errors.push(at + ": not an object"); return; }
  if (!q.stem || typeof q.stem !== "string") errors.push(at + ": missing stem");
  if (!Array.isArray(q.options) || q.options.length !== 4) errors.push(at + ": needs exactly 4 options");
  else if (q.options.some(o => typeof o !== "string" || !o.trim())) errors.push(at + ": an option is empty");
  if (typeof q.answer !== "number" || q.answer < 0 || q.answer > 3) errors.push(at + ": answer must be 0-3");
  if (!Array.isArray(q.why) || q.why.length !== 4) errors.push(at + ": needs 4 rationales in why[]");
  else {
    if (q.why.some(w => typeof w !== "string" || w.trim().length < 15))
      errors.push(at + ": every option needs a real reason in why[] (15+ characters)");
    const GENERIC = [/^\s*the correct answer is/i, /^\s*this is the answer/i, /^\s*because it is right/i, /^\s*correct\s*$/i];
    if (q.why.some(w => GENERIC.some(re => re.test(String(w || "")))))
      errors.push(at + ": placeholder rationale (\"the correct answer is ...\") is not an explanation");
  }
  if (!q.concept || String(q.concept).trim().length < 30)
    errors.push(at + ": needs a concept[] one-or-two sentence idea behind the item");
  if (!Array.isArray(q.keys) || q.keys.length < 3 || q.keys.length > 5)
    errors.push(at + ": needs 3 to 5 key words in keys[]");
  if (q.lang !== "en" && q.lang !== "ar") errors.push(at + ': lang must be "en" or "ar"');
  if (!CAPS.has(q.cap)) errors.push(at + ": cap must be a DCO code like 2.2");
  if (q.stmt && !/^\d\.\d\.\d+$/.test(q.stmt)) errors.push(at + ": stmt must look like 2.8.1");
  if (q.stmt && q.stmt.split(".").slice(0, 2).join(".") !== q.cap) warns.push(at + ": stmt " + q.stmt + " is not under area " + q.cap);
  if (!q.ref) warns.push(at + ": no ref, recommendations fall back to the topic name");

  if (q.lang) byLang[q.lang] = (byLang[q.lang] || 0) + 1;
  if (q.cap) byCap[q.cap] = (byCap[q.cap] || 0) + 1;
  if (typeof q.answer === "number" && q.answer >= 0 && q.answer < 4) answers[q.answer]++;

  if (q.stem) {
    const key = q.stem.toLowerCase().replace(/[^a-z\u0600-\u06FF ]/g, "").replace(/\s+/g, " ").trim();
    if (seen.has(key)) errors.push(at + ": duplicate stem, same as item " + (seen.get(key) + 1));
    else seen.set(key, i);
  }
});

/* --- bilingual pairs: every item must exist in both languages, with the same
   option ids, or the in-exam language switch cannot carry a choice across --- */
const pairs = {};
list.forEach((q, i) => {
  const key = q && (q.pair || q.id);
  if (!key || !q || !q.lang) return;
  const row = pairs[key] || (pairs[key] = {});
  if (row[q.lang]) errors.push(`pair ${key}: two ${q.lang} items share this pair id (item ${i + 1})`);
  row[q.lang] = q;
});
const langsInFile = new Set(list.map(q => q && q.lang).filter(Boolean));
if (langsInFile.size > 1) {
  Object.keys(pairs).forEach(key => {
    const row = pairs[key];
    const missing = ["en", "ar"].filter(l => !row[l]);
    if (missing.length) errors.push(`pair ${key}: no ${missing.join(" and no ")} version, so the language switch cannot pair it`);
    if (row.en && row.ar && row.en.oids && row.ar.oids && row.en.oids.join("|") !== row.ar.oids.join("|"))
      errors.push(`pair ${key}: en and ar must use the same option ids (oids), in the same order`);
  });
}
list.forEach((q, i) => {
  if (!q || !q.oids) return;
  if (!Array.isArray(q.oids) || q.oids.length !== 4 || new Set(q.oids).size !== 4)
    errors.push(`item ${i + 1}${q.id ? " (" + q.id + ")" : ""}: oids must be 4 unique option ids`);
});

const total = list.length || 1;
const share = answers.map(n => Math.round(n / total * 100));
answers.forEach((n, i) => {
  if (share[i] > 35) warns.push(`answer position ${"ABCD"[i]} is ${share[i]}% of the bank (aim for 20-30%; the app shuffles options per exam, so this is about the file, not the learner)`);
});
if (Object.keys(byLang).length < 2) warns.push("single-language bank; the language switch will show fewer questions");

console.log(`items: ${list.length}`);
console.log(`by language: ${JSON.stringify(byLang)}`);
console.log(`answer positions: A ${share[0]}%  B ${share[1]}%  C ${share[2]}%  D ${share[3]}%`);
const uncovered = [...CAPS].filter(c => !byCap[c]);
if (uncovered.length) console.log(`topics with no items: ${uncovered.join(", ")}`);
warns.forEach(w => console.log("warn: " + w));
errors.forEach(e => console.log("ERROR: " + e));
console.log(errors.length ? `\n${errors.length} error(s)` : "\nbank is valid");
process.exit(errors.length ? 1 : 0);
