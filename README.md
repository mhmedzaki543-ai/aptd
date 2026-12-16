# APTD Prep — bilingual exam practice site

A small, self-contained study site for the APTD (Associate Professional in Talent
Development) exam. Arabic and English, right-to-left ready, with a real countdown,
explanations for every option, and study recommendations built from the questions a
person actually got wrong.

No build step, no framework, no dependencies. Open `index.html` and it runs.

---

## What is in it

**Exam builder.** Pick the language (Arabic, English, or mixed), the domains, the
topics, the number of questions and the time limit. The question mix follows the real
APTD blueprint: 20% personal, 50% professional, 30% organizational, taken from the
public APTD Detailed Content Outline.

**Two feedback modes.**
- *After each question* — the answer locks, and you see why the right answer is right,
  why the one you chose is wrong, and the reference.
- *At the end* — answer everything, then review every question with the same
  explanations. Closest to the real exam.

**Countdown timer** that survives a page refresh, turns amber at five minutes and red
at one, and submits the exam automatically at zero.

**Results.** Score, time used, per-domain breakdown, and an estimate on ATD's 200–800
scale, labelled as an estimate (ATD's cut score is 500).

**Recommendations.** Every wrong answer is grouped by topic. The page ranks what to
study first, says how many you missed out of how many you saw, and points at the
outline reference and the book page when the bank carries one.

**Accounts.** Seven seats. Each person sees only their own exams, results, notes and
progress. Two storage modes, see `DEPLOY.md`:
- `local` — accounts live in the browser on that device. Zero setup.
- `firebase` — real accounts shared across devices on Firebase's free tier.

**Source library.** The book arrives in parts. Every upload is kept and added to what
is already there; nothing is overwritten. The page shows which sources have arrived,
what is still missing, and a clear "all sources received" state when the set is
complete.

**Profile.** A readiness percentage across the 22 topics, weighted by how much you have
practised each one, a per-topic coverage list, an optional exam date with a countdown,
and free-text notes.

**AI panel.** A button on every page. It explains the question in front of you from that
item's own explanations and key words, answers "what should I study" from your results,
and can copy a ready-made prompt for Gemini or ChatGPT. There is no model endpoint and no
API key in this build.

**Question bank.** 48 built-in sample questions I wrote in the APTD item style (24 in
English, the same 24 in Arabic), plus an import screen that validates a bank file
before saving it. Imported questions sit behind the account, not on a public page.

---

## Files

```
index.html                  the whole shell
config.js                   storage mode, seats, language, Firebase keys, AI endpoint
assets/css/app.css          all styling (logical properties, so RTL works)
assets/js/i18n.js           every string, English and Arabic
assets/js/bank-sample-1.js  12 sample items, both languages
assets/js/bank-sample-2.js  12 sample items, both languages
assets/js/store.js          accounts, results, notes, source files, bank, Firebase
assets/js/engine.js         exam building, scoring, recommendations (no DOM)
assets/js/app.js            state, router, shell, auth, home, builder
assets/js/app3.js           source library, profile and notes, AI panel
assets/js/app2.js           exam runner, results, review, recommendations, bank, settings
tools/e2e-check.cjs         52-check end-to-end test, driven over the browser protocol
tools/validate-bank.mjs     standalone bank validator (node)
tools/validate-deep.mjs     coverage check for the "Explain more" layer (node)
docs/ITEM-PATTERNS.md       how generated questions will match the real exam's style
docs/EXPLANATIONS.md        the five-part shape every explanation must carry
docs/EXPLAIN-MORE.md        the second explanation under every question, and its rules
docs/BILINGUAL.md           the in-exam language switch and the rule every item must follow
docs/SOURCES.md             why a real exam only serves questions from an uploaded source
firestore.rules             rules for the Firebase mode
DEPLOY.md                   hosting, accounts and the exact setup steps
```

## Run it locally

```bash
cd aptd-prep
python3 -m http.server 8080
# then open http://localhost:8080
```

Opening `index.html` straight from disk also works, but a local server is better
because browsers restrict storage on `file://`.

Demo without an account: `?demo=home`, `?demo=builder`, `?demo=exam`,
`?demo=exam&state=checked`, `?demo=results`, `?demo=review`, `?demo=recommend`,
`?demo=library`, `?demo=profile`. Add `&lang=en` or `&lang=ar`.

## Test it

```bash
python3 -m http.server 8765 &
node tools/e2e-check.cjs        # 43 checks: sign-up, exam, timer, both feedback
                                # modes, review, recommendations, uploads, notes, chat
node tools/validate-bank.mjs my-bank.json
```

## Bank format

```json
{
  "questions": [
    {
      "id": "book-2.2-001-en",
      "lang": "en",
      "domain": "professional",
      "cap": "2.2",
      "stem": "Question text…",
      "options": ["A…", "B…", "C…", "D…"],
      "answer": 2,
      "why": ["why A is wrong", "why B is wrong", "why C is right", "why D is wrong"],
      "ref": "2.2.C Designing instructional content",
      "page": 84
    }
  ]
}
```

`why` is aligned to `options`, so the one at `answer` explains why the right answer is
right and the rest explain why each distractor is wrong. `page` is optional; when it is
present the recommendations page cites it.

## Not affiliated with ATD

Practice questions written in the style of the APTD exam. The blueprint used here is
ATD's public Detailed Content Outline; the questions are not ATD's and are not taken
from any ATD product.
