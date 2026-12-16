# Switching the question language inside the exam / تغيير لغة السؤال

The real exam can be sat in Arabic or English, so the app can change the
language of the questions while an exam is running, without losing anything.

## What the person sees

A small switch in the question header (`ع | EN`, labelled "Question language" /
"لغة السؤال") in the exam and in review. Pressing it re-renders:

- the question and all four options,
- the feedback explanation (why yours is wrong, why the right one is right, why
  the others fail),
- the "Explain more" layer,
- the key words and the statement text,

in the other language, in place. The chosen answer stays chosen, flags stay
flagged, the timer keeps running, the position does not move, and the options do
not reorder, so the letter the person picked is still the letter on screen.

If an item has no counterpart in the language they asked for, the item keeps its
current text and carries a visible marker ("No Arabic version yet" / "لسه مفيش
نسخة عربية"), plus a toast saying how many questions are affected. Nothing is
ever shown blank or silently left in the wrong language.

The builder choice (Arabic / English / mixed) still decides the language an exam
starts in. The switch is an override for that sitting, and it resets when a new
exam starts.

## How it works

Options are shuffled per exam, so an index cannot travel between languages.
Every option carries a stable id (`oids`):

- if the item ships `oids`, those are used;
- otherwise the order of the options in the file is the canonical order and the
  id is `<pair>#0` … `<pair>#3`.

When the language changes, `Engine.setExamLang` keeps the visible order, looks up
each visible option id in the other language's variant, and swaps only the text
(`options`, `why`). The answer index is recomputed from the ids, which normally
lands on the same slot. Flags, checked state, answers and `idx` are untouched
because nothing about the order changed.

Results store `oids` per answer, so review can make the same swap on an exam
that was finished days ago.

## The rule for every future item

**Every generated item ships in both languages, with the same option ids, in the
same order.** No exceptions, or the switch has holes in it.

Concretely, for a pair `s-2.2-01`:

```js
// en
{ id: "s-2.2-01-en", pair: "s-2.2-01", lang: "en", oids: ["s-2.2-01#0","s-2.2-01#1","s-2.2-01#2","s-2.2-01#3"], ... }
// ar — same oids, same order, the same option in each slot
{ id: "s-2.2-01-ar", pair: "s-2.2-01", lang: "ar", oids: ["s-2.2-01#0","s-2.2-01#1","s-2.2-01#2","s-2.2-01#3"], ... }
```

`tools/validate-bank.mjs` enforces it on any file that carries both languages:
a pair with only one language is an error, and two variants whose `oids` differ
is an error. The 48-item sample bank passes.

## What is checked

`tools/e2e-check.cjs` covers it on screen: the switch is present in the exam and
in review; pressing it changes the question text and its direction; the same
option stays selected (matched by id, checked against the other language's text);
option ids, flags and position survive; switching back restores the original
wording exactly; and an item with no counterpart shows the marker.

## Known limit

The demo data has a mixed exam per language, so a switch in review may land on a
result that was already in the target language; the control still works, it just
has nothing to change. Real exams built after this change keep `oids` from the
first question, so the switch works on every item that has a counterpart.
