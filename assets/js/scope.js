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

   The markers are optional. He uploads only his assigned parts, so an empty
   list means "use the whole uploaded file": the whole-curriculum exam then
   allocates 20/50/30 across the domains and areas that file actually covers.
   Markers matter only when someone uploads the full book and wants it cut.
   ========================================================================== */
window.EXAM_SCOPE = {
  label: "",
  parts: []
};
