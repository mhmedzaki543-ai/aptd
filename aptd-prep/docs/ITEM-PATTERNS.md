# Matching the real exam's question style

Generated questions must not read like generic quiz items. They are built to the
measured pattern of the real material Zaki is sending: the APTD handbook's sample
questions and the practice test he is buying.

This is a protocol, not a guess. Nothing here assumes what the practice test looks like;
every number is measured from the file once it arrives.

## 1. What gets measured from the source material

For every real item:

| Field | Why it matters |
|---|---|
| `stemForm` | scenario ("A manager notices…") vs direct ("Which tool…") vs definition. |
| `stemLength` | word count and its distribution, not just the average. |
| `optionLength` | correct option vs distractors. "Longest is correct" is a tell to avoid. |
| `distractorType` | each wrong option: plausible-but-wrong concept, right concept at the wrong stage, common misconception, opposite of the correct answer, real-but-irrelevant factor. Record the mix. |
| `cognitiveLevel` | recall / comprehension / application / analysis, from the verb and what the options ask. The APTD outline is explicit that items test application. |
| `leadIn` | "most likely", "best", "first", "primary" — and how often each appears. |
| `answerPosition` | distribution of the correct letter across A–D. |
| `contextDomain` | workplace setting used in the scenario (manufacturing, retail, healthcare, public sector). |
| `numericContent` | whether items use figures, formulas or calculated answers. |
| `readingLevel` | sentence length and vocabulary, so generated items do not drift academic. |
| `topicMapping` | which DCO code the item belongs to, which also fixes the reference shown in the explanation. |

The output is a **style profile**: a small JSON file of distributions, kept as
`docs/style-profile.json` once the practice test is in hand.

## 2. Generation rules

1. **Same shape.** If most real stems are two-sentence workplace scenarios, so is the
   generated one: same lead-in vocabulary, same option count, same approximate length.
2. **Same difficulty band.** Written to the cognitive level the profile shows for that
   topic, not the easiest question on it.
3. **Distractor mix by construction**, one of each type from the measured mix, never
   three throwaway options and one obviously correct one.
4. **Length parity.** The correct option is not systematically the longest.
5. **Answer position balanced** across the bank, checked after generation.
6. **Grounded in the book.** Every item carries the DCO code, the section and the book
   page, so recommendations can cite it and Zaki can check it.
7. **Not a paraphrase.** The practice test is a style reference and a topic source, not
   questions to reword. Near-duplicate stems and option sets are rejected before import.
8. **Bilingual parity.** Arabic items are written as Arabic items, not translated
   sentence by sentence, with the same key and the same rationales.

## 3. Quality gates before import

- `node tools/validate-bank.mjs bank.json` passes.
- Answer-position share is 20–30% per letter.
- No two items share a stem within an edit-distance threshold.
- Every item has four rationales, and the correct one explains *why it is right*, not
  just "this is the answer".
- Every DCO code the exam weights has coverage.
- Ten items read by a human before the bank goes live.

## 4. Optional fields the schema accepts

```json
{
  "pattern": { "stemForm": "scenario", "cognitiveLevel": "application",
               "distractorMix": ["wrong-stage", "misconception", "irrelevant-factor"],
               "leadIn": "most likely" },
  "origin": { "source": "book", "section": "2.2.C", "page": 84 },
  "styleRef": "practice-test-form-A#item-17"
}
```

None are required for the app to work; they keep the bank auditable so a later
regeneration can hold the same profile.

---

## 5. Calibration on the 15 official items (measured, not estimated)

Source: APTD Certification Handbook, January 2026, Appendix C (15 items, with the
published answer key and DCO topic). Measured with a script over the text.

| Measure | Result |
|---|---|
| Stems | 9 to 51 words, median **20** |
| Options | 1 to 16 words, median **4** |
| Lead-in "best" | 6 of 15 (40%) |
| Lead-in "most likely" | 2 of 15 (13%) |
| Lead-in "should" | 3 of 15 (20%) |
| Opens as a workplace scenario | 6 of 15 (40%) |
| Correct option is the longest option | 9 of 15 (60%) |
| Answer positions | A 27% - B 27% - C 13% - D 33% |
| Domain mix | personal 3 - professional 7 - organizational 5 (20/47/33) |

What this changes in the generation rules:

1. **Stem length.** Aim 15-35 words, with a few short direct items under 12 and the
   occasional long scenario of 45-55. Median around 20.
2. **Options.** Short. Median 4 words, every option under 16 unless the item is a
   "which statement" type.
3. **Lead-in vocabulary.** "Which ... would be best", "most likely" and "should" carry
   most items. Bare "What is X?" definition items are not the default.
4. **Scenario share.** About 40% of items open with a person in a workplace situation.
   The rest are direct questions about method, model or tool choice.
5. **Length is not a signal, but the real items lean long on the correct option (60%).**
   Do not over-correct into "always shortest"; keep the correct option inside the normal
   length range and never systematically the longest.
6. **Answer positions.** Real spread is 27/27/13/33. Target 20-30% per letter, which is
   what `tools/validate-bank.mjs` enforces.
7. **Cognitive level.** Almost every item asks for a judgement between four plausible
   actions, not recall of a definition. Write the stem so three options are defensible
   and one is best for the stated reason.

These 15 items ship in the app as a reference set (`assets/js/official.js`, under
**Library -> Official samples**), with ATD's answer key, DCO topic and book reference for
each. They are never mixed into a generated exam and never counted in a person's results.

---

## 6. The book owns the vocabulary

Zaki's requirement: the questions and the explanations must use the book's own terms,
not generic phrasing, so that what he memorises is what the exam and the book say.

### The term index

Before any item is written, build a term index from the ingested book:

- every defined term, bolded term and glossary entry, with its page
- every acronym and its expansion
- the book's own name for each model, method and tool (e.g. whether it says "training
  needs analysis" or "needs assessment", "Kirkpatrick's four levels" or "the four levels")
- the phrase the book uses for each DCO statement, mapped to that statement's code

The index is stored per statement, so `2.8.1` carries the book's own vocabulary for
evaluating impact, and nothing from another chapter.

### Rules the generator must follow

1. **Terms come from the index.** A generated item may only use a technical term that
   appears in the term index for its own statement. A term that is not in the index is a
   defect, not a paraphrase.
2. **The book's phrasing wins.** Where the book names something a particular way, the
   item uses that name. No synonyms introduced for variety.
3. **Distractors use neighbouring book terms**, so the item tests telling apart the
   book's own concepts rather than recognising an obviously alien word.
4. **Key words are quoted from the index**, not invented. That is what makes them worth
   memorising, and it is why every item shows 3 to 5 of them under the explanation.
5. **Explanations explain in the book's terms**, referencing the statement and the page.
6. **Bilingual parity:** the Arabic item uses the book's Arabic terminology where the
   Arabic edition has it; where it does not, the Arabic term is added to the index so the
   next item uses the same one.

### Gate before import

- Every key word in an item resolves to an entry in the term index for that statement.
- No item introduces a technical term absent from the index.
- A term used in two items for the same concept is spelled identically in both.

This is enforced by inspection at generation time and recorded per item in the optional
`terms` field, so a later regeneration keeps the same vocabulary.
