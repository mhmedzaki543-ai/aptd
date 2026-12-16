# Where a question comes from

The rule: **a real exam may only contain questions that came from a section the
person uploaded.** Nothing else is ever mixed in.

## The two kinds of question in the app

| | Sample items (48) | His items |
| --- | --- | --- |
| Where they live | `assets/js/bank-sample-1.js`, `bank-sample-2.js` | imported, stored with the account |
| Marked as | `src: "sample"` | `src: "imported"` + `sourceId` + `sourceName` |
| In a real exam | never | the only thing a real exam can use |
| Counted in results | never | yes |
| Reachable | only through the explicit preview (`builder:preview`), which runs in demo mode with the banner on every screen | the normal flow |

The gate is in `Engine.buildExam`: the pool is filtered to items that are not
`sample` and that carry a `sourceId`, unless the caller passes
`allowSample: true`. Only the preview and the demo seed pass that flag.

## What the person sees

- **New exam** shows "N questions from what you uploaded" and, for every area he
  ticks, only counts his own questions. Areas with nothing show a warning card
  naming those areas, an **Upload a section** button, and a **Preview with sample
  questions** button that is clearly labelled as a preview.
- If he presses start with nothing behind his selection, the exam does not
  start. He gets that card, not a filled exam from somewhere else.
- **Every question in a real exam carries its source** in the header: "From:
  APTD chapter 2.pdf". The same badge appears in review, and the source is
  stored on the result, so an old exam can still say where each question came
  from.
- The **preview** is the only place sample questions appear. It runs in demo
  mode: a banner sits at the top of every screen, and its results are saved in a
  separate demo store, so they never mix with his real history.

## Importing items

The bank importer asks which uploaded file the questions came from and refuses
to import without an answer. Every imported item is stamped with that file's id
and name. Provenance is chosen, never guessed.

## Uploading the same section twice

The library keeps an earlier upload and refuses a file whose title matches one
already there, naming the file and the date it was uploaded ("… is already
uploaded, on 16 Dec 2026. The copy you already have is kept and this one was not
added."). Titles are compared after dropping the extension, copy markers
(`-1`, `(2)`, ` copy`) and punctuation. A near-duplicate (same title once a
trailing "part N" and the digits are dropped) is added but flagged with the
existing file's date, so he can remove it if it is the same section.

## Checks

`tools/e2e-check.cjs` fails if any of this regresses: sample items cannot enter
a real exam, they still work in an explicit preview, a start with no sources
stops at the notice, every exam question carries a source, the source is on
screen, an imported question keeps its source, and the same title is not
uploaded twice.
