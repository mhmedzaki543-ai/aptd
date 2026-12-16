/* ==========================================================================
   APTD Prep — Resources: does the uploaded material actually cover the plan?
   Compares the 44 statements of the study-group outline against what has been
   uploaded, statement by statement: covered / partly covered / missing.
   ========================================================================== */
(function () {
  var A = window.App, s = A.s;
  var T = window.TAXONOMY;

  s.manualCovers = s.manualCovers || {};   /* statement or area -> "full" | "partial" */
  s.tagging = null;                        /* the sheet shown after an upload */

  /* ---------------------------------------------------------- resolution */
  function fileLevel(code) {
    /* the strongest level any uploaded book file claims for this code */
    var best = null;
    (s.files || []).forEach(function (f) {
      var c = f.covers || {};
      var v = c[code];
      if (v === "full") best = "full";
      else if (v === "partial" && best !== "full") best = "partial";
    });
    return best;
  }

  function levelOf(stmt) {
    var m = s.manualCovers;
    if (m[stmt.code]) return m[stmt.code];
    if (m[stmt.area]) return m[stmt.area];
    var byStmt = fileLevel(stmt.code);
    if (byStmt) return byStmt;
    return fileLevel(stmt.area) || "missing";
  }

  A.coverageState = function () {
    var rows = T.statements.map(function (st) {
      return { code: st.code, letter: st.letter, area: st.area, domain: st.domain,
               en: st.en, ar: st.ar, level: levelOf(st) };
    });
    var count = { full: 0, partial: 0, missing: 0 };
    rows.forEach(function (r) { count[r.level]++; });
    var next = rows.filter(function (r) { return r.level !== "full"; })[0] || null;
    return { rows: rows, count: count, total: rows.length, next: next };
  };

  /* ------------------------------------------------------------- tagging */
  A.startTagging = function (fileId) {
    var f = (s.files || []).filter(function (x) { return x.id === fileId; })[0];
    if (!f) return;
    s.tagging = { fileId: fileId, name: f.name, sel: Object.assign({}, f.covers || {}), partial: false };
    A.render();
  };

  function tagSheet() {
    var tg = s.tagging;
    if (!tg) return "";
    var chips = Engine.DOMAINS.map(function (d) {
      var head = '<div class="section-label" style="margin-block-start:12px">' + Engine.domainName(d.id) + "</div>";
      var body = d.caps.map(function (c) {
        var lvl = tg.sel[c];
        var cls = "chip" + (lvl === "full" ? "" : lvl === "partial" ? "" : "");
        var mark = lvl === "full" ? '<span class="cov-mk full">&#9679;</span>' :
                   lvl === "partial" ? '<span class="cov-mk partial">&#9680;</span>' : "";
        return '<button class="' + cls + '" data-act="tag:area:' + c + '" aria-pressed="' + (!!lvl) + '">' + mark + c + " " + Engine.capName(c) + "</button>";
      }).join("");
      return head + '<div class="row-wrap" style="gap:6px;margin-block-start:8px">' + body + "</div>";
    }).join("");

    return '<div class="scrim" data-act="tag:cancel"><div class="sheet" data-stop="1" style="max-width:560px">' +
      "<h3>" + t("res.tagTitle") + "</h3>" +
      '<p class="tiny muted" style="margin-block-end:8px">' + A.esc(tg.name) + "</p>" +
      '<p class="small muted">' + t("res.tagHint") + "</p>" +
      '<div style="max-height:46dvh;overflow:auto;margin-block-start:8px">' + chips + "</div>" +
      '<div class="sheet-actions">' +
        '<button class="btn" data-act="tag:cancel">' + t("common.cancel") + "</button>" +
        '<button class="btn btn-primary" data-act="tag:save">' + t("common.save") + "</button>" +
      "</div></div></div>";
  }

  /* ------------------------------------------------------------- the view */
  A.viewCoverage = function () {
    var cov = A.coverageState();
    var c = cov.count;
    var pct = Math.round((c.full + c.partial * 0.5) / cov.total * 100);

    var summary = '<div class="card pad-lg" style="' + (c.full === cov.total ? "border-color:var(--ok-line);background:var(--ok-soft)" : "") + '">' +
      '<div class="row-wrap" style="justify-content:space-between">' +
        "<div><div class=\"card-title\">" + t("res.summary", { f: c.full, p: c.partial, m: c.missing, t: cov.total }) + "</div>" +
        '<div class="card-sub">' + (c.full === cov.total ? t("res.allDone") : t("res.nextUpload")) + "</div></div>" +
        '<span class="badge ' + (c.full === cov.total ? "ok" : c.partial || c.missing ? "warn" : "neutral") + '">' + pct + "%</span>" +
      "</div>" +
      '<div class="bar ' + (c.full === cov.total ? "ok" : "") + '" style="margin-block-start:14px"><span style="width:' + pct + '%"></span></div>' +
      (cov.next && c.full !== cov.total
        ? '<div class="next-up"><div class="tiny muted">' + t("res.nextLabel") + "</div>" +
          '<div class="row-wrap" style="gap:8px;margin-block-start:6px">' +
          '<span class="badge neutral code-chip">' + cov.next.code + '<span class="code-alt">' + cov.next.letter + "</span></span>" +
          '<span style="font-weight:650;font-size:13.5px">' + Engine.capName(cov.next.area) + "</span>" +
          '<span class="badge ' + (cov.next.level === "partial" ? "warn" : "bad") + '">' + t("res.lvl." + cov.next.level) + "</span></div>" +
          '<div class="small muted" style="margin-block-start:6px">' + A.esc(s.lang === "ar" ? cov.next.ar : cov.next.en) + "</div></div>"
        : "") +
      "</div>";

    var groups = Engine.DOMAINS.map(function (d) {
      var rows = cov.rows.filter(function (r) { return r.domain === d.id; });
      var done = rows.filter(function (r) { return r.level === "full"; }).length;
      var inner = rows.map(function (r) {
        return '<div class="cov-row">' +
          '<button class="cov-btn ' + r.level + '" data-act="cov:cycle:' + r.code + '" title="' + t("res.tapToChange") + '">' +
          (r.level === "full" ? "&#9679;" : r.level === "partial" ? "&#9680;" : "&#9675;") + "</button>" +
          '<div class="grow"><div class="cov-code"><span dir="ltr">' + r.code + "</span>" +
          '<span class="code-alt">' + r.letter + "</span>" +
          '<span class="cov-area">' + Engine.capName(r.area) + "</span></div>" +
          '<div class="cov-text">' + A.esc(s.lang === "ar" ? r.ar : r.en) + "</div></div>" +
          '<span class="badge ' + (r.level === "full" ? "ok" : r.level === "partial" ? "warn" : "neutral") + ' tiny">' +
          t("res.lvl." + r.level) + "</span></div>";
      }).join("");

      return '<div class="card"><div class="row-wrap" style="justify-content:space-between">' +
        '<div class="row" style="gap:8px"><span class="badge ' + d.color + '">' + d.weight + "%</span>" +
        '<span class="card-title">' + Engine.domainName(d.id) + "</span></div>" +
        '<div class="row" style="gap:8px"><span class="tiny muted">' + done + "/" + rows.length + "</span>" +
        '<button class="btn btn-sm btn-ghost" data-act="cov:all:' + d.id + '">' + t("res.markAll") + "</button></div></div>" +
        '<div style="margin-block-start:10px">' + inner + "</div></div>";
    }).join("");

    return summary + '<div class="stack" style="gap:12px;margin-block-start:12px">' + groups + "</div>";
  };

  /* ------------------------------------------------------------- actions */
  document.addEventListener("click", function (e) {
    var node = e.target.closest("[data-act]");
    if (!node) return;
    var p = node.getAttribute("data-act").split(":");

    if (p[0] === "tag") {
      if (p[1] === "cancel") { s.tagging = null; A.render(); return; }
      if (p[1] === "area") {
        var code = p[2], cur = s.tagging.sel[code];
        if (!cur) s.tagging.sel[code] = "full";
        else if (cur === "full") s.tagging.sel[code] = "partial";
        else delete s.tagging.sel[code];
        A.render(); return;
      }
      if (p[1] === "save") {
        var id = s.tagging.fileId, sel = s.tagging.sel;
        s.tagging = null;
        Store.fileUpdate(id, { covers: sel }).then(function () { return A.loadFiles(); }).then(function () {
          A.toast(t("settings.saved")); A.render();
        });
        return;
      }
      return;
    }

    if (p[0] === "cov") {
      if (p[1] === "cycle") {
        var c2 = p[2];
        var now = s.manualCovers[c2] || "missing";
        var nextLvl = now === "missing" ? "full" : now === "full" ? "partial" : "missing";
        if (nextLvl === "missing") delete s.manualCovers[c2]; else s.manualCovers[c2] = nextLvl;
        Store.setManualCovers(s.manualCovers).then(function () { A.render(); });
        return;
      }
      if (p[1] === "all") {
        var dmeta = Engine.domainMeta(p[2]);
        var allFull = dmeta.caps.every(function (cap) { return levelOf({ code: cap + ".x", area: cap }) === "full"; });
        dmeta.caps.forEach(function (cap) {
          if (allFull) delete s.manualCovers[cap]; else s.manualCovers[cap] = "full";
        });
        Store.setManualCovers(s.manualCovers).then(function () { A.render(); });
        return;
      }
      return;
    }
  });

  /* the sheet is appended by the library view */
  var origLibrary = A.viewLibrary;
  A.viewLibrary = function () {
    var html = origLibrary.apply(A, arguments);
    return html + (s.tagging ? tagSheet() : "");
  };
})();
