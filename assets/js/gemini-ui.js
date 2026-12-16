/* ==========================================================================
   APTD Prep — the two screens that talk to Gemini: the key card in Settings,
   and the upload + generate card in the library. Bilingual strings live here
   so this feature stays in one file.
   ========================================================================== */
(function () {
  var A = window.App, s = A.s;
  function tr(en, ar) { return s.lang === "ar" ? ar : en; }

  /* ---------------------------------------------------------------- settings */
  /* the assigned parts of the book: the whole-curriculum exam is generated
     from these and from nothing else */
  A.scopeCard = function () {
    var raw = "";
    try { raw = localStorage.getItem("aptd.scope.v1") || ""; } catch (e) { raw = ""; }
    var parts = (window.EXAM_SCOPE && window.EXAM_SCOPE.parts) || [];
    var state = raw.trim()
      ? tr(raw.trim().split("\n").filter(function (x) { return x.trim(); }).length + " assigned part(s) set here.", "فيه أجزاء محددة هنا.")
      : (parts.length ? tr(parts.length + " assigned part(s) come from the build.", "فيه أجزاء محددة من الملف.") : tr("Not set: the whole file is used.", "مش محدد: بيستخدم الملف كله."));
    return '<div class="card"><div class="card-title">' + tr("Assigned parts of the book", "أجزاء المنهج المطلوبة") + "</div>" +
      '<div class="card-sub">' + tr("One part per line, as: first words of the part => first words of the next part. The whole-curriculum exam is generated from these only.",
                                     "جزء في كل سطر: أول كلمات الجزء => أول كلمات الجزء اللي بعده. اختبار المنهج كله بيتولّد من دول بس.") + "</div>" +
      '<div class="field" style="margin-block-start:12px"><textarea class="input" id="scopeBox" rows="4" dir="auto" style="width:100%;font-family:inherit">' + A.esc(raw) + "</textarea></div>" +
      '<div class="row" style="gap:8px"><button class="btn btn-sm" data-act="scope:save">' + tr("Save", "حفظ") + "</button>" +
      '<button class="btn btn-sm btn-ghost" data-act="scope:clear">' + tr("Clear", "مسح") + "</button>" +
      '<span class="tiny muted">' + A.esc(state) + "</span></div></div>";
  };

  A.geminiCard = function () {
    var has = window.Gemini && Gemini.hasKey();
    return '<div class="card"><div class="row-wrap" style="justify-content:space-between;gap:10px">' +
      '<div><div class="card-title">' + tr("Gemini key", "مفتاح Gemini") + "</div>" +
      '<div class="card-sub">' + tr("Questions are generated with your own Gemini key. It is kept in this browser only, never in the site's files and never sent anywhere except Google's API.",
                                    "الأسئلة بتتولّد بمفتاح Gemini بتاعك. المفتاح بيتخزن في المتصفح ده بس، مش في ملفات الموقع ومش بيتبعت لأي مكان غير واجهة جوجل.") + "</div></div>" +
      '<span class="badge ' + (has ? "ok" : "warn") + '">' + (has ? tr("key saved", "المفتاح محفوظ") : tr("no key yet", "لسه مفيش مفتاح")) + "</span></div>" +
      '<div class="grid cols-2" style="margin-block-start:12px;gap:10px">' +
        '<div class="field"><label for="gk">' + tr("API key", "مفتاح الـ API") + "</label>" +
          '<input class="input" id="gk" type="password" autocomplete="off" spellcheck="false" dir="ltr" placeholder="AIza...">' +
          '<div class="tiny muted" style="margin-block-start:4px">' + tr("Paste a key from Google AI Studio.", "الصق مفتاح من Google AI Studio.") + "</div></div>" +
        '<div class="field"><label for="gm">' + tr("Model", "الموديل") + "</label>" +
          '<select class="input" id="gm">' + Gemini.MODELS.map(function (m) {
            return '<option value="' + m.id + '"' + (Gemini.model() === m.id ? " selected" : "") + ">" + A.esc(m.label) + "</option>";
          }).join("") + "</select>" +
          '<div class="tiny muted" style="margin-block-start:4px" dir="ltr">' + A.esc(Gemini.endpoint()) + "</div></div>" +
      "</div>" +
      '<div class="row-wrap" style="gap:8px;margin-block-start:10px">' +
        '<button class="btn btn-primary" data-act="gem:save">' + tr("Save", "حفظ") + "</button>" +
        '<button class="btn" data-act="gem:test">' + tr("Test the key", "جرّب المفتاح") + "</button>" +
        '<button class="btn btn-ghost" data-act="gem:clear">' + tr("Remove the key", "امسح المفتاح") + "</button>" +
        '<span class="tiny" id="gemMsg"></span>' +
      "</div></div>";
  };

  /* ---------------------------------------------------------------- library */
  A.genCard = function () {
    var g = s.gen || {};
    var busy = !!g.busy;
    return '<div class="card" style="margin-block-end:16px">' +
      '<div class="row-wrap" style="justify-content:space-between;gap:10px">' +
        '<div><div class="card-title">' + tr("Add material and generate questions", "ضيف مادة وولّد أسئلة") + "</div>" +
        '<div class="card-sub">' + tr("PDF, DOCX or TXT. You can pick several files at once.", "PDF أو DOCX أو TXT. تقدر تختار كذا ملف مرة واحدة.") + "</div></div>" +
        '<label class="btn btn-primary' + (busy ? " disabled" : "") + '" for="genFiles" style="cursor:pointer">' +
          A.icon("upload", 15) + " " + tr("Choose files", "اختار ملفات") + "</label>" +
        '<input type="file" id="genFiles" class="hide" data-file="gen" multiple accept=".pdf,.docx,.txt">' +
      "</div>" +
      '<div id="genProg" style="margin-block-start:12px">' + A.genProgress() + "</div></div>";
  };

  A.genProgress = function () {
    var g = s.gen || {};
    if (!g.files || !g.files.length) {
      return '<div class="tiny muted">' + tr("Nothing chosen yet.", "لسه مفيش حاجة متختارة.") + "</div>";
    }
    var names = g.files.map(function (f) { return A.esc(f.name); }).join(" · ");
    var bar = g.total ? Math.round((g.index / g.total) * 100) : 0;
    return '<div class="tiny muted" style="margin-block-end:6px">' + names + "</div>" +
      (g.total
        ? '<div class="bar"><span style="width:' + bar + '%"></span></div>' +
          '<div class="row-wrap" style="justify-content:space-between;margin-block-start:6px">' +
            '<span class="tiny muted">' + tr("part " + Math.min(g.index, g.total) + " of " + g.total, "جزء " + Math.min(g.index, g.total) + " من " + g.total) + "</span>" +
            '<span class="tiny"><b>' + (g.items || 0) + "</b> " + tr("questions", "سؤال") + "</span></div>"
        : "") +
      (g.message ? '<div class="tiny" style="margin-block-start:6px">' + A.esc(g.message) + "</div>" : "") +
      (g.failed && g.failed.length
        ? '<div class="tiny" style="color:var(--warn);margin-block-start:6px">' +
          tr(g.failed.length + " part(s) failed: " + (g.failed[0].message || ""), "فشل " + g.failed.length + " جزء: " + (g.failed[0].message || "")) + "</div>" +
          '<button class="btn btn-sm btn-ghost" style="margin-block-start:6px" data-act="gem:retry">' + tr("Retry the failed parts", "أعد المحاولة للأجزاء اللي فشلت") + "</button>"
        : "") +
      (g.busy ? "" : (g.items
        ? '<button class="btn btn-primary btn-sm" style="margin-block-start:8px" data-act="gem:keep">' + tr("Keep these " + g.items + " questions", "احفظ الـ " + g.items + " سؤال") + "</button>"
        : ""));
  };

  /* ---------------------------------------------------------------- actions */
  A.genStart = function () {
    var g = s.gen || {};
    if (!window.Gemini.hasKey()) { A.toast(tr("Add your Gemini key in Settings first.", "ضيف مفتاح Gemini في الإعدادات الأول.")); A.go("settings"); return; }
    if (!g.files || !g.files.length) { A.toast(tr("Choose at least one file.", "اختار ملف واحد على الأقل.")); return; }
    s.gen = { files: g.files, busy: true, index: 0, total: 0, items: 0, failed: [], message: tr("Reading the files…", "بيقرأ الملفات…") };
    paint();

    var all = [], failed = [];
    var chain = Promise.resolve();
    g.files.forEach(function (f, i) {
      chain = chain.then(function () {
        s.gen.message = tr("Reading " + f.name + " (" + (i + 1) + " of " + g.files.length + ")…", "بيقرأ " + f.name + " (" + (i + 1) + " من " + g.files.length + ")…");
        paint();
        Bank.touch(f.name);
        return Gemini.extract(f).then(function (r) { return r.text || ""; }).then(function (text) {
          var cs = Gemini.chunks(text, 6000);
          if (!cs.length) return;
          s.gen.total = (s.gen.total || 0) + cs.length;
          s.gen.message = tr("Generating…", "بيولّد…");
          paint();
          var job = { chunks: cs, items: [], seen: {}, index: 0, failed: [],
                      level: (s.gem && s.gem.level) || "medium",
                      outLang: (s.gem && s.gem.lang) || (s.lang === "ar" ? "ar" : "en"),
                      file: f.name,
                      sourceId: "gen-" + Date.now().toString(36) + "-" + i,
                      sourceName: f.name.slice(0, 120) };
          return Gemini.run(job, function (e) {
            s.gen.index = e.index; s.gen.items = all.length + e.items; s.gen.failed = job.failed || [];
            s.gen.message = e.phase === "batch-failed" ? tr("A part failed, continuing with the rest.", "جزء فشل، وبيكمّل الباقي.") : tr("Generating…", "بيولّد…");
            paint();
          }).then(function (out) {
            Bank.add(out.items, job.level);      /* straight into the saved bank */
            all = all.concat(out.items);
            failed = failed.concat(out.failed || []);
          });
        });
      });
    });
    chain.then(function () {
      s.gen.busy = false;
      s.gen.items = all.length;
      s.gen.failed = failed;
      s.gen.job = { items: all, failed: failed };
      s.gen.message = all.length
        ? tr("Done. They are saved to this source.", "خلص. اتحفظوا على المصدر ده.")
        : tr("No valid questions came back. Check the key and try again.", "مفيش أسئلة صالحة رجعت. راجع المفتاح وجرّب تاني.");
      paint();
    }).catch(function (err) {
      s.gen.busy = false;
      s.gen.message = err.message || String(err);
      paint();
    });
  };

  A.genKeep = function () {
    var g = s.gen || {};
    var items = (g.job && g.job.items) || [];
    if (!items.length) return;
    Store.importBank(items).then(function () {
      A.toast(tr(items.length + " questions added.", items.length + " سؤال اتضافوا."));
      setTimeout(function () { window.location.reload(); }, 700);
    }).catch(function (e) { A.toast(e.message || String(e)); });
  };

  function paint() {
    var box = document.getElementById("genProg");
    if (box) box.innerHTML = A.genProgress();
    else A.render();
  }

  document.addEventListener("click", function (e) {
    var node = e.target.closest("[data-act]");
    if (!node) return;
    var p = node.getAttribute("data-act").split(":");
    if (p[0] !== "gem") return;
    if (p[1] === "save") {
      var k = (document.getElementById("gk") || {}).value || "";
      var m = (document.getElementById("gm") || {}).value || "";
      Gemini.setKey(k); if (m) Gemini.setModel(m);
      A.toast(tr("Saved in this browser.", "اتحفظ في المتصفح ده."));
      A.render(); return;
    }
    if (p[1] === "clear") { Gemini.setKey(""); A.toast(tr("Key removed.", "المفتاح اتمسح.")); A.render(); return; }
    if (p[1] === "test") {
      var msg = document.getElementById("gemMsg");
      if (msg) msg.innerHTML = '<span class="muted">' + tr("Checking…", "بيجرّب…") + "</span>";
      Gemini.test().then(function (r) {
        if (msg) msg.innerHTML = '<span style="color:var(--ok);font-weight:650">' + tr("Working: ", "شغّال: ") + A.esc(r.text) + "</span>";
      }).catch(function (err) {
        if (msg) msg.innerHTML = '<span style="color:var(--bad);font-weight:650">' + A.esc(err.message || String(err)) + "</span>";
      });
      return;
    }
    if (p[1] === "retry") { A.genStart(); return; }
    if (p[1] === "save") {
      var box = document.getElementById("scopeBox");
      try { localStorage.setItem("aptd.scope.v1", box ? box.value : ""); } catch (e) {}
      A.toast(tr("Scope saved.", "الأجزاء اتحفظت.")); A.render(); return;
    }
    if (p[1] === "clear") {
      try { localStorage.removeItem("aptd.scope.v1"); } catch (e) {}
      A.toast(tr("Scope cleared.", "الأجزاء اتمسحت.")); A.render(); return;
    }
    if (p[1] === "keep") { A.genKeep(); return; }
  });

  document.addEventListener("change", function (e) {
    if (!e.target.getAttribute || e.target.getAttribute("data-file") !== "gen") return;
    var files = Array.prototype.slice.call(e.target.files || []);
    if (!files.length) return;
    files.forEach(function (f) { Bank.touch(f.name); });
    s.gen = { files: files, busy: false, index: 0, total: 0, items: 0, failed: [], message: "" };
    A.render();
    A.genStart();
  });
})();
