/* ==========================================================================
   APTD Prep — the assigned scope.
   Zaki is not examined on the whole handbook: only on the parts ATD assigned
   him. The whole-curriculum exam must be generated from those parts only,
   never from material outside them.

   A part is a range in the merged book, written as two markers:
       { start: "heading or sentence the part opens with",
         end:   "heading or sentence the next part opens with" }
   `end` is optional: without it the part runs to the next part's start, and
   only the last part can stay open (the Settings card says when it is).

   Fill `parts` when his list arrives. An empty list means "no scope set": the
   whole-curriculum mode then refuses to start and says so in plain words.
   There is no fallback to the whole uploaded file.
   ========================================================================== */
window.EXAM_SCOPE = {
  label: "",
  parts: []
};
