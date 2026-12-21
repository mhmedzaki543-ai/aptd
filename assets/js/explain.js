/* ==========================================================================
   APTD Prep — «اشرحلي»
   He picks an item from the same outline the Library lists, pastes that
   section of the book into the box, and presses one button. One request
   writes the explanation; it is saved on his account, tied to the item he
   picked, and opening it again shows it without asking the model anything.
   ========================================================================== */
(function () {
  var A = window.App, s = A.s;

  function tr(en, ar) { return s.lang === "ar" ? ar : en; }
  function st() {
    if (!s.explain) {
      s.explain = { sel: "", draft: {}, index: null, indexLoaded: false, phase: "idle", rec: null, err: "",
        startedAt: 0, slices: null, slicesAsked: false, ar: null, arAsked: false };
    }
    return s.explain;
  }
  function rows() { return (window.TAXONOMY && TAXONOMY.statements) || []; }
  function rowOf(code) {
    var list = rows();
    for (var i = 0; i < list.length; i++) if (list[i].code === code) return list[i];
    return null;
  }
  function stmtName(row) { return String((row && row.en) || "").replace(/\s+/g, " ").trim(); }
  function paint() { A.render(); }

  /* The book's text is already in the app, whole, on the device and in the
     centre. One cut gives every outline its own section, in memory, for the
     session: no request, no tokens, no paste. */
  function askForBook() {
    var o = st();
    if (o.slicesAsked) return;
    o.slicesAsked = true;
    if (!window.Shared || !Shared.bookText) { o.slices = null; return; }
    Shared.bookText().then(function (b) {
      o.slices = (b && b.text && A.bookSlices) ? A.bookSlices(b.text) : null;
      if (s.view === "explain") paint();
    }).catch(function () { o.slices = null; });
  }
  function sectionOf(code) {
    var o = st();
    if (!o.slices || !o.slices.list) return "";
    for (var i = 0; i < o.slices.list.length; i++) {
      if (o.slices.list[i].code === code) return String(o.slices.list[i].text || "");
    }
    return "";
  }
  function bookReady() { return !!(st().slices && st().slices.list); }

  /* The Arabic sections are translated once, at build time, and shipped with
     the site: picking an outline shows the section instantly, with no request
     and no tokens. The request then writes only the reading for the exam. */
  function askForArabic() {
    var o = st();
    if (o.arAsked) return;
    o.arAsked = true;
    var url = "./assets/data/sections-ar.json?v=" + encodeURIComponent(window.APTD_BUILD || "1");
    fetch(url, { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        o.ar = (j && j.sections) || {};
        if (s.view === "explain") paint();
      }).catch(function () { o.ar = {}; });
  }
  function arabicOf(code) {
    var o = st();
    return (o.ar && o.ar[code]) ? String(o.ar[code]) : "";
  }

  var HEADS = {
    text: function () { return tr("The section in Arabic", "النص بالعربي"); },
    idea: function () { return tr("The core idea", "الفكرة الأساسية"); },
    exam: function () { return tr("What the exam asks about here", "النقط اللي الامتحان بيسأل عليها"); },
    conf: function () { return tr("The distinctions that get confused", "الفروق اللي بتتلخبط"); },
    how: function () { return tr("How the exam asks this part", "الامتحان بيسأل الجزء ده إزاي"); },
    keys: function () { return tr("Key words", "أهم الكي وورد"); },
    recs: function () { return tr("Key recommendations for TD professionals", "أهم التوصيات لمحترفي تطوير المواهب"); }
  };
  function labExample() { return tr("Example", "مثال"); }
  function labWrong() { return tr("The wrong reading", "القراءة الغلط"); }

  function list(arr) {
    var clean = (arr || []).map(function (x) { return String(x == null ? "" : x).trim(); }).filter(function (x) { return x; });
    if (!clean.length) return "";
    return '<ul class="ex-lines">' + clean.map(function (x) {
      return '<li dir="' + A.dirOf(x) + '">' + A.esc(x) + "</li>";
    }).join("") + "</ul>";
  }

  function section(title, body, extra) {
    if (!body) return "";
    return '<section class="ex-sec' + (extra ? " " + extra : "") + '"><h3>' + A.esc(title) + "</h3>" + body + "</section>";
  }

  /* a labelled sub-line under a point: the example, or the reading that looks
     right and is not */
  function sub(cls, label, text) {
    var v = String(text || "").trim();
    if (!v) return "";
    return '<span class="' + cls + '" dir="' + A.dirOf(v) + '"><b>' + A.esc(label) + "</b>" + A.esc(v) + "</span>";
  }

  /* the book's own text, in Arabic, as he reads it: paragraphs, nothing else */
  /* Short paragraphs, decided here rather than by whatever newlines the model
     happened to send: a block over a couple of hundred characters is cut at
     sentence ends into two- or three-sentence paragraphs. */
  function paras(text) {
    var v = String(text || "").trim();
    if (!v) return [];
    var out = [];
    v.split(/\n+/).forEach(function (block) {
      block = String(block || "").trim();
      if (!block) return;
      if (block.length <= 320) { out.push(block); return; }
      var sentences = block.match(/[^.!؟?]+[.!؟?]+["»)\]]?\s*|[^.!؟?]+$/g) || [block];
      var buf = "";
      sentences.forEach(function (sn) {
        sn = String(sn || "").trim();
        if (!sn) return;
        if (buf && (buf.length + sn.length) > 240) { out.push(buf); buf = sn; }
        else buf = buf ? buf + " " + sn : sn;
      });
      if (buf) out.push(buf);
    });
    return out;
  }

  function bookHtml(text) {
    var parts = paras(text);
    if (!parts.length) return "";
    return parts.map(function (x) { return "<p>" + A.esc(x) + "</p>"; }).join("");
  }

  /* box one: the material itself, in Arabic, with the book's own words kept
     under it for terminology */
  function sectionHtml(rec) {
    var d = (rec && rec.data) || {};
    var ar = String(d.text || "").trim();
    if (!ar) return "";
    return '<section class="ex-sec ex-sec-text"><h3>' + A.esc(HEADS.text()) + "</h3>" +
      '<div class="ex-book" dir="rtl">' + bookHtml(ar) + "</div></section>";
  }

  /* the six boxes under it, in his order */
  function restHtml(rec) {
    var d = (rec && rec.data) || {};
    if (!d || (!d.idea && !(d.exam || []).length)) {
      return '<div class="ex-out"><div class="ex-sec"><p dir="auto">' +
        A.esc(tr("Nothing came back that can be read. Press «اشرحلي» once more.",
                 "اللي رجع مش مقروء. دوس «اشرحلي» كمان مرة.")) + "</p></div></div>";
    }
    /* too thin to work with: one line, said plainly, and nothing invented around it */
    if (d.thin) {
      return '<div class="ex-out">' + section(HEADS.idea(), '<p dir="auto">' + A.esc(d.thin) + "</p>") + "</div>";
    }

    var points = (d.exam || []).filter(function (x) { return x && (x.point || x.example); });
    var pointsHtml = points.length
      ? '<ul class="ex-points">' + points.map(function (x) {
          return '<li><span class="ex-point" dir="' + A.dirOf(x.point || "") + '">' + A.esc(x.point || "") + "</span>" +
            sub("ex-eg", labExample(), x.example) + sub("ex-wrong", labWrong(), x.wrong) + "</li>";
        }).join("") + "</ul>"
      : "";

    var conf = (d.confusions || []).filter(function (c) { return c && (c.look || c.apart); });
    var confHtml = conf.length
      ? '<ul class="ex-pairs">' + conf.map(function (c) {
          var look = String(c.look || ""), apart = String(c.apart || "");
          return "<li>" + (look ? '<span class="ex-pair-look" dir="' + A.dirOf(look) + '">' + A.esc(look) + "</span>" : "") +
            (apart ? '<span class="ex-pair-apart" dir="' + A.dirOf(apart) + '">' + A.esc(apart) + "</span>" : "") +
            sub("ex-eg", labExample(), c.example) + sub("ex-wrong", labWrong(), c.wrong) + "</li>";
        }).join("") + "</ul>"
      : "";

    var keys = (d.keys || []).filter(function (k) { return k && (k.term || k.gloss); });
    var keysHtml = keys.length
      ? '<div class="keys"><ul class="keys-list">' + keys.map(function (k) {
          var term = String(k.term || ""), ar = String(k.ar || ""), gloss = String(k.gloss || "");
          return "<li>" + (term ? '<b dir="' + A.dirOf(term) + '">' + A.esc(term) + "</b>" : "") +
            (ar ? '<span class="alt" dir="' + A.dirOf(ar) + '">' + A.esc(ar) + "</span>" : "") +
            (gloss ? '<span class="gloss" dir="' + A.dirOf(gloss) + '">' + A.esc(gloss) + "</span>" : "") + "</li>";
        }).join("") + "</ul></div>"
      : "";

    return '<div class="ex-out">' +
      section(HEADS.idea(), (d.idea ? paras(d.idea).map(function (x) {
        return '<p dir="' + A.dirOf(x) + '">' + A.esc(x) + "</p>";
      }).join("") : "")) +
      section(HEADS.exam(), pointsHtml) +
      section(HEADS.conf(), confHtml) +
      section(HEADS.how(), d.how ? '<p class="ex-how" dir="' + A.dirOf(d.how) + '">' + A.esc(d.how) + "</p>" : "") +
      section(HEADS.keys(), keysHtml) +
      section(HEADS.recs(), list(d.recs)) +
      "</div>";
  }

  /* what has arrived of the section so far: the `text` field of a JSON answer
     that is still being written */
  function partialText(raw) {
    var m = String(raw || "").match(/"text"\s*:\s*"((?:[^"\\]|\\.)*)/);
    if (!m) return "";
    try { return JSON.parse('"' + m[1] + '"'); } catch (e) { return m[1].replace(/\\n/g, "\n").replace(/\\"/g, '"'); }
  }

  function liveText() {
    var o = st();
    if (o.phase !== "gen") return tr("One request. Nothing else is asked.", "طلب واحد. مفيش أي طلب تاني.");
    var secs = Math.max(0, Math.round((Date.now() - (o.startedAt || Date.now())) / 1000));
    return tr("Writing… " + secs + "s", "بيكتب… " + secs + " ثانية");
  }

  /* The Arabic section, on the page the moment he picks the outline: no
     request, no tokens. Where the shipped file has no section for this outline,
     the page says nothing at all and the Arabic comes back with the answer. */
  function arabicBlock(code) {
    var o = st();
    var rec = o.rec && o.rec.code === code ? o.rec : null;
    /* the shipped section, or the one this very answer brought back */
    var ar = arabicOf(code) || String((rec && rec.data && rec.data.text) || "");
    if (ar) {
      return '<section class="ex-sec ex-sec-text"><h3>' + A.esc(HEADS.text()) + "</h3>" +
        '<div class="ex-book" dir="rtl">' + bookHtml(ar) + "</div></section>";
    }
    if (!bookReady() || o.ar === null) {
      return '<div class="ex-book-wait tiny muted">' + A.esc(tr("Reading the book…", "بيقرأ الكتاب…")) + "</div>";
    }
    var text = sectionOf(code);
    if (!text) {
      return '<div class="ex-miss">' + A.esc(tr("This section is not in the book on file. Paste the part you want explained and it will be explained from that.",
                                                "مش لاقي القسم ده في الكتاب. الصق الجزء اللي عايزه يتشرح وهيتشرح من اللي لصقته.")) + "</div>";
    }
    /* the section is in the book but has no shipped Arabic copy: say nothing.
       The box, the hint and the button are the whole screen, exactly as on an
       outline that does have one, and the Arabic arrives with the answer. */
    return "";
  }

  function panel(row) {
    var o = st();
    var busy = o.phase === "gen";
    var rec = o.rec;
    var hasSection = !!sectionOf(row.code);
    return '<div class="card ex-panel">' +
      '<div class="ex-head">' +
        '<span class="badge neutral code-chip">' + A.esc(row.code) + "</span>" +
        '<span class="ex-name" dir="ltr">' + A.esc(stmtName(row)) + "</span>" +
        '<button class="btn btn-sm btn-ghost ex-close" data-act="explain:close" aria-label="' +
          A.esc(tr("Close", "اقفل")) + '">&times;</button>' +
      "</div>" +
      (busy && !rec ? '<section class="ex-sec ex-sec-text ex-stream" id="exStream"></section>' : arabicBlock(row.code)) +
      (rec && rec.part ? '<div class="ex-scope">' + A.esc(tr("This one is written on the part you pasted.", "الشرح ده على الجزء اللي لصقته.")) + "</div>" : "") +
      '<textarea class="input ex-ta" id="exText" dir="auto" spellcheck="false" placeholder="' +
        A.esc(hasSection
          ? tr("Want one part explained deeper? Paste it here. Leave it empty and the whole section is explained.",
               "عايز جزء معين يتشرح أعمق؟ الصقه هنا. سيبها فاضية ويتشرح القسم كله.")
          : tr("Paste the part you want explained…", "الصق الجزء اللي عايزه يتشرح…")) + '">' +
        A.esc(o.draft[row.code] || "") + "</textarea>" +
      '<div class="row-wrap ex-actions">' +
        '<button class="btn btn-primary" data-act="explain:run"' + (busy ? " disabled" : "") + ">" +
          (rec ? tr("Explain again", "اشرحلي تاني") : tr("Explain", "اشرحلي")) + "</button>" +
        '<span class="tiny muted js-ex-live">' + A.esc(liveText()) + "</span>" +
      "</div>" +
      (o.err ? '<div class="err">' + A.esc(o.err) + "</div>" : "") +
      (rec ? restHtml(rec) : "") +
      "</div>";
  }

  function listHtml(o) {
    var all = rows();
    var byDom = {};
    all.forEach(function (row, i) {
      var dom = row.domain || "other";
      (byDom[dom] = byDom[dom] || []).push({ row: row, i: i });
    });
    var doms = ["personal", "professional", "organizational"];
    Object.keys(byDom).forEach(function (d) { if (doms.indexOf(d) < 0) doms.push(d); });
    return '<div class="ex-groups">' + doms.map(function (dom) {
      var mine = byDom[dom] || [];
      if (!mine.length) return "";
      var done = mine.filter(function (x) { return o.index && o.index[x.row.code]; }).length;
      var open = !!mine.filter(function (x) { return x.row.code === o.sel; }).length;
      return '<details class="set-group"' + (open ? " open" : "") + '>' +
        '<summary class="set-group-head"><b>' + A.esc(window.Engine ? Engine.domainName(dom) : dom) + "</b>" +
          '<span class="tiny muted">' + A.esc(done + " " + tr("of", "من") + " " + mine.length + " " + tr("explained", "مشروح")) + "</span>" +
        "</summary>" +
        '<div class="ex-list">' + mine.map(function (x) {
          var cur = x.row.code === o.sel;
          return '<button class="ex-row"' + (cur ? ' aria-current="true"' : "") + ' data-act="explain:pick:' + x.i + '">' +
            '<span class="ex-code">' + A.esc(x.row.code) + "</span>" +
            '<span class="ex-row-name" dir="ltr">' + A.esc(stmtName(x.row)) + "</span>" +
            (o.index && o.index[x.row.code] ? '<span class="badge ok">' + A.esc(tr("explained", "مشروح")) + "</span>" : "") +
            "</button>";
        }).join("") + "</div></details>";
    }).join("") + "</div>";
  }

  A.viewExplain = function () {
    var o = st();
    askForBook();
    askForArabic();
    if (!o.indexLoaded) {
      o.indexLoaded = true;
      if (window.Store && Store.explainIndex) {
        Store.explainIndex().then(function (m) {
          o.index = m || {};
          if (s.view === "explain") paint();
        }).catch(function () { o.index = {}; });
      } else {
        o.index = {};
      }
    }
    var row = rowOf(o.sel);
    return '<div class="page-head"><div><h1>' + tr("Explain", "اشرحلي") + "</h1>" +
        "<p>" + tr("Pick an item from the outline, paste that section of the book into the box, and press Explain. The explanation is saved on your account and opens again without being written twice.",
                   "اختار بند من المنهج، الصق نص القسم من الكتاب في الصندوق، واضغط «اشرحلي». الشرح بيتحفظ على حسابك ويفتح تاني من غير ما يتكتب مرتين.") + "</p></div></div>" +
      (row ? panel(row) : "") +
      listHtml(o);
  };

  /* ---------------------------------------------------------------- actions */
  function saveDraft() {
    var o = st();
    var box = document.getElementById("exText");
    if (box && o.sel) o.draft[o.sel] = box.value;
  }

  function pick(i) {
    var o = st();
    var row = rows()[i];
    if (!row) return;
    saveDraft();
    o.sel = row.code;
    o.rec = null;
    o.err = "";
    o.phase = "idle";
    paint();
    if (window.Store && Store.explainGet) {
      Store.explainGet(row.code).then(function (rec) {
        if (st().sel !== row.code) return;
        o.rec = rec || null;
        paint();
      }).catch(function () {});
    }
  }

  var tick = null;
  function tickStop() { if (tick) clearInterval(tick); tick = null; }
  function tickStart() {
    tickStop();
    tick = setInterval(function () {
      var o = st();
      if (o.phase !== "gen") { tickStop(); return; }
      var box = document.querySelector(".js-ex-live");
      if (box) box.textContent = liveText();
    }, 1000);
  }

  function run() {
    var o = st();
    if (o.phase === "gen") return;
    saveDraft();
    var row = rowOf(o.sel);
    if (!row) return;
    /* the box is the deeper part he wants; empty, the whole section is the
       material. When he does paste a part, the section travels with it as
       context only, so the terms stay the book's */
    var part = String(o.draft[row.code] || "").trim();
    var section = sectionOf(row.code);
    var text = part || section;
    if (!window.Gemini || !Gemini.hasKey()) {
      o.err = tr("Add your Gemini key first.", "ضيف مفتاح Gemini الأول.");
      paint();
      return;
    }
    if (!text) {
      o.err = tr("This section is not in the book on file, so paste the part you want explained.",
                 "القسم ده مش في الكتاب الموجود، فالصق الجزء اللي عايزه يتشرح.");
      paint();
      return;
    }
    /* nothing is sent for a box that cannot hold a section: a request spent on
       three lines is a request wasted */
    if (text.length < 200) {
      o.err = tr("What is in the box is too short to explain. Paste the whole part you want.",
                 "اللي في الصندوق أقصر من إن يتشرح. الصق الجزء اللي عايزه كامل.");
      paint();
      return;
    }
    o.phase = "gen";
    o.err = "";
    o.startedAt = Date.now();
    paint();
    tickStart();

    var shipped = !!arabicOf(row.code);
    var paintStream = function (raw) {
      var host = document.getElementById("exStream");
      if (!host) return;
      var sofar = partialText(raw);
      if (!sofar) return;
      host.innerHTML = '<h3>' + A.esc(HEADS.text()) + "</h3>" +
        '<div class="ex-book" dir="rtl">' + bookHtml(sofar) + "</div>";
    };
    var ask = (Gemini.explainStream || Gemini.explain);
    ask.call(Gemini, text, { code: row.code, stmt: stmtName(row), section: part ? section : "",
      noTranslate: shipped, onProgress: paintStream }).then(function (res) {
      tickStop();
      var rec = {
        code: row.code,
        data: (res && res.data) || {},
        model: (res && res.model) || "",
        savedAt: Date.now(),
        chars: text.length,
        src: text,
        part: part,
        tokens: (res && res.run && res.run.total) || 0
      };
      o.rec = rec;
      o.phase = "done";
      o.err = "";
      var map = o.index || (o.index = {});
      map[row.code] = rec.savedAt;
      if (window.Store && Store.explainSave) {
        try {
          var w = Store.explainSave(row.code, rec);
          if (w && w.catch) w.catch(function () {});
        } catch (e) {}
        try {
          if (Store.explainIndexSet) {
            var w2 = Store.explainIndexSet(map);
            if (w2 && w2.catch) w2.catch(function () {});
          }
        } catch (e) {}
      }
      paint();
    }).catch(function (err) {
      tickStop();
      o.phase = "idle";
      var code = (err && err.code) || "";
      o.err = code === "no-key" ? tr("Add your Gemini key first.", "ضيف مفتاح Gemini الأول.")
        : code === "quota" ? tr("The Gemini quota is used up for now. Try tomorrow.", "حصة Gemini خلصت دلوقتي. جرّب بكرة.")
        : (err && err.message) ? String(err.message)
        : tr("It did not come back. Press «اشرحلي» once more.", "ماجاش. دوس «اشرحلي» كمان مرة.");
      paint();
    });
  }

  document.addEventListener("click", function (e) {
    var node = e.target.closest("[data-act]");
    if (!node) return;
    var p = node.getAttribute("data-act").split(":");
    if (p[0] !== "explain") return;
    if (p[1] === "pick") { pick(parseInt(p[2], 10)); return; }
    if (p[1] === "close") {
      saveDraft();
      var o = st();
      o.sel = "";
      o.rec = null;
      o.err = "";
      o.phase = "idle";
      paint();
      return;
    }
    if (p[1] === "run") { run(); return; }
  });

  /* a draft belongs to the item, so it survives leaving the tab and coming back */
  window.Explain = {
    state: st,
    view: function () { return A.viewExplain(); },
    pick: pick,
    run: run
  };
})();
