# The "Explain more" layer / طبقة «اشرحلي أكتر»

Every question in the app carries a second explanation, opened by the button
**Explain more** / **اشرحلي أكتر** under the feedback panel. It exists in the
exam (both feedback modes), in review after a finished exam, and in the
official-samples tab.

This file is the requirement. Any item added to the bank later must ship with
its four parts in both languages before it is considered finished.

## 1. What the layer is for

The feedback panel already says why the right answer is right, why your answer
is wrong, and why the other two options fail. That is enough to settle one
question. The layer exists for the case where the idea itself did not land:
the learner has read the four parts, still does not see the principle, and
wants a second explanation in different words, with an example from a real
workplace, before moving on.

So it is not a longer version of the same text. It is a different angle:

| Part | Question it answers | Rule |
| --- | --- | --- |
| `idea` | What is the principle underneath this question? | State the rule in general terms, not "in this question". No option letters. |
| `example` | What does that look like at work? | One concrete scene: a person, a decision, a number or a deadline. Never a second copy of the stem. |
| `options` | Why do the close options fail? | Name the distractors by letter and say what each one is actually for. Two or three sentences. |
| `hook` | How do I remember it next time? | One short line, under 140 characters. A test the learner can apply to a new question. |

All four are required. The layer is written to be self-contained: it must make
sense to someone who closed the exam and only has this panel open.

## 2. Hard rules

1. **Both languages, written separately.** The Arabic is plain Modern Standard
   Arabic (فصحى مبسّطة), not a translation of the English sentence by sentence.
   No English words inside the Arabic text except proper names and acronyms
   already in the question (LMS, ROE, Kirkpatrick).
2. **No book titles, no page numbers, no chapter numbers.** Same rule as the
   rest of the exam flow: the statement code (for example `2.8.1`) plus the
   statement text is the only reference. The validator rejects book and page
   references.
3. **No option letter in `idea` or `hook`.** The letters are for `options`
   only, because the app shuffles option order per exam. A letter in the idea
   breaks when the shuffle moves the answer.
4. **No placeholder text.** "The correct answer is B because it is right" fails
   the same check the bank validator applies to `why[]`.
5. **Self-contained.** No "as we said above", no reference to another question.

## 3. Where the content lives

| File | Covers |
| --- | --- |
| `assets/js/deep-1.js` … `deep-3.js` | the 24 sample pairs (48 bilingual items) |
| `assets/js/deep-4.js` | the 15 official handbook samples, `off-1` … `off-15` |
| `assets/js/deep.js` | the runtime: lookup, button, panel, toggle handler |

Key format: the item's `pair` id for the sample set (`s-2.2-01`), and `off-<n>`
for the official set. One entry serves both languages of a pair.

```js
window.DEEP["s-2.2-01"] = {
  en: { idea: "...", example: "...", options: "...", hook: "..." },
  ar: { idea: "...", example: "...", options: "...", hook: "..." }
};
```

The button only renders when an entry exists (`App.deepFor` returns null
otherwise), so a missing entry is invisible rather than broken. That is exactly
why the validator exists: silence is not a pass.

## 4. Checks before shipping

```bash
node tools/validate-deep.mjs        # coverage + structure + no book references
node tools/validate-bank.mjs bank.json
node tools/e2e-check.cjs            # renders the button and opens the panel, both languages
```

`validate-deep.mjs` fails when an item has no entry, when a part is missing or
under 60 characters, when a hook is over 140, when a book or page reference
appears, or when the Arabic text has no Arabic in it.

`e2e-check.cjs` checks the layer on screen: the button appears under the
feedback, opening it produces three sections plus the hook, the text is longer
than a stub, the Arabic version differs from the English, review shows it on
every question, and the official tab shows it on all 15.

## 5. Status

39 pairs covered, both languages: 24 sample pairs (48 items) and 15 official
samples. `node tools/validate-deep.mjs` reports 39/39 complete.

The official-set explanations were written by me from the published answer key
and the concept line of each item. They are correct as a study aid, but they
are my words, not ATD's. When the book arrives they get re-checked against the
chapter that owns each statement code, and any that disagree with the book's
own rationale are rewritten.

## 6. Adding an item later

1. Write the item with the four-part `why[]`, `concept` and `keys` (see
   `docs/EXPLANATIONS.md`).
2. Write its four parts in both languages into the right `deep-*.js` file.
3. Run the three commands above. All three must pass before the item ships.
