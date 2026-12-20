#!/usr/bin/env node
/* Build assets/data/sections-ar.json: the Arabic rendering of every outline
   section, translated once, with the same glossary and the pure-Arabic rule the
   explanation uses.

   It reads the book's text the way the app does (one file), cuts it into the 44
   sections with the same cutter the app uses, and asks for one translation per
   section. Nothing else changes in the app: the tab reads the file.

   Usage, with the key in the environment (never in a file, never in a commit):
     GEMINI_KEY=... node tools/build-sections.mjs --book book.txt
     GEMINI_KEY=... node tools/build-sections.mjs --book book.txt --only 2.1.3,2.2.1
   The file is merged, never replaced: sections already translated are kept
   unless --force is given, so a re-run only pays for what is missing.

   Cost: one request per section, about 1,000 to 1,400 output tokens each for a
   typical section, so a full run of 44 is 44 requests and roughly 45,000 to
   60,000 output tokens, plus the input of each section.
*/
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT = path.join(ROOT, "assets", "data", "sections-ar.json");
const BASE = "https://generativelanguage.googleapis.com/v1beta/models/";
const MODEL = process.env.MODEL || "gemini-3.5-flash";

const args = process.argv.slice(2);
const DRY = args.includes("--dry");
const KEY = process.env.GEMINI_KEY || "";
if (!KEY && !DRY) {
  console.error("GEMINI_KEY is not set. It is read from the environment only and never written anywhere.");
  process.exit(2);
}
function arg(name, dflt) {
  const i = args.indexOf("--" + name);
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt;
}
const BOOK_FILE = arg("book", "");
const ONLY = (arg("only", "") || "").split(",").map((s) => s.trim()).filter(Boolean);
const FORCE = args.includes("--force");
if (!BOOK_FILE) {
  console.error("--book is required: the text of the book, as one file.");
  process.exit(2);
}

/* the same glossary the app carries, so a term reads the same everywhere */
const GLOSSARY = [
  ["needs assessment", "تقييم الاحتياج"], ["performance gap", "فجوة الأداء"],
  ["transfer of learning", "انتقال أثر التعلّم"], ["evaluation", "التقييم"],
  ["assessment", "التقويم"], ["competency model", "نموذج الكفايات"],
  ["instructional design", "التصميم التعليمي"], ["learning objective", "هدف التعلّم"],
  ["learning outcome", "ناتج التعلّم"], ["stakeholder", "أصحاب المصلحة"],
  ["subject matter expert", "خبير المادة"], ["blended learning", "التعلّم المدمج"],
  ["asynchronous", "غير المتزامن"], ["synchronous", "المتزامن"],
  ["facilitation", "التيسير"], ["reinforcement", "التعزيز"],
  ["feedback", "التغذية الراجعة"], ["engagement", "التفاعل"],
  ["onboarding", "التأهيل"], ["succession planning", "تخطيط التعاقب"],
  ["high-potential", "عالية الإمكانات"], ["talent management", "إدارة المواهب"],
  ["organizational culture", "الثقافة التنظيمية"], ["change management", "إدارة التغيير"],
  ["return on investment", "العائد على الاستثمار"], ["Kirkpatrick", "كيركباتريك"],
  ["ADDIE", "ADDIE"], ["gap analysis", "تحليل الفجوة"],
  ["job aid", "المعينات الوظيفية"], ["cognitive load", "الحمل المعرفي"]
];

function loadTaxonomy() {
  const src = fs.readFileSync(path.join(ROOT, "assets", "js", "taxonomy.js"), "utf8");
  const m = src.match(/var rows = \[([\s\S]*?)\n  \];/);
  if (!m) throw new Error("could not read the outline from taxonomy.js");
  const rows = [];
  const re = /\{ code: "([^"]+)",[^}]*?en: "((?:[^"\\]|\\.)*)"/g;
  let x;
  while ((x = re.exec(m[1])) !== null) rows.push({ code: x[1], en: x[2] });
  return rows;
}

/* the same cut the app makes: a heading is a code at a boundary, followed by
   its own title, and the section runs to the next heading */
function slices(text, rows) {
  const known = new Set(rows.map((r) => r.code));
  const body = text.replace(/\r/g, "");
  const re = /(^|[\n\f]|[ ]{2,})[ \t]*(\d{1,2}(?:\.\d{1,2}){2})(?![\d.])([ \t]+)(?=([^\n]{0,220}))/g;
  const found = [];
  const seen = new Set();
  let m;
  while ((m = re.exec(body)) !== null) {
    const code = m[2];
    if (!known.has(code) || seen.has(code)) continue;
    const after = String(m[4] || "").replace(/\s+/g, " ").trim();
    if (/^[\u2014\u2013-]/.test(after) || after.length < 8) continue;
    seen.add(code);
    found.push({ code, at: m.index + m[0].indexOf(code, m[1].length) });
  }
  found.sort((a, b) => a.at - b.at);
  const out = {};
  found.forEach((f, i) => {
    const end = i + 1 < found.length ? found[i + 1].at : body.length;
    out[f.code] = body.slice(f.at, end).trim();
  });
  return out;
}

function prompt(code, stmt, text) {
  return "Translate one section of the APTD candidate handbook (Talent Development Body of Knowledge)" +
    " into Arabic, for an Arab learning and development practitioner reading to pass the APTD exam.\n\n" +
    "THE ITEM THIS SECTION BELONGS TO, from the exam outline:\n" + code + " — " + stmt + "\n\n" +
    "THE SECTION, exactly as it appears in the book:\n\"\"\"\n" + text + "\n\"\"\"\n\n" +
    "Translate it professionally, not word for word: natural Arabic sentence structure, the meaning" +
    " of each sentence kept whole, no English word order carried over, the register of a serious" +
    " professional handbook. It is a faithful translation: nothing added, nothing dropped, nothing" +
    " summarised, every sentence of the section present.\n\n" +
    "GLOSSARY: render these terms exactly like this, in every section, so the same term reads the" +
    " same way across the whole book:\n" + GLOSSARY.map((g) => "  " + g[0] + " = " + g[1]).join("\n") + "\n" +
    "Any other technical term: use the term an Arab L&D practitioner would recognise.\n\n" +
    "PURE ARABIC: do not put English in the text, with one exception: a term that has no settled" +
    " Arabic equivalent he would recognise on an English exam may carry the English in parentheses" +
    " the first time it appears. Nothing else in English: no English sentence, no English heading,\n" +
    "no English note.\n\n" +
    "Return JSON: { \"text\": \"<the whole section in Arabic>\" }.";
}

const SCHEMA = {
  type: "OBJECT",
  properties: { text: { type: "STRING" } },
  required: ["text"]
};

async function translate(code, stmt, text) {
  const res = await fetch(BASE + MODEL + ":generateContent", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": KEY },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt(code, stmt, text) }] }],
      generationConfig: { temperature: 0.3, responseMimeType: "application/json", responseSchema: SCHEMA }
    })
  });
  const raw = await res.text();
  if (!res.ok) throw new Error("HTTP " + res.status + " " + raw.slice(0, 200));
  const j = JSON.parse(raw);
  const t = ((j.candidates || [])[0] || {}).content || {};
  const body = (t.parts || []).map((p) => p.text || "").join("");
  const parsed = JSON.parse(body);
  if (!parsed || !parsed.text || parsed.text.length < 40) throw new Error("empty translation");
  return { text: parsed.text, usage: j.usageMetadata || null };
}

const rows = loadTaxonomy();
const book = fs.readFileSync(BOOK_FILE, "utf8");
const cut = slices(book, rows);
let out = { _note: "", book: path.basename(BOOK_FILE), builtAt: 0, sections: {} };
if (fs.existsSync(OUT)) {
  try {
    const prev = JSON.parse(fs.readFileSync(OUT, "utf8"));
    out.sections = (prev && prev.sections) || {};
  } catch (e) { out.sections = {}; }
}

if (DRY) {
  const missing = rows.filter((r) => !cut[r.code]).map((r) => r.code);
  const chars = Object.keys(cut).reduce((n, c) => n + cut[c].length, 0);
  console.log("dry run: " + Object.keys(cut).length + " of " + rows.length + " sections found, " +
    chars + " characters of book text" +
    (missing.length ? " · not in this book: " + missing.join(", ") : ""));
  process.exit(0);
}

const todo = rows.filter((r) => cut[r.code] && (ONLY.length ? ONLY.includes(r.code) : true) &&
  (FORCE || !out.sections[r.code]));
console.log("sections found in the book: " + Object.keys(cut).length + " of " + rows.length +
  " · to translate now: " + todo.length);

let tokens = 0;
for (const r of todo) {
  try {
    const got = await translate(r.code, r.en, cut[r.code]);
    out.sections[r.code] = got.text;
    if (got.usage) tokens += got.usage.totalTokenCount || 0;
    console.log("  " + r.code + "  " + got.text.length + " chars  (" + (got.usage ? got.usage.totalTokenCount : "?") + " tokens)");
    fs.writeFileSync(OUT, JSON.stringify(out, null, 1) + "\n");
  } catch (e) {
    console.error("  " + r.code + "  FAILED: " + e.message);
  }
}

out.builtAt = Date.now();
out._note = "Arabic rendering of each outline section, keyed by the outline code. Built by tools/build-sections.mjs from the book, with the glossary and the pure-Arabic rule the explanation uses. The tab reads it so the section is on screen with no request.";
fs.writeFileSync(OUT, JSON.stringify(out, null, 1) + "\n");
const size = fs.statSync(OUT).size;
console.log("\nsections in the file: " + Object.keys(out.sections).length +
  " · file " + (size / 1024).toFixed(1) + " KB · tokens this run: " + tokens);
