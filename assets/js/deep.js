/* ==========================================================================
   APTD Prep — the "Explain more" layer.
   A deeper, self-contained explanation for an item: the idea in plain words,
   a workplace example, why the close options fail, and a memory hook.
   Content lives in deep-1.js / deep-2.js, keyed by the item's pair id
   ("s-2.2-01") or, for the official set, "off-1" ... "off-15".
   ========================================================================== */
(function () {
  var A = window.App, s = A.s;
  s.deepOpen = s.deepOpen || {};

  function keyOf(item) {
    if (item.n) return "off-" + item.n;
    return item.pair || item.id || "";
  }

  A.deepFor = function (item) {
    var bank = window.DEEP || {};
    var rec = bank[keyOf(item)];
    if (!rec) return null;
    var want = s.qLang || s.lang;      /* the switch changes the question, so the deep text follows it */
    return rec[want] || rec[s.lang] || rec.en || null;
  };

  function sec(label, text) {
    if (!text) return "";
    return '<div class="deep-sec"><div class="deep-label">' + label + "</div><div>" + A.esc(text) + "</div></div>";
  }

  A.deepHtml = function (item) {
    var d = A.deepFor(item);
    if (!d) return "";
    return '<div class="deep">' +
      sec(t("deep.idea"), d.idea) +
      sec(t("deep.example"), d.example) +
      sec(t("deep.options"), d.options) +
      (d.hook ? '<div class="deep-hook"><span>' + t("deep.hook") + "</span>" + A.esc(d.hook) + "</div>" : "") +
      "</div>";
  };

  A.deepButton = function (item) {
    if (!A.deepFor(item)) return "";
    var k = keyOf(item) + ":" + (s.view || "") + ":" + (s.exam ? s.exam.idx : "");
    var open = !!s.deepOpen[k];
    return '<button class="btn btn-sm btn-deep" data-act="deep:toggle:' + k + '">' +
      A.icon("spark", 13) + " " + (open ? t("deep.close") : t("deep.open")) + "</button>" +
      (open ? A.deepHtml(item) : "");
  };

  document.addEventListener("click", function (e) {
    var node = e.target.closest("[data-act]");
    if (!node) return;
    var p = node.getAttribute("data-act").split(":");
    if (p[0] !== "deep" || p[1] !== "toggle") return;
    var k = p.slice(2).join(":");
    s.deepOpen[k] = !s.deepOpen[k];
    A.render();
  });
})();
