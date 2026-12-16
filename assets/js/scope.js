/* ==========================================================================
   APTD Prep — the assigned scope.
   Zaki is not examined on the whole handbook: only on the parts ATD assigned
   him. The whole-curriculum exam must be generated from those parts only,
   never from material outside them.

   A part is a range in the merged book, written as two markers:
       { start: "heading or sentence the part opens with",
         end:   "heading or sentence the next part opens with" }
   `end` is optional: without it the part runs to the next part's start.

   Fill `parts` when his list arrives. An empty list means "no scope set", and
   the site then says so and uses the whole uploaded file instead of pretending.
   ========================================================================== */
window.EXAM_SCOPE = {
  label: "",
  parts: []
};
