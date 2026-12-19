/* ==========================================================================
   APTD Prep — source library, profile/progress/notes, and the AI panel
   ========================================================================== */
(function () {
  var A = window.App, s = A.s;
  var SLOTS = ["book_ar", "book_en", "domains", "handbook", "practice"];
  var MAX_MB = 40;

  s.libTab = s.libTab || "sources";
  s.files = s.files || [];
  s.notes = s.notes || [];
  s.uploadSlot = s.uploadSlot || "book_ar";
  s.noteDraft = s.noteDraft || null;
  A.chat = A.chat || { open: false, msgs: [], busy: false };

  function mb(bytes) { return (bytes / 1048576).toFixed(bytes > 10485760 ? 0 : 1); }

  /* ------------------------------------------------------------ helpers */
  function pdfPages(buffer) {
    try {
      var text = new TextDecoder("latin1").decode(new Uint8Array(buffer));
      var re = /\/Count\s+(\d+)/g, m, max = 0;
      while ((m = re.exec(text))) {
        var n = parseInt(m[1], 10);
        if (n > max && n < 20000) max = n;
      }
      return max || null;
    } catch (e) { return null; }
  }

  function guessSlot(name) {
    var n = (name || "").toLowerCase();
    if (/domain|محور|محاور|competenc/.test(n)) return "domains";
    if (/practice|pratice|test|امتحان|براكتس/.test(n)) return "practice";
    if (/handbook|هاندبوك|sample|نموذج/.test(n)) return "handbook";
    if (/(^|[^a-z])(ar|arabic)|عرب/.test(n)) return "book_ar";
    if (/(^|[^a-z])(en|english)|انجل|إنجل/.test(n)) return "book_en";
    return s.uploadSlot;
  }

  A.loadFiles = function () {
    return Store.fileList().then(function (l) { s.files = l || []; }).catch(function () { s.files = []; });
  };
  A.loadNotes = function () {
    return Store.listNotes().then(function (l) { s.notes = l || []; }).catch(function () { s.notes = []; });
  };

  /* ------------------------------------------------------------- upload */
  /* Two titles are "the same upload" when they match after dropping the
     extension, copy markers and punctuation. This is what stops the same book
     section being added twice, which is what happened in the field. */
  function titleKey(name) {
    return String(name || "")
      .toLowerCase()
      .replace(/\.[a-z0-9]{2,5}$/i, "")
      .replace(/\s*[-_ ]?copy(\s*\(?\d+\)?)?$/i, "")
      .replace(/\s*\(\d+\)$/, "")
      .replace(/\s*[-_ ]\d{1,2}$/, "")
      .replace(/[\u0640\s\-_\.\(\)\[\]]+/g, "")
      .trim();
  }

  function nearKey(name) {
    /* looser: drops a trailing "part N" and every digit, so "book 2 - part 2"
       and "book 2" land on the same key and the uploader gets a warning */
    return titleKey(name)
      .replace(/part[\u0640\s\-_]*[0-9]+$/i, "")
      .replace(/[0-9]/g, "");
  }

  A.uploadFiles = function (fileList, slot) {
    var files = Array.prototype.slice.call(fileList || []);
    if (!files.length) return Promise.resolve({ added: [], rejected: [], near: [] });
    var chain = Promise.resolve();
    var lastId = null, lastSlot = null;
    var added = [], rejected = [], near = [];
    files.forEach(function (f) {
      chain = chain.then(function () {
        if (f.size > MAX_MB * 1048576) { A.toast(t("lib.tooBig", { mb: MAX_MB })); return; }
        return Store.fileList().catch(function () { return []; }).then(function (existing) {
          var key = titleKey(f.name);
          var same = (existing || []).filter(function (x) { return titleKey(x.name) === key; })[0];
          if (same) {
            var msg = t("lib.dup", { name: same.name, date: A.fmtDate(same.addedAt) });
            rejected.push(msg);
            A.toast(msg);
            return;
          }
          var close = (existing || []).filter(function (x) { return nearKey(x.name) === nearKey(f.name); })[0];
          if (close) near.push({ name: f.name, existing: close.name, date: A.fmtDate(close.addedAt) });
          return addOne(f, slot).then(function (r) { if (r) { added.push(r.id); if (/^book_/.test(r.slot)) { lastId = r.id; lastSlot = r.slot; } } });
        });
      });
    });
    function addOne(f, slot) {
      return (function () {
        var target = slot || guessSlot(f.name);
        var rec = { slot: target, name: f.name, size: f.size, type: f.type || "", pages: null };
        var read = (f.type === "application/pdf" || /\.pdf$/i.test(f.name))
          ? f.arrayBuffer().then(function (b) { rec.pages = pdfPages(b); })
          : Promise.resolve();
        return read.then(function () { return Store.fileAdd(rec); }).then(function (id) {
          A.toast(t("lib.added", { name: f.name }));
          return { id: id, slot: target };
        });
      })();
    }
    return chain.then(function () { return A.loadFiles(); }).then(function () {
      A.render();
      if (lastId && A.startTagging) A.startTagging(lastId);
      near.forEach(function (n) { A.toast(t("lib.near", { name: n.existing, date: n.date })); });
      return { added: added, rejected: rejected, near: near };
    });
  };

  /* ------------------------------------------------------------ library */
  A.viewLibrary = function () {
    var head = '<div class="page-head"><div><h1>' + t("lib.title") + '</h1><p>' + t("lib.sub") + "</p></div></div>" + A.genCard();
    var tabs = '<div class="seg" style="max-width:560px;margin-block-end:16px">' +
      '<button data-act="lib:tab:sources" aria-pressed="' + (s.libTab === "sources") + '">' + t("lib.sources") + "</button>" +
      '<button data-act="lib:tab:bank" aria-pressed="' + (s.libTab === "bank") + '">' + t("lib.bankTab") + "</button>" +
      ((window.OFFICIAL_BANK && window.OFFICIAL_BANK.length)
        ? '<button data-act="lib:tab:official" aria-pressed="' + (s.libTab === "official") + '">' + t("lib.official") + "</button>"
        : "") +
      '<button data-act="lib:tab:coverage" aria-pressed="' + (s.libTab === "coverage") + '">' + t("res.tab") + "</button></div>";
    if (s.libTab === "bank") return head + tabs + A.viewBank();
    if (s.libTab === "official") return head + tabs + A.viewOfficial();
    if (s.libTab === "coverage" && A.viewCoverage) return head + tabs + A.viewCoverage();

    /* Sources is one card now: pick files, generate, watch progress, retry.
       The old five slots and their banners are gone. */
    if (s.libTab === "sources" || !s.libTab) {
      var n = (A.s.bank || []).filter(function (q) { return q.src !== "sample"; }).length;
      return head + tabs +
        '<div class="card"><div class="card-title">' + t("lib.sources") + "</div>" +
        '<div class="card-sub">' + (n
          ? (s.lang === "ar" ? n + " سؤال في البنك من موادك. تلاقيهم في تبويب بنك الأسئلة." : n + " questions in your bank from your material. They are in the Question bank tab.")
          : (s.lang === "ar" ? "لسه مفيش أسئلة. اختار ملفات فوق وابدأ التوليد." : "No questions yet. Pick files above and start generating.")) + "</div></div>";
    }

    var bySlot = {};
    SLOTS.forEach(function (k) { bySlot[k] = []; });
    s.files.forEach(function (f) { (bySlot[f.slot] = bySlot[f.slot] || []).push(f); });
    var have = SLOTS.filter(function (k) { return bySlot[k].length; });
    var missing = SLOTS.filter(function (k) { return !bySlot[k].length; });
    var totalBytes = s.files.reduce(function (a, f) { return a + (f.size || 0); }, 0);
    var done = missing.length === 0;

    var banner = '<div class="card pad-lg" style="' + (done ? "border-color:var(--ok-line);background:var(--ok-soft)" : "") + '">' +
      '<div class="row-wrap" style="justify-content:space-between">' +
        "<div><div class=\"card-title\">" + t("lib.progress", { d: have.length, n: SLOTS.length }) + "</div>" +
        '<div class="card-sub">' + (done ? t("lib.completeSub") : t("lib.pending", { list: missing.map(function (k) { return t("lib.slot." + k); }).join(" · ") })) + "</div></div>" +
        (done ? '<span class="badge ok">' + A.icon("check", 13) + " " + t("lib.complete") + "</span>" : '<span class="badge warn">' + have.length + "/" + SLOTS.length + "</span>") +
      "</div>" +
      '<div class="bar ' + (done ? "ok" : "") + '" style="margin-block-start:14px"><span style="width:' + Math.round(have.length / SLOTS.length * 100) + '%"></span></div>' +
      '<div class="row-wrap" style="margin-block-start:12px;justify-content:space-between">' +
        '<div class="tiny muted">' + t("lib.kept", { n: s.files.length, mb: mb(totalBytes) }) + "</div>" +
        (s.files.length ? '<button class="btn btn-sm btn-ghost" data-act="lib:manifest">' + A.icon("upload", 13) + " " + t("lib.manifest") + "</button>" : "") +
      "</div></div>";

    var cards = SLOTS.map(function (k) {
      var list = bySlot[k] || [];
      var rows = list.length ? list.map(function (f) {
        return '<div class="lrow"><span class="fileic">' + A.icon(/pdf$/i.test(f.name) ? "book" : "upload", 15) + "</span>" +
          '<div class="grow"><div class="ttl" style="unicode-bidi:plaintext;text-align:start">' + A.esc(f.name) + "</div>" +
          '<div class="meta">' + mb(f.size) + " MB" + (f.pages ? " · " + t("lib.pages", { n: f.pages }) : "") + " · " + A.fmtDate(f.addedAt) + "</div></div>" +
          (/^book_/.test(f.slot) ? '<button class="icon-btn" data-act="lib:tag:' + f.id + '" title="' + t("res.tagThis") + '">' + A.icon("target", 15) + "</button>" : "") +
          '<button class="icon-btn" data-act="lib:del:' + f.id + '" title="' + t("common.delete") + '">' + A.icon("trash", 15) + "</button></div>";
      }).join("") : '<div class="tiny muted" style="padding-block:10px">' + t("lib.empty") + "</div>";

      return '<div class="card"><div class="row-wrap" style="justify-content:space-between">' +
        '<div class="row" style="gap:8px"><span class="card-title">' + t("lib.slot." + k) + "</span>" +
        (list.length ? '<span class="badge ok">' + t("lib.received") + "</span>" : "") + "</div>" +
        '<button class="btn btn-sm" data-act="lib:add:' + k + '">' + A.icon("plus", 14) + " " + t("lib.add") + "</button></div>" +
        '<div style="margin-block-start:8px">' + rows + "</div>" +
        '<input type="file" class="hide" multiple data-file="lib" data-slot="' + k + '" id="file-' + k + '"></div>';
    }).join("");

    return head + tabs + '<div class="stack" style="gap:12px">' + banner +
      '<div class="card" style="background:var(--surface-2)"><div class="small muted">' + t("lib.dropHint") + "</div></div>" +
      cards + "</div>";
  };

  /* ------------------------------------------------- official samples */
  A.viewOfficial = function () {
    var bank = window.OFFICIAL_BANK || [];
    var items = bank.map(function (q) {
      var opts = q.options.map(function (o, i) {
        var cls = "opt-line" + (i === q.answer ? " is-answer" : "");
        return '<div class="' + cls + '"><span class="mk">' + "ABCD"[i] + '</span><span class="tx" dir="' + A.dirOf(o) + '">' + A.esc(o) + "</span></div>";
      }).join("");
      return '<details class="review-item"><summary>' +
        '<span class="badge neutral">' + q.n + "</span>" +
        '<span style="flex:1 1 auto;min-width:0"><span class="small" dir="ltr" style="font-weight:650;display:block;text-align:start">' + A.esc(q.stem) + "</span>" +
        '<span class="row" style="gap:6px;margin-block-start:2px"><span class="badge neutral code-chip">' + q.stmt +
        '<span class="code-alt">' + q.dco + '</span></span><span class="tiny muted">' + Engine.capName(q.dco.split(".").slice(0, 2).join(".")) + "</span></span></span>" +
        '<span class="badge ok tiny">' + "ABCD"[q.answer] + "</span></summary>" +
        '<div class="review-body">' + opts +
        '<details class="atd-ref"><summary class="tiny muted">' + t("exam.atdRef") + "</summary>" +
        '<div class="tiny muted" dir="ltr" style="text-align:start;margin-block-start:4px">' + A.esc(q.ref) + "</div></details>" +
        A.keysBlock(q.keys) +
        A.tipBlock(q.tip) +
        (q.concept ? '<div class="fb-idea"><div class="fb-idea-label">' + t("exam.idea") + '</div><span dir="ltr">' + A.esc(q.concept) + "</span></div>" : "") +
        (A.deepButton ? A.deepButton(q) : "") +
        (q.note ? '<div class="tiny muted" dir="ltr" style="text-align:start">' + A.esc(q.note) + "</div>" : "") +
        "</div></details>";
    }).join("");

    return '<div class="card" style="background:var(--surface-2)"><div class="small muted">' + t("lib.officialSub") + "</div></div>" +
      '<div class="stack" style="gap:10px;margin-block-start:12px">' + items + "</div>";
  };

  /* ------------------------------------------------------------ profile */
  function readiness(results) {
    var byCap = {};
    (results || []).forEach(function (r) {
      (r.answers || []).forEach(function (a) {
        var b = byCap[a.cap] || (byCap[a.cap] = { t: 0, c: 0 });
        b.t++; if (a.ok) b.c++;
      });
    });
    var sum = 0;
    Engine.ALL_CAPS.forEach(function (cap) {
      var b = byCap[cap];
      if (!b || !b.t) return;
      sum += (b.c / b.t) * Math.min(1, b.t / 12);
    });
    return { pct: Math.round(sum / Engine.ALL_CAPS.length * 100), byCap: byCap };
  }

  A.viewProfile = function () {
    var r = readiness(s.results);
    var days = "";
    if (s.target) {
      var d = Math.ceil((new Date(s.target).getTime() - Date.now()) / 86400000);
      if (d >= 0) days = '<span class="badge neutral">' + t("profile.daysLeft", { n: d }) + "</span>";
    }
    var cov = Engine.ALL_CAPS.map(function (cap) {
      var b = r.byCap[cap] || { t: 0, c: 0 };
      var depth = Math.min(100, Math.round(b.t / 12 * 100));
      var acc = b.t ? Math.round(b.c / b.t * 100) : 0;
      return '<div class="bar-row"><span class="lbl small"><span class="mono tiny muted">' + cap + "</span> " + Engine.capName(cap) + "</span>" +
        '<span class="val num">' + b.t + " · " + (b.t ? acc + "%" : "—") + "</span>" +
        '<div class="bar ' + Engine.domainColor(Engine.domainOf(cap)) + '"><span style="width:' + depth + '%"></span></div></div>';
    }).join("");

    var noteRows = s.notes.length ? s.notes.map(function (n) {
      return '<div class="note"><div class="row-wrap" style="justify-content:space-between">' +
        '<div style="font-weight:700;font-size:13.5px">' + A.esc(n.title || t("profile.notes")) + "</div>" +
        '<button class="icon-btn" data-act="note:del:' + n.id + '">' + A.icon("trash", 14) + "</button></div>" +
        '<div class="small" style="white-space:pre-wrap;margin-block-start:4px">' + A.esc(n.body) + "</div>" +
        '<div class="tiny muted" style="margin-block-start:6px">' + A.fmtDate(n.updatedAt) + "</div></div>";
    }).join("") : '<div class="tiny muted">' + t("profile.noNotes") + "</div>";

    return '<div class="page-head"><div><h1>' + t("profile.title") + "</h1></div>" +
        '<button class="btn btn-sm btn-ghost" data-act="nav:settings">' + t("nav.settings") + "</button></div>" +
      '<div class="stack">' +
        '<div class="card pad-lg"><div class="score-hero">' +
          '<div class="ring" style="--p:' + r.pct + ';--ring-color:var(--brand)"><div class="ring-in"><b>' + r.pct + "%</b><small>" + t("profile.progress") + "</small></div></div>" +
          '<div style="flex:1 1 220px;min-width:0">' +
            '<div class="row-wrap"><span class="avatar" style="width:36px;height:36px;font-size:14px">' + A.esc((s.user.name || "?").charAt(0)) + "</span>" +
            '<div><div style="font-weight:750;font-size:16px">' + A.esc(s.user.name) + "</div>" +
            '<div class="tiny muted">' + A.esc(s.user.login) + "</div></div>" + days + "</div>" +
            '<div class="small muted" style="margin-block-start:10px;max-width:44ch">' + t("profile.readinessSub") + "</div>" +
            '<div class="row-wrap" style="margin-block-start:12px">' +
              '<div class="field" style="max-width:190px"><label for="p-target">' + t("profile.target") + "</label>" +
              '<input class="input" type="date" id="p-target" data-bind="target" value="' + (s.target || "") + '"></div>' +
            "</div>" +
          "</div></div></div>" +

        (function () {
          var cov = Engine.coverage(s.results);
          var chips = cov.untouched.slice(0, 12).map(function (c) {
            return '<span class="chip" dir="ltr" style="cursor:default">' + TAXONOMY.digit(c) +
              '<span class="code-alt">' + TAXONOMY.letter(c) + "</span></span>";
          }).join("");
          return '<div class="card"><div class="row-wrap" style="justify-content:space-between">' +
            '<div class="card-title">' + t("profile.tested", { n: cov.tested.length, t: cov.total }) + "</div>" +
            '<span class="badge ' + (cov.pct > 60 ? "ok" : "warn") + '">' + cov.pct + "%</span></div>" +
            '<div class="bar" style="margin-block-start:12px"><span style="width:' + cov.pct + '%"></span></div>' +
            (cov.untouched.length
              ? '<div class="section-label" style="margin-block-start:14px">' + t("profile.untouched") + "</div>" +
                '<div class="row-wrap" style="gap:6px;margin-block-start:8px">' + chips +
                (cov.untouched.length > 12 ? '<span class="tiny muted">+' + (cov.untouched.length - 12) + "</span>" : "") + "</div>"
              : '<div class="small" style="color:var(--ok);margin-block-start:10px">' + t("profile.allCovered") + "</div>") +
            "</div>";
        })() +
        '<div class="card"><div class="card-title">' + t("profile.coverage") + "</div>" +
          '<div class="card-sub">' + t("profile.answered") + "</div>" +
          '<div class="stack" style="gap:10px;margin-block-start:14px">' + cov + "</div></div>" +

        '<div class="card"><div class="card-title">' + t("profile.notes") + "</div>" +
          '<form class="stack" style="margin-block-start:12px" data-form="note">' +
            '<input class="input" name="title" placeholder="' + t("profile.noteTitle") + '" value="' + A.esc((s.noteDraft && s.noteDraft.title) || "") + '">' +
            '<textarea class="input" name="body" placeholder="' + t("profile.notePh") + '" style="min-height:90px;direction:inherit;font-family:inherit;font-size:14px">' + A.esc((s.noteDraft && s.noteDraft.body) || "") + "</textarea>" +
            '<button class="btn" type="submit">' + t("profile.saveNote") + "</button>" +
          "</form>" +
          '<div class="divider"></div><div class="stack" style="gap:10px">' + noteRows + "</div></div>" +
      "</div>";
  };

  /* --------------------------------------------------------------- chat */
  function currentQuestion() {
    if (s.view === "exam" && s.exam && s.exam.questions) return s.exam.questions[s.exam.idx];
    return null;
  }

  function localAnswer(text) {
    var q = currentQuestion();
    var low = (text || "").toLowerCase();
    var wantsWhy = /why|wrong|explain|شرح|ليه|لماذا|غلط/.test(low) || /شرح|ليه|غلط/.test(text || "");
    var wantsStudy = /study|recommend|revise|اذاكر|أذاكر|ترشيح|ذاكر/.test(low) || /ذاكر|ترشيح/.test(text || "");

    if (wantsWhy && q) {
      var picked = s.exam.answers[s.exam.idx];
      var out = "**" + q.stem + "**\n\n";
      out += "**" + "ABCD"[q.answer] + " — " + q.options[q.answer] + "** — " + q.why[q.answer] + "\n\n";
      if (picked != null && picked !== q.answer) {
        out += "**" + "ABCD"[picked] + " — " + q.options[picked] + "** — " + q.why[picked] + "\n\n";
      }
      out += "_" + q.ref + (q.page != null ? ", p. " + q.page : "") + "_";
      return out;
    }
    if (wantsStudy) {
      var recs = Engine.recommendations(s.results || []);
      if (!recs.priorities.length) return t("recommend.noneSub");
      return recs.priorities.slice(0, 3).map(function (p) {
        return "• **" + Engine.capName(p.cap) + "** (" + p.cap + ") — " + t("recommend.need", { m: p.wrong, t: p.seen }) +
          (p.topRef ? "\n  " + t("recommend.ref", { ref: p.topRef }) : "");
      }).join("\n");
    }
    if (q) return t("chat.offline") + "\n\n" + localAnswer(t("chat.explain"));
    return t("chat.offline");
  }

  function mdLite(str) {
    return A.esc(str)
      .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
      .replace(/_(.+?)_/g, "<i>$1</i>")
      .replace(/\n/g, "<br>");
  }

  /* The assistant answers with the key already set in Settings, and it says so
     plainly when there is none instead of pretending to answer. */
  A.askAi = function (text) {
    if (!text || !text.trim()) return Promise.resolve("");
    var q = currentQuestion();
    A.chat.msgs.push({ role: "user", text: text });
    if (!window.Gemini || !Gemini.hasKey()) {
      A.chat.msgs.push({ role: "assistant", text: t("chat.noKey") });
      A.render();
      return Promise.resolve("");
    }
    A.chat.busy = true;
    A.render();
    var lang = (s && s.lang) === "ar" ? "Arabic" : "English";
    var lines = [
      "You are the study assistant inside an APTD exam-practice site. Answer in " + lang + ".",
      "Be short and practical: two to five sentences, no preamble, no lists longer than four lines.",
      "Use the association's own terms. Never invent a statement code you were not given."
    ];
    if (q) {
      lines.push("The question on screen now:");
      lines.push("Stem: " + q.stem);
      lines.push("Options: " + (q.options || []).map(function (o, k) { return "ABCD"[k] + ") " + o; }).join(" | "));
      if (typeof q.answer === "number" && q.options) lines.push("Correct: " + "ABCD"[q.answer] + ") " + q.options[q.answer]);
      if (q.concept) lines.push("The idea: " + q.concept);
      if (q.stmt) lines.push("Statement code: " + q.stmt);
    }
    lines.push("What the person asked: " + text);
    return Gemini.ask(lines.join("\n")).then(function (txt) {
      A.chat.msgs.push({ role: "assistant", text: txt || t("chat.offline") });
      A.chat.busy = false;
      A.render();
      return txt;
    }).catch(function (err) {
      A.chat.msgs.push({ role: "assistant", text: t("chat.failed", { x: (err && err.message) || "" }) });
      A.chat.busy = false;
      A.render();
      return "";
    });
  };

  A.chatHtml = function () {
    var open = A.chat.open;
    var body = A.chat.msgs.length
      ? A.chat.msgs.map(function (m) {
        return '<div class="chat-msg ' + m.role + '"><div class="bubble">' + mdLite(m.text) + "</div></div>";
      }).join("")
      : '<div class="chat-empty"><div class="ic">' + A.icon("spark", 18) + "</div><p>" + t("chat.offline") + "</p></div>";
    if (A.chat.busy) body += '<div class="chat-msg assistant"><div class="bubble muted">' + t("chat.thinking") + "</div></div>";

    return '<button class="chat-fab' + (open ? " is-open" : "") + '" data-act="chat:toggle" aria-label="' + t("chat.title") + '">' +
        A.icon(open ? "x" : "spark", 22) + "</button>" +
      '<aside class="chat-panel' + (open ? " is-open" : "") + '" aria-hidden="' + (!open) + '">' +
        '<div class="chat-head"><div class="row" style="gap:8px"><span class="chat-dot"></span><b>' + t("chat.title") + "</b></div>" +
        '<button class="icon-btn" data-act="chat:toggle">' + A.icon("x", 16) + "</button></div>" +
        '<div class="chat-body" id="chatBody">' + body + "</div>" +
        '<div class="chat-chips">' +
          '<button class="chip" data-act="chat:chip:explain">' + t("chat.explain") + "</button>" +
          '<button class="chip" data-act="chat:chip:wrong">' + t("chat.whyWrong") + "</button>" +
          '<button class="chip" data-act="chat:chip:study">' + t("chat.whatStudy") + "</button>" +
          '<button class="chip" data-act="chat:copy">' + t("chat.copyPrompt") + "</button>" +
        "</div>" +
        (window.Gemini && Gemini.hasKey()
          ? '<form class="chat-form" data-form="chat">' +
              '<input class="input" name="msg" placeholder="' + t("chat.placeholder") + '" autocomplete="off">' +
              '<button class="btn btn-primary" type="submit">' + t("chat.send") + "</button>" +
            "</form>"
          : '<div class="chat-nokey"><p class="tiny">' + t("chat.noKey") + "</p>" +
            /* the key card is on «حسابي» for everyone, owner and member alike,
               so the prompt always goes there and never depends on a role */
            '<button class="btn btn-sm" data-act="nav:account">' + t("chat.addKey") + "</button></div>") +
      "</aside>";
  };

  A.buildPrompt = function (text) {
    var q = currentQuestion();
    var lines = [];
    lines.push("You are helping me prepare for the APTD (Associate Professional in Talent Development) exam.");
    lines.push("Answer in " + (s.lang === "ar" ? "Arabic" : "English") + ", briefly, and ground it in the ATD Talent Development Capability Model.");
    if (q) {
      lines.push("");
      lines.push("Question: " + q.stem);
      q.options.forEach(function (o, i) { lines.push("ABCD"[i] + ". " + o); });
      lines.push("Correct answer: " + "ABCD"[q.answer] + ". " + q.options[q.answer]);
      lines.push("Why: " + q.why[q.answer]);
      lines.push("Statement: " + (window.TAXONOMY ? TAXONOMY.label(q.stmt, "en") : q.cap));
    }
    if (text) { lines.push(""); lines.push("My question: " + text); }
    return lines.join("\n");
  };

  /* ------------------------------------------------------------ actions */
  document.addEventListener("submit", function (e) {
    var form = e.target.closest("form[data-form]");
    if (!form) return;
    var kind = form.getAttribute("data-form");
    if (kind === "chat") {
      e.preventDefault();
      var input = form.querySelector('input[name="msg"]');
      var val = input ? input.value : "";
      input.value = "";
      A.askAi(val);
      return;
    }
    if (kind === "note") {
      e.preventDefault();
      var fd = new FormData(form);
      var body = (fd.get("body") || "").toString().trim();
      if (!body) return;
      Store.saveNote({ id: (s.noteDraft && s.noteDraft.id) || null, title: (fd.get("title") || "").toString().trim(), body: body })
        .then(function () { s.noteDraft = null; return A.loadNotes(); })
        .then(function () { A.toast(t("settings.saved")); A.render(); });
      return;
    }
  });

  document.addEventListener("change", function (e) {
    var slot = e.target.getAttribute && e.target.getAttribute("data-file");
    if (slot === "lib") {
      var files = e.target.files;
      var target = e.target.getAttribute("data-slot");
      A.uploadFiles(files, target);
      e.target.value = "";
      return;
    }
    var bind = e.target.getAttribute && e.target.getAttribute("data-bind");
    if (bind === "target") {
      s.target = e.target.value;
      Store.setTarget(s.target).then(function () { A.toast(t("settings.saved")); A.render(); });
    }
  });

  document.addEventListener("click", function (e) {
    var node = e.target.closest("[data-act]");
    if (!node) return;
    var p = node.getAttribute("data-act").split(":");

    if (p[0] === "lib") {
      if (p[1] === "tab") { s.libTab = p[2]; A.render(); return; }
      if (p[1] === "add") {
        var inp = document.getElementById("file-" + p[2]);
        if (inp) inp.click();
        return;
      }
      if (p[1] === "del") {
        A.confirm({
          title: t("lib.deleteTitle"), body: t("lib.deleteBody"), ok: t("common.delete"), danger: true,
          onOk: function () { Store.fileDelete(parseInt(p[2], 10)).then(A.loadFiles).then(function () { A.render(); }); }
        });
        return;
      }
      if (p[1] === "manifest") {
        var data = JSON.stringify({ generated: new Date().toISOString(), files: s.files.map(function (f) {
          return { slot: f.slot, name: f.name, size: f.size, pages: f.pages, addedAt: f.addedAt };
        }) }, null, 2);
        var blob = new Blob([data], { type: "application/json" });
        var a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "aptd-source-files.json";
        a.click();
        return;
      }
      return;
    }

    if (p[0] === "note") {
      if (p[1] === "del") {
        Store.deleteNote(p[2]).then(A.loadNotes).then(function () { A.render(); });
        return;
      }
      return;
    }

    if (p[0] === "chat") {
      if (p[1] === "toggle") { A.chat.open = !A.chat.open; A.render(); return; }
      if (p[1] === "chip") {
        var map = { explain: t("chat.explain"), wrong: t("chat.whyWrong"), study: t("chat.whatStudy") };
        A.askAi(map[p[2]] || "");
        return;
      }
      if (p[1] === "copy") {
        var txt = A.buildPrompt(A.chat.msgs.filter(function (m) { return m.role === "user"; }).slice(-1)[0] || "");
        if (navigator.clipboard) navigator.clipboard.writeText(txt);
        A.toast(t("chat.copied"));
        return;
      }
      return;
    }
  });
})();
