# How every explanation is written

The explanation is the product. A person must be able to read one answer and understand
it completely, without another AI, without the book open, without asking anyone.

Every item carries five parts. The importer rejects an item that is missing any of them.

## 1. Why the correct option is right

One or two short sentences, plain words, naming the reason the answer works in the
situation the stem describes.

- Good: "A job aid removes the need to remember a procedure that is used once a year."
- Bad: "Option B is correct because it is the most appropriate intervention in this
  context." (says nothing)

## 2. Why the option the person chose is wrong

Name the specific mistake, or the confusion the distractor plays on. Not "this is not the
best answer".

- Good: "A classroom course assumes people will remember it later. For a task used once a
  year, they will not."
- Bad: "This option is incorrect." / "This is not the best choice."

## 3. Why the other two options are wrong

One short line each. Enough to close them off, not a second essay.

- Good: "A simulation takes weeks to build for a machine that is being replaced." / "An
  online module still relies on memory afterwards."

## 4. The idea behind the item

One or two sentences on the concept itself, in the book's own terms, so the person takes
away something they can use on a question they have never seen.

- Good: "When a task is rare and the need is short, support at the moment of work beats
  training."

## 5. Key words

Three to five terms, quoted from the book's term index for that statement, in the
language of the item. These are what the person memorises.

- Good: "electronic performance support", "job aid", "rarely used task"

---

## Style rules

- Short sentences. One idea each.
- Everyday words. No academic padding, no "it is important to note", no restating the
  question.
- Arabic is plain white Arabic (فصحى مبسّطة), the way a colleague would explain it, not
  translated English.
- English is plain and simple.
- Never refer to "the book" or a page inside the explanation; the statement code and its
  text are the only reference shown.
- Never write "the correct answer is B" as an explanation.

## What the importer rejects

`tools/validate-bank.mjs`, and the import screen itself, reject an item when:

- any of the four `why[]` entries is shorter than 15 characters, or matches a placeholder
  such as "the correct answer is", "this is the answer", "because it is right";
- `concept` is missing or shorter than 30 characters;
- `keys` is missing or holds fewer than 3, or more than 5, terms.

The same gate runs on the 48 built-in sample items, which were rewritten to this shape.
