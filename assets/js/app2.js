/* ==========================================================================
   APTD Prep — app views: exam runner, results, review, recommendations,
   question bank, settings, and the event dispatcher.
   ========================================================================== */
(function () {
  var A = window.App;
  var s = A.s;

  /* ============================== EXAM ============================== */
  A.startExam = function (over) {
    var o = A.s.opts;
    A.s.qLang = null;          /* the builder choice is the default; the switch is the override */
    var preview = Store.isDemo();     /* sample items only ever run as a preview */
    var exam = Engine.buildExam(A.s.bank, {
      lang: o.lang, domains: o.domains, caps: o.caps, count: o.count, allowSample: preview
    });
    if (!exam.questions.length) { A.toast(t("builder.nothingYet")); return; }
    A.s.exam = {
      questions: exam.questions, answers: [], idx: 0, checked: {}, flags: {},
      mock: !!(over && over.mock),
      startedAt: Date.now(), durationSec: o.duration * 60, mode: o.mode, lang: o.lang,
      domains: o.domains.slice(), caps: o.caps.slice()
    };
    if (over && over.cap) {
      /* practice one topic */
      var pool = A.s.bank.filter(function (q) { return q.cap === over.cap && (o.lang === "mixed" || q.lang === o.lang); });
      var built = Engine.buildExam(pool, { lang: o.lang, domains: Engine.DOMAINS.map(function (d) { return d.id; }), caps: [over.cap], count: Math.min(10, pool.length) });
      if (built.questions.length) A.s.exam.questions = built.questions;
    }
    Store.saveExamState(A.s.exam);
    A.go("exam");
  };

  A.startMock = function () {
    var o = A.s.opts;
    o.count = 115; o.duration = 120; o.mode = "end";
    o.domains = Engine.DOMAINS.map(function (d) { return d.id; });
    o.caps = Engine.ALL_CAPS.slice();
    A.startExam({ mock: true });
  };

  /* the language the questions are shown in right now: the override if the
     person used the switch, otherwise whatever each item shipped as */
  A.qLangNow = function (item) {
    return A.s.qLang || (item && item.lang) || A.s.lang;
  };

  A.qLangSwitch = function (active) {
    var on = active || "en";
    return '<div class="qlang" role="group" aria-label="' + t("exam.qlang") + '">' +
      '<span class="qlang-lbl">' + t("exam.qlang") + "</span>" +
      '<button data-act="qlang:set:ar" aria-pressed="' + (on === "ar") + '">ع</button>' +
      '<button data-act="qlang:set:en" aria-pressed="' + (on === "en") + '">EN</button></div>';
  };

  A.setQLang = function (lang) {
    A.s.qLang = lang;
    var missing = 0;
    if (A.s.view === "exam" && A.s.exam) {
      missing = Engine.setExamLang(A.s.exam, lang, A.s.bank).length;
      Store.saveExamState(A.s.exam);
    }
    A.render();
    if (missing) A.toast(t("exam.noVariantN." + lang, { n: missing }));
  };

  /* ---------------------------------------------------------------- flip all
     One click on the AR/EN switch flips the whole site, including the words of
     the exam and the review: stem, every option, his own answer, the correct
     answer and the four why lines. Anything already translated is reused from
     the device, so flipping back costs nothing and never calls the model twice. */
  A.flipContent = function (lang) {
    if (!lang) return Promise.resolve({ done: 0, missing: 0 });
    var st = A.s.exam;
    var open = A.s.openResult;
    var jobs = [];       /* {get, put, label} one per question to convert */

    if (st && st.questions && st.questions.length) {
      st.flip = { done: 0, total: st.questions.length, running: true };
      st.questions.forEach(function (q) {
        if ((q.lang || A.s.lang) === lang) return;
        var cached = (q.versions && q.versions[lang]) || (q.id ? Bank.version(q.id, lang) : null);
        if (cached) {
          q.versions = q.versions || {};
          q.versions[lang] = cached;
          A.applyVersion(st, q, lang);
          st.flip.done++;
          return;
        }
        jobs.push({
          q: q,
          src: { stem: q.stem, options: q.options, why: q.why, concept: q.concept, keys: q.keys, tip: q.tip },
          put: function (v) {
            q.versions = q.versions || {};
            q.versions[lang] = v;
            if (q.id) Bank.saveVersion(q.id, lang, v);
            A.applyVersion(st, q, lang);
          }
        });
      });
    }

    /* the review rows of a finished exam are their own copies of the words */
    var rows = (open && open.answers) || [];
    rows.forEach(function (a) {
      var nowLang = a.lang;
      if (nowLang === lang) return;
      var cachedRow = (a.versions && a.versions[lang]) || (a.pair ? Bank.version(a.pair, lang) : null);
      if (cachedRow) {
        a.versions = a.versions || {};
        a.versions[lang] = cachedRow;
        return;
      }
      jobs.push({
        row: a,
        src: { stem: a.stem, options: a.opts, why: a.whys, concept: a.concept, keys: a.keys, tip: a.tip },
        put: function (v) {
          a.versions = a.versions || {};
          a.versions[lang] = v;
          if (a.pair) Bank.saveVersion(a.pair, lang, v);
        }
      });
    });

    A.s.qLang = lang;
    /* the exam's own notice was written once, so it carries both languages */
    if (st && st.noticeBoth && st.noticeBoth[lang]) st.notice = st.noticeBoth[lang];
    var missing = 0, done = 0;

    function finish() {
      if (st) { st.flip = { done: st.flip ? st.flip.done : done, total: (st.questions || []).length, running: false }; Store.saveExamState(st); }
      A.render();
      if (missing) A.toast(t("exam.noVariantN." + lang, { n: missing }));
      return { done: done, missing: missing };
    }

    if (!jobs.length) return Promise.resolve(finish());
    if (!window.Gemini || !Gemini.hasKey()) { missing = jobs.length; return Promise.resolve(finish()); }

    var i = 0;
    function step() {
      if (i >= jobs.length) return Promise.resolve(finish());
      var job = jobs[i++];
      if (st && st.flip) { st.flip.done++; A.render(); }
      return Gemini.translate(job.src, lang).then(function (v) {
        job.put(v);
        done++;
        return step();
      }).catch(function () {
        missing++;
        return step();
      });
    }
    return step();
  };

  /* one review row, in the language the person is reading the exam in */
  A.reviewAnswer = function (a) {
    var want = A.s.qLang;
    if (!want || want === a.lang) return a;
    var out = {};
    for (var k in a) if (Object.prototype.hasOwnProperty.call(a, k)) out[k] = a[k];
    var other = (a.versions && a.versions[want]) || (Engine.variantMap(A.s.bank)[a.pair] || {})[want];
    if (!other || !a.oids) { out.noVariant = true; out.wantLang = want; return out; }
    var canon = Engine.canonicalOids(other);
    var slots = a.oids.map(function (o) { return canon.indexOf(o); });
    if (slots.some(function (i) { return i < 0; })) { out.noVariant = true; out.wantLang = want; return out; }
    out.lang = other.lang;
    out.stem = other.stem;
    out.opts = slots.map(function (i) { return other.options[i]; });
    out.whys = slots.map(function (i) { return (other.why && other.why[i]) || ""; });
    out.keys = other.keys || null;
    out.tip = other.tip || null;
    out.concept = other.concept || a.concept;
    out.correct = slots.indexOf(other.answer);
    out.ok = out.chosen != null && out.chosen === out.correct;
    return out;
  };

  /* the areas the person ticked that have no question from their own sources */
  A.missingAreas = function (o) {
    var have = {};
    (A.s.bank || []).forEach(function (q) {
      if (q.src === "sample" || !q.sourceId) return;
      if (o.lang !== "mixed" && q.lang !== o.lang) return;
      have[q.cap] = (have[q.cap] || 0) + 1;
    });
    var empty = o.caps.filter(function (c) { return !have[c]; });
    var total = o.caps.reduce(function (n, c) { return n + (have[c] || 0); }, 0);
    return { empty: empty, total: total, caps: o.caps.slice() };
  };

  A.elapsed = function () {
    var st = A.s.exam;
    if (!st) return 0;
    return Math.max(0, Math.round((Date.now() - st.startedAt) / 1000));
  };

  A.remaining = function () {
    var st = A.s.exam;
    if (!st) return 0;
    if (st.noTimer) return 999999;      /* the timer is an optional toggle, off by default */
    return Math.max(0, st.durationSec - Math.round((Date.now() - st.startedAt) / 1000));
  };

  A.viewExam = function () {
    var st = A.s.exam;
    if (!st || !st.questions || !st.questions.length) { A.s.view = "builder"; return A.viewBuilder(); }
    var q = st.questions[st.idx];
    var checked = st.mode === "immediate" && st.checked[st.idx];
    var picked = st.answers[st.idx];

    var opts = q.options.map(function (text, i) {
      var cls = "opt", sel = picked === i;
      if (checked) {
        if (i === q.answer) cls += " correct";
        else if (sel) cls += " wrong";
        else cls += " dim";
      }
      return '<button class="' + cls + '" data-act="exam:pick:' + i + '" aria-pressed="' + sel + '"' + (checked ? " disabled" : "") + ">" +
        '<span class="k">' + "ABCD"[i] + '</span><span class="tx" dir="' + A.dirOf(text) + '">' + A.esc(text) + "</span></button>";
    }).join("");

    var fb = "";
    if (checked) {
      var ok = picked === q.answer;
      var others = [0, 1, 2, 3].filter(function (i) { return i !== q.answer && i !== picked; });
      function sec(label, text) {
        if (!text) return "";
        return '<div class="fb-why"><b>' + label + ":</b> " + '<span dir="' + A.dirOf(text) + '">' + A.esc(text) + "</span></div>";
      }
      fb = '<div class="fb ' + (ok ? "ok" : "bad") + '">' +
        '<div class="fb-head">' + A.icon(ok ? "check" : "x", 18) + (ok ? t("exam.correct") : t("exam.incorrect")) + "</div>" +
        (picked != null && !ok ? sec(t("exam.whyYours", { x: "ABCD"[picked] }), q.why[picked]) : "") +
        sec(t("exam.whyRight", { x: "ABCD"[q.answer] }), q.why[q.answer]) +
        (others.length ? '<div class="fb-why"><b>' + t("exam.others") + ":</b>" +
          others.map(function (i) {
            return '<div class="fb-other"><span class="k">' + "ABCD"[i] + '</span><span dir="' + A.dirOf(q.why[i] || "") + '"><b dir="' + A.dirOf(q.options[i] || "") + '">' + A.esc(q.options[i]) + "</b> " + A.esc(q.why[i]) + "</span></div>";
          }).join("") + "</div>" : "") +
        (q.concept ? '<div class="fb-idea"><div class="fb-idea-label">' + t("exam.idea") + '</div><span dir="' + A.dirOf(q.concept) + '">' + A.esc(q.concept) + "</span></div>" : "") +
        A.stmtLine(q.stmt, "exam.stmt") +
        A.keysBlock(q.keys) +
        A.tipBlock(q.tip) +
        (A.deepButton ? A.deepButton(q) : "") +
        "</div>";
    }

    var dots = st.questions.map(function (qq, i) {
      var cls = "dot";
      if (st.answers[i] != null) cls += " answered";
      if (st.mode === "immediate" && st.checked[i]) cls += st.answers[i] === qq.answer ? " correct" : " wrong";
      if (st.flags && st.flags[i]) cls += " flagged";
      if (i === st.idx) cls += " current";
      return '<button class="' + cls + '" data-act="exam:goto:' + i + '">' + (i + 1) + "</button>";
    }).join("");

    var answered = A.countAnswered();
    var primary = st.mode === "immediate" && !checked
      ? '<button class="btn btn-primary" data-act="exam:check"' + (picked == null ? " disabled" : "") + ">" + t("exam.check") + "</button>"
      : (st.idx < st.questions.length - 1
        ? '<button class="btn btn-primary" data-act="exam:next">' + t("exam.next") + " " + A.icon("right") + "</button>"
        : '<button class="btn btn-primary" data-act="exam:finish">' + t("exam.finish") + "</button>");

    return '<div class="exam-grid"><div class="exam-main"><div class="exam-top">' +
        '<div><div class="card-title">' + t("exam.question", { i: st.idx + 1, n: st.questions.length }) + "</div>" +
        '<div class="card-sub">' + t("exam.answered", { a: answered, n: st.questions.length }) + "</div></div>" +
        '<div class="spacer"></div>' +
        ('<span class="only-mobile"><span class="timer js-timer">' + A.icon("clock", 15) +
          '<span class="js-timer-text">' + Engine.fmtClock(st.noTimer ? A.elapsed() : A.remaining()) + "</span></span></span>") +
        A.qLangSwitch(A.qLangNow(q)) +
        '<button class="btn btn-sm btn-ghost" data-act="exam:translate"' + (st.translating ? " disabled" : "") + ">" +
          (st.translating
            ? '<span class="spin"></span> ' + t("exam.translating")
            : (A.qLangNow(q) === "ar" ? "Translate to English" : "ترجم للعربي")) + "</button>" +
        '<button class="btn btn-sm btn-ghost" data-act="exam:exit">' + t("exam.exit") + "</button>" +
      "</div>" +
      '<div class="bar only-mobile" style="margin-block-end:16px"><span style="width:' + Math.round((st.idx + 1) / st.questions.length * 100) + '%"></span></div>' +
      (st.timeNote ? '<div class="exam-notice">' + A.esc(st.timeNote) + "</div>" : "") +
      (st.timeUp
        ? '<div class="exam-notice" style="display:flex;flex-wrap:wrap;gap:10px;align-items:center">' +
            '<span>' + A.esc(t("exam.timeUpChoice")) + "</span>" +
            '<button class="btn btn-sm btn-primary" data-act="exam:submitnow">' + A.esc(t("exam.submitNow")) + "</button>" +
            '<button class="btn btn-sm" data-act="exam:keepgoing">' + A.esc(t("exam.keepGoing")) + "</button>" +
          "</div>"
        : "") +
      (st.notice ? '<div class="exam-notice">' + A.esc(st.notice) + "</div>" : "") +
      (st.translateErr ? '<div class="exam-notice">' + A.esc(st.translateErr) + "</div>" : "") +
      '<div class="card pad-lg">' +
        '<div class="qmeta"><span class="badge ' + Engine.domainColor(q.domain) + '">' + Engine.domainName(q.domain) + "</span>" +
          A.codeChip(q.stmt || q.cap) +
          '<span class="badge neutral">' + Engine.capName(q.cap) + "</span>" +
          (q.sourceName ? '<span class="badge neutral tiny" title="' + A.esc(q.sourceName) + '">' + A.icon("book", 11) + " " + t("exam.from") + ": " + A.esc(q.sourceName) + "</span>" : "") +
          (q.noVariant ? '<span class="badge warn tiny">' + A.icon("minus", 11) + " " + t("exam.noVariant." + q.wantLang) + "</span>" : "") +
          '<span style="flex:1 1 auto"></span>' +
          '<button class="btn btn-sm only-mobile ' + (st.flags && st.flags[st.idx] ? "btn-flag-on" : "btn-ghost") + '" data-act="exam:flag">' +
          A.icon("target", 13) + " " + (st.flags && st.flags[st.idx] ? t("exam.flagged") : t("exam.flag")) + "</button></div>" +
        '<div class="qstem" dir="' + A.dirOf(q.stem) + '">' + A.esc(q.stem) + "</div>" +
        '<div class="opts">' + opts + "</div>" + fb +
        '<div class="row" style="margin-block-start:16px;justify-content:space-between">' +
          '<button class="btn" data-act="exam:prev"' + (st.idx === 0 ? " disabled" : "") + ">" + A.icon("left") + " " + t("exam.prev") + "</button>" +
          '<div class="row" style="gap:8px">' +
            (st.mode === "end" ? '<button class="btn btn-sm btn-ghost" data-act="exam:finish">' + t("exam.finish") + "</button>" : "") +
            primary +
          "</div>" +
        "</div>" +
      "</div>" +
      "</div>" +   /* /.exam-main */
      '<aside class="exam-side">' +
      ('<div class="card only-desktop">' +
        '<div class="section-label">' + (st.noTimer ? t("exam.timeElapsed") : t("exam.timeLeft")) + "</div>" +
        '<div class="timer js-timer" style="margin-block-start:8px;font-size:20px;padding:10px 16px">' + A.icon("clock", 17) +
        '<span class="js-timer-text">' + Engine.fmtClock(st.noTimer ? A.elapsed() : A.remaining()) + "</span></div>" +
        '<div class="bar" style="margin-block-start:14px"><span style="width:' + Math.round((st.idx + 1) / st.questions.length * 100) + '%"></span></div>' +
        '<div class="tiny muted" style="margin-block-start:8px">' + t("exam.question", { i: st.idx + 1, n: st.questions.length }) + "</div>" +
      "</div>") +
      '<div class="card"><div class="row-wrap" style="justify-content:space-between">' +
        '<div class="section-label">' + t("exam.palette") + "</div>" +
        '<div class="tiny muted">' + t("exam.legend", {
          a: answered, f: Object.keys(st.flags || {}).filter(function (k) { return st.flags[k]; }).length,
          l: st.questions.length - answered
        }) + "</div></div>" +
        '<div class="dots">' + dots + "</div></div>" +
      '<div class="card only-desktop"><button class="btn btn-block ' + (st.flags && st.flags[st.idx] ? "btn-flag-on" : "") + '" data-act="exam:flag">' +
      A.icon("target", 14) + " " + (st.flags && st.flags[st.idx] ? t("exam.flagged") : t("exam.flag")) + "</button>" +
      '<button class="btn btn-primary btn-block" style="margin-block-start:8px" data-act="exam:finish">' +
      A.icon("check", 14) + " " + t("exam.finish") + "</button></div>" +
      '<div class="only-mobile"><div class="card"><button class="btn btn-block" data-act="exam:finish">' +
      A.icon("check", 14) + " " + t("exam.finish") + "</button></div></div>" +
      "</aside></div>";
  };

  /* ---------------------------------------------------------------- translate
     Swapping one item into the other language on the spot. The answer index,
     the option order and the scoring never move: only the words change, and
     the result is cached on the item so it is never paid for twice. */
  A.applyVersion = function (st, q, lang) {
    var v = q.versions && q.versions[lang];
    if (!v) return false;
    q.versions[q.lang] = q.versions[q.lang] || {
      stem: q.stem, options: (q.options || []).slice(), why: (q.why || []).slice(),
      concept: q.concept, keys: (q.keys || []).slice(), tip: q.tip
    };
    q.stem = v.stem;
    q.options = v.options.slice();
    q.why = v.why.slice();
    q.concept = v.concept;
    q.keys = (v.keys || []).slice();
    if (v.tip) q.tip = v.tip;     /* the tip is part of the item, not chrome */
    q.lang = lang;
    q.noVariant = false;
    return true;
  };

  A.translateCurrent = function () {
    var st = A.s.exam;
    if (!st || !st.questions || !st.questions.length) return;
    var q = st.questions[st.idx];
    var from = A.qLangNow(q);
    var to = from === "ar" ? "en" : "ar";
    st.translateErr = "";
    q.versions = q.versions || {};

    var cached = q.versions[to] || (window.Bank && q.id ? Bank.version(q.id, to) : null);
    if (cached) {
      q.versions[to] = cached;
      A.applyVersion(st, q, to);
      A.s.qLang = null;
      Store.saveExamState(st);
      A.render();
      return;
    }
    if (!window.Gemini || !Gemini.hasKey()) {
      st.translateErr = t("exam.translateNoKey");
      A.render();
      return;
    }
    st.translating = true;
    A.render();
    Gemini.translate(q, to).then(function (v) {
      q.versions[to] = v;
      if (window.Bank && q.id) Bank.saveVersion(q.id, to, v);
      A.applyVersion(st, q, to);
      st.translating = false;
      A.s.qLang = null;
      Store.saveExamState(st);
      A.render();
    }).catch(function (err) {
      st.translating = false;
      st.translateErr = t("exam.translateFailed") + " " + (err && err.message ? err.message : "");
      A.render();
    });
  };

  A.syncTimer = function () {
    if (A.timerId) clearInterval(A.timerId);
    A.timerId = setInterval(function () {
      var st = A.s.exam;
      var nodes = document.querySelectorAll(".js-timer-text");
      if (!st || !nodes.length) { clearInterval(A.timerId); return; }
      /* no limit: count up. custom: count down, with a warning at 5 and 1 minutes */
      var noLimit = !!st.noTimer;
      var left = noLimit ? A.elapsed() : A.remaining();
      Array.prototype.forEach.call(nodes, function (n) { n.textContent = Engine.fmtClock(left); });
      Array.prototype.forEach.call(document.querySelectorAll(".js-timer"), function (box) {
        box.classList.toggle("danger", !noLimit && left <= 60);
        box.classList.toggle("warn", !noLimit && left > 60 && left <= 300);
      });
      if (!noLimit && !st.timeUp) {
        var note = left <= 60 ? (left > 0 ? t("exam.timeLeftOne") : "") : (left <= 300 ? t("exam.timeLeftFive") : "");
        if (note !== st.timeNote) { st.timeNote = note; A.render(); }
        if (left <= 0) {
          clearInterval(A.timerId);
          st.timeUp = true;            /* never submit for him: he chooses */
          st.timeNote = "";
          Store.saveExamState(st);
          A.render();
        }
      }
    }, 1000);
  };

  A.finishExam = function (timeUp) {
    var st = A.s.exam;
    if (!st) return;
    if (A.timerId) clearInterval(A.timerId);
    var result = Engine.score(st, st.answers);
    result.timeMode = st.noTimer ? "none" : "custom";
    result.timeChoice = st.timeChoice || (timeUp ? "submitted" : null);
    result.timeUp = !!st.timeUp;
    A.s.exam = null;
    Store.clearExamState();
    /* Everything below runs inside a promise, including the very first call:
       a save that throws (no account yet, no Firestore) used to escape here and
       leave him on the exam screen with nothing said. Now it always lands on the
       result, and says so when the account did not take it. */
    Promise.resolve().then(function () {
      return Store.saveResult(result);
    }).then(function () {
      return Store.listResults();
    }).then(function (list) {
      A.s.results = list || [];
      A.s.openResult = result;
      A.s.view = "results";
      A.s.dialog = null;
      A.render();
      if (timeUp) A.toast(t("exam.timeUp"));
    }).catch(function (e) {
      var list = (A.s.results || []).filter(function (x) { return x && x.id !== result.id; });
      A.s.results = [result].concat(list);
      A.s.openResult = result;
      A.s.view = "results";
      A.s.dialog = null;
      A.render();
      var why = (e && e.message) || String(e);
      if (why === "notSignedIn") why = s.lang === "ar" ? "\u0627\u0644\u062d\u0633\u0627\u0628 \u0644\u0633\u0647 \u0645\u0634 \u062c\u0627\u0647\u0632" : "your account is not ready yet";
      A.toast((s.lang === "ar"
        ? "\u0627\u0644\u0646\u062a\u064a\u062c\u0629 \u0645\u062d\u0641\u0648\u0638\u0629 \u0639\u0644\u0649 \u0627\u0644\u062c\u0647\u0627\u0632 \u062f\u0647\u060c \u0628\u0633 \u0645\u0627 \u0648\u0635\u0644\u062a\u0634 \u0644\u062d\u0633\u0627\u0628\u0643: "
        : "The result is saved on this device, but it did not reach your account: ") + why);
    });
  };

  A.viewResults = function () {
    var r = A.s.openResult;
    if (!r) {
      var list = A.s.results || [];
      if (!list.length) {
        return '<div class="page-head"><div><h1>' + t("nav.results") + "</h1></div></div>" +
          '<div class="card"><div class="empty"><div class="ic">' + A.icon("chart", 20) + "</div><b>" + t("home.noExams") + "</b><p>" + t("home.noExamsSub") + "</p>" +
          '<button class="btn btn-primary" data-act="nav:builder">' + t("home.start") + "</button></div></div>";
      }
      var groups = [], byDay = {};
      list.forEach(function (x) {
        var d = new Date(x.finishedAt || Date.now());
        var key = d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
        if (!byDay[key]) { byDay[key] = { ts: x.finishedAt, items: [] }; groups.push(byDay[key]); }
        byDay[key].items.push(x);
      });
      var rows = groups.map(function (g) {
        var head = '<div class="day-head"><span class="day-name">' + A.fmtDate(g.ts) + "</span>" +
          '<span class="day-count">' + g.items.length + " " + (g.items.length === 1 ? t("results.examOne") : t("results.examMany")) + "</span></div>";
        var body = g.items.map(function (x) {
          return '<div class="lrow"><div class="avatar" style="background:var(--line-2);color:var(--ink-2);font-variant-numeric:tabular-nums">' + x.pct + "</div>" +
            '<div class="grow"><div class="ttl"><span class="num">' + x.correct + " / " + x.total + '</span> · ' + (x.mode === "immediate" ? t("builder.immediate") : t("builder.end")) + "</div>" +
            '<div class="meta"><span class="num">' + A.fmtTime(x.finishedAt) + "</span> · " + Engine.fmtClock(x.usedSec) + " · " + (x.lang === "ar" ? "عربي" : x.lang === "en" ? "EN" : t("builder.mixed")) + "</div></div>" +
            '<button class="btn btn-sm" data-act="result:open:' + x.id + '">' + t("common.view") + "</button>" +
            '<button class="btn btn-sm btn-ghost" aria-label="' + t("results.delete") + '" data-act="result:del:' + x.id + '">' + A.icon("trash", 16) + "</button></div>";
        }).join("");
        return head + body;
      }).join("");
      return '<div class="page-head"><div><h1>' + t("nav.results") + "</h1><p>" + t("results.listSub") + "</p></div>" +
        '<button class="btn btn-primary" data-act="nav:builder">' + A.icon("plus") + " " + t("home.start") + "</button></div>" +
        '<div class="card">' + rows + "</div>";
    }

    var passed = r.pct >= 60;
    var domRows = Engine.DOMAINS.filter(function (d) { return r.byDomain[d.id] && r.byDomain[d.id].t; }).map(function (d) {
      var b = r.byDomain[d.id], acc = Math.round(b.c / b.t * 100);
      return '<div class="bar-row"><span class="lbl">' + Engine.domainName(d.id) + "</span>" +
        '<span class="val num">' + b.c + "/" + b.t + " · " + acc + "%</span>" +
        '<div class="bar ' + d.color + '"><span style="width:' + acc + '%"></span></div></div>';
    }).join("");

    var verdict = r.pct >= 85 ? t("results.excellent") : r.pct >= 60 ? t("results.good") : t("results.poor");

    return '<div class="page-head"><div><h1>' + t("results.title") + (r.mock ? ' <span class="badge d2">' + t("results.mock") + "</span>" : "") + "</h1><p>" + A.fmtDate(r.finishedAt) + "</p></div>" +
        '<button class="btn btn-sm btn-ghost" data-act="result:list">' + t("nav.results") + "</button></div>" +
      '<div class="stack">' +
        '<div class="card pad-lg"><div class="score-hero">' +
          '<div class="ring" style="--p:' + r.pct + ';--ring-color:' + (passed ? "var(--ok)" : "var(--bad)") + '">' +
            '<div class="ring-in"><b>' + r.pct + '%</b><small class="num">' + r.correct + " / " + r.total + "</small></div></div>" +
          '<div style="flex:1 1 240px;min-width:0">' +
            '<span class="badge ' + (passed ? "ok" : "bad") + '">' + (passed ? t("results.pass") : t("results.fail")) + "</span>" +
            '<div style="font-size:19px;font-weight:750;margin-block:8px 4px">' + verdict + "</div>" +
            '<div class="small muted">' + t("results.timeUsed") + ': <span class="num">' + Engine.fmtClock(r.usedSec) + (r.totalSec ? " / " + Engine.fmtClock(r.totalSec) : "") + "</span></div>" +
            '<div class="small muted">' + t("results.perQuestion") + ': <span class="num">' + (r.total ? Math.round(r.usedSec / r.total) : 0) + "s</span></div>" +
            (r.timeChoice
              ? '<div class="small muted">' + t(r.timeChoice === "continued" ? "results.timeContinued" : "results.timeSubmitted") + "</div>"
              : "") +
            (r.unanswered ? '<div class="small" style="color:var(--warn);margin-block-start:4px">' + t("results.unanswered", { n: r.unanswered }) + "</div>" : "") +
            '<div class="tiny muted" style="margin-block-start:10px;max-width:46ch">' + t("results.passNote") + "</div>" +
          "</div></div>" +
          (r.mock ? '<div style="margin-block-start:18px">' + scaledGauge(r) + "</div>" : "") +
          '<div class="row-wrap" style="margin-block-start:18px">' +
            '<button class="btn btn-primary" data-act="result:review">' + A.icon("book") + " " + t("results.review") + "</button>" +
            '<button class="btn" data-act="nav:builder">' + A.icon("refresh") + " " + t("results.newExam") + "</button>" +
          "</div>" +
        "</div>" +
        '<div class="card"><div class="card-title">' + t("results.breakdown") + '</div>' +
          '<div class="stack" style="gap:12px;margin-block-start:14px">' + domRows + "</div></div>" +
        A.examRecs(r) +
      "</div>";
  };

  /* ============================== REVIEW ============================== */
  A.viewReview = function () {
    var r = A.s.openResult;
    if (!r) { A.s.view = "results"; return A.viewResults(); }
    var st = A.s.exam;
    var items = (r.answers || []).filter(function (a) {
      if (A.s.reviewFilter === "wrong") return !a.ok;
      if (A.s.reviewFilter === "unanswered") return a.chosen == null;
      return true;
    });

    var rows = items.map(function (raw, i) {
      var a = A.reviewAnswer(raw);
      var stem = a.stem, optsArr = a.opts, whyArr = a.whys;
      if (!optsArr) {                       /* older results stored no wording */
        var q = null;
        for (var k = 0; k < A.s.bank.length; k++) if (A.s.bank[k].id === a.qid) { q = A.s.bank[k]; break; }
        if (q) { stem = q.stem; optsArr = q.options; whyArr = q.why; }
      }
      stem = stem || "(question not in the current bank)";
      var opts = optsArr ? optsArr.map(function (text, oi) {
        var cls = "opt-line";
        if (oi === a.correct) cls += " is-answer";
        else if (oi === a.chosen) cls += " is-picked-wrong";
        return '<div class="' + cls + '"><span class="mk">' + "ABCD"[oi] + '</span><span class="tx" dir="' + A.dirOf(text) + '">' + A.esc(text) +
          '<span class="why" dir="' + A.dirOf((whyArr && whyArr[oi]) || "") + '">' + A.esc((whyArr && whyArr[oi]) || "") + "</span></span></div>";
      }).join("") : "";

      var state = a.chosen == null ? "skip" : (a.ok ? "ok" : "bad");
      var badge = state === "ok" ? "ok" : (state === "bad" ? "bad" : "neutral");
      var badgeIcon = state === "ok" ? A.icon("check", 12) : (state === "bad" ? A.icon("x", 12) : A.icon("minus", 12));
      var letters = state === "skip"
        ? '<span class="badge neutral tiny">' + t("review.skipped") + "</span>"
        : (state === "bad"
          ? '<span class="badge bad tiny">' + t("review.yourLetter", { x: "ABCD"[a.chosen] }) + "</span>" +
            '<span class="badge ok tiny">' + t("review.correctLetter", { x: "ABCD"[a.correct] }) + "</span>"
          : '<span class="badge ok tiny">' + t("review.correctLetter", { x: "ABCD"[a.correct] }) + "</span>");

      return '<details class="review-item"' + (state === "ok" ? "" : " open") + "><summary>" +
        '<span class="badge ' + badge + '" aria-label="' + state + '">' + badgeIcon + "</span>" +
        '<span style="flex:1 1 auto;min-width:0"><span class="small" dir="' + A.dirOf(stem) + '" style="font-weight:650;display:block">' + A.esc(stem) + "</span>" +
        '<span class="row" style="gap:6px;margin-block-start:2px">' + A.codeChip(a.stmt || a.cap) +
        '<span class="tiny muted">' + Engine.capName(a.cap) + "</span>" +
        (a.noVariant ? '<span class="badge warn tiny">' + t("exam.noVariant." + a.wantLang) + "</span>" : "") +
        (a.sourceName ? '<span class="badge neutral tiny">' + A.icon("book", 11) + " " + A.esc(a.sourceName) + "</span>" : "") +
        "</span></span>" +
        '<span class="row nowrap" style="gap:4px;flex:0 0 auto">' + letters + "</span></summary>" +
        '<div class="review-body">' + opts +
        (a.concept ? '<div class="fb-idea"><div class="fb-idea-label">' + t("exam.idea") + '</div><span dir="' + A.dirOf(a.concept) + '">' + A.esc(a.concept) + "</span></div>" : "") +
        A.stmtLine(a.stmt || a.cap, "exam.stmt") +
        (A.deepButton ? A.deepButton(a) : "") +
        A.keysBlock(a.keys) + A.tipBlock(a.tip) +
        "</div></details>";
    }).join("");

    return '<div class="done-card"><div class="done-badge">' + A.icon("check", 18) + "</div>" +
        '<div><b>' + t("exam.done") + '</b><p class="tiny muted" style="margin:2px 0 0">' +
        t("exam.doneLine", { c: r.correct, t: r.total }) + "</p></div></div>" +
      '<div class="page-head"><div><h1>' + t("review.title") + "</h1><p>" + t("review.sub") + "</p></div>" +
      '<div class="row" style="gap:10px">' + A.qLangSwitch(A.s.qLang || r.lang) +
      '<button class="btn btn-sm btn-ghost" data-act="result:open:' + r.id + '">' + t("results.title") + "</button></div></div>" +
      '<div class="seg" style="max-width:380px;margin-block-end:14px">' +
        '<button data-act="review:filter:all" aria-pressed="' + (A.s.reviewFilter === "all") + '">' + t("review.all") + "</button>" +
        '<button data-act="review:filter:wrong" aria-pressed="' + (A.s.reviewFilter === "wrong") + '">' + t("review.wrong") + "</button>" +
        '<button data-act="review:filter:unanswered" aria-pressed="' + (A.s.reviewFilter === "unanswered") + '">' + t("review.unanswered") + "</button>" +
      "</div>" +
      '<div class="stack" style="gap:10px">' + (rows || '<div class="card"><div class="empty"><b>' + t("review.empty") + "</b></div></div>") + "</div>";
  };

  /* ===================== WHAT TO REVIEW, PER EXAM =======================
     Built only from this exam's own wrong answers: the areas missed, the
     statements behind them, and where they come from in the material he
     uploaded (file and part), never a curriculum-wide list. */
  A.examRecs = function (r) {
    var answers = (r && r.answers) || [];
    var head = '<div class="card"><div class="card-title">' + t("rec.title") + "</div>";

    if (!answers.length) {
      return head + '<p class="small muted" style="margin-block-start:8px">' + t("rec.noData") + "</p></div>";
    }
    var missed = answers.filter(function (a) { return !a.ok; });
    if (!missed.length) {
      return head + '<p class="small muted" style="margin-block-start:8px">' + t("rec.allRight") + "</p></div>";
    }

    var byCap = {};
    missed.forEach(function (a) {
      var k = a.cap || "2.1";
      var g = byCap[k] || (byCap[k] = { cap: k, domain: a.domain, n: 0, stmts: {}, src: {} });
      g.n++;
      if (a.stmt) g.stmts[a.stmt] = (g.stmts[a.stmt] || 0) + 1;
      var f = a.file || a.sourceName;
      if (f) g.src[f + "|" + (a.part || 1)] = { file: f, part: a.part || 1 };
    });

    var rows = Object.keys(byCap).map(function (k) { return byCap[k]; })
      .sort(function (x, y) { return y.n - x.n; })
      .map(function (g) {
        var stmts = Object.keys(g.stmts).map(function (code) {
          return '<div class="stmt">' + A.codeChip(code) + "<span>" +
            A.esc(window.TAXONOMY ? TAXONOMY.short(code, s.lang) : "") + "</span>" +
            '<span class="badge bad tiny">' + g.stmts[code] + "</span></div>";
        }).join("");
        var srcs = Object.keys(g.src).map(function (key) {
          var x = g.src[key];
          return '<div class="ref">' + A.icon("book", 13) + " " + A.esc(x.file) + "</div>";
        }).join("");
        return '<div class="rec sev-warn">' +
          '<div class="row-wrap"><span class="badge ' + Engine.domainColor(g.domain) + '">' + Engine.domainName(g.domain) + "</span>" +
          '<span class="badge neutral mono">' + g.cap + "</span>" +
          '<span class="spacer"></span><span class="badge bad">' + t("rec.missed", { n: g.n }) + "</span></div>" +
          "<h4>" + Engine.capName(g.cap) + "</h4>" +
          (stmts ? '<div class="stmt-label tiny muted">' + A.icon("book", 12) + " " + t("rec.statements") + "</div>" +
            '<div class="stmt-list">' + stmts + "</div>" : "") +
          (srcs ? '<div class="stmt-label tiny muted" style="margin-block-start:8px">' + t("rec.where") + "</div>" + srcs : "") +
          '<div class="row" style="margin-block-start:8px"><button class="btn btn-sm" data-act="rec:practice:' + g.cap + '">' +
          A.icon("target", 14) + " " + t("recommend.practice") + "</button></div></div>";
      }).join("");

    return head + '<p class="small muted" style="margin-block-start:6px">' + t("rec.sub", { n: missed.length, t: answers.length }) + "</p>" +
      '<div class="stack" style="gap:10px;margin-block-start:12px">' + rows + "</div></div>";
  };

  /* =========================== RECOMMENDATIONS =========================== */
  A.viewRecommend = function () {
    var recs = Engine.recommendations(A.s.results || []);
    var head = '<div class="page-head"><div><h1>' + t("recommend.title") + "</h1><p>" + t("recommend.sub") + "</p></div>" +
      '<div class="stat" style="min-width:150px"><div class="stat-k">' + t("recommend.overall") + '</div><div class="stat-v">' +
      recs.overall.acc + '<small>%</small></div><div class="stat-n num">' + recs.overall.c + "/" + recs.overall.t + "</div></div></div>";

    if (!recs.priorities.length) {
      return head + '<div class="card"><div class="empty"><div class="ic">' + A.icon("target", 20) + "</div><b>" + t("recommend.none") +
        "</b><p>" + t("recommend.noneSub") + "</p></div></div>";
    }

    var cards = recs.priorities.map(function (p, i) {
      var hasStmts = p.stmts && p.stmts.length;
      var refLine = hasStmts ? "" : A.stmtLine(p.cap, "exam.stmt");
      return '<div class="rec sev-' + p.sev + '">' +
        '<div class="row-wrap"><span class="badge ' + Engine.domainColor(p.domain) + '">' + Engine.domainName(p.domain) + "</span>" +
        '<span class="badge neutral mono">' + p.cap + "</span>" +
        '<span class="badge neutral">' + t("recommend.weight", { w: p.weight }) + "</span>" +
        (i === 0 ? '<span class="badge bad">' + t("recommend.priority") + "</span>" : "") +
        '<span class="spacer"></span><span class="badge ' + (p.acc < 50 ? "bad" : "warn") + '">' + p.acc + "%</span></div>" +
        "<h4>" + Engine.capName(p.cap) + "</h4>" +
        "<p>" + t("recommend.need", { m: p.wrong, t: p.seen }) + "</p>" +
        (refLine ? '<div class="ref">' + A.icon("book", 13) + " " + A.esc(refLine) + "</div>" : "") +
        (hasStmts ? '<div class="stmt-label tiny muted">' + A.icon("book", 12) + " " + t("recommend.refTo") + "</div>" +
          '<div class="stmt-list">' + p.stmts.slice(0, 4).map(function (x) {
          return '<div class="stmt">' + A.codeChip(x.code) + "<span>" +
            A.esc(window.TAXONOMY ? TAXONOMY.short(x.code, s.lang) : "") + "</span>" +
            '<span class="badge bad tiny">' + x.wrong + "</span></div>";
        }).join("") + "</div>" : "") +
        '<div class="row" style="margin-block-start:6px"><button class="btn btn-sm" data-act="rec:practice:' + p.cap + '">' +
        A.icon("target", 14) + " " + t("recommend.practice") + "</button></div></div>";
    }).join("");

    var table = recs.caps.map(function (c) {
      var lbl = c.acc >= 80 ? ["ok", t("recommend.good")] : c.acc >= 60 ? ["warn", t("recommend.watch")] : ["bad", t("recommend.weak")];
      return "<tr><td><span class=\"mono tiny muted\">" + c.cap + "</span> " + Engine.capName(c.cap) + "</td>" +
        '<td class="num">' + c.seen + '</td><td class="num">' + c.wrong + '</td><td class="num">' + c.acc + "%</td>" +
        '<td><span class="badge ' + lbl[0] + '">' + lbl[1] + "</span></td></tr>";
    }).join("");

    return head + '<div class="stack" style="gap:12px">' + cards +
      '<div class="card"><div class="card-title">' + t("recommend.table") + "</div>" +
      '<div class="tbl-wrap" style="margin-block-start:10px"><table class="tbl"><thead><tr>' +
      "<th>" + t("recommend.cap") + "</th><th>" + t("recommend.seen") + "</th><th>" + t("recommend.miss") +
      "</th><th>" + t("recommend.acc") + "</th><th></th></tr></thead><tbody>" + table + "</tbody></table></div></div></div>";
  };

  /* ============================== BANK ============================== */
  A.viewBank = function () {
    var bank = A.s.bank || [];
    var byLang = { en: 0, ar: 0 };
    bank.forEach(function (q) { byLang[q.lang] = (byLang[q.lang] || 0) + 1; });
    var capsCovered = {};
    bank.forEach(function (q) { capsCovered[q.cap] = (capsCovered[q.cap] || 0) + 1; });
    var imported = bank.filter(function (q) { return q.src === "imported"; }).length;

    var coverage = Engine.ALL_CAPS.map(function (c) {
      var n = capsCovered[c] || 0;
      var d = Engine.domainOf(c);
      return '<div class="bar-row"><span class="lbl small"><span class="mono tiny muted">' + c + "</span> " + Engine.capName(c) + "</span>" +
        '<span class="val">' + (n || "—") + '</span><div class="bar ' + Engine.domainColor(d) + '"><span style="width:' +
        Math.min(100, n * 4) + '%"></span></div></div>';
    }).join("");

    var sample = '{\n  "questions": [\n    {\n      "id": "book-2.2-001-en",\n      "lang": "en",\n      "domain": "professional",\n      "cap": "2.2",\n      "stem": "Question text…",\n      "options": ["A…", "B…", "C…", "D…"],\n      "answer": 2,\n      "why": ["why A is wrong", "why B is wrong", "why C is right", "why D is wrong"],\n      "ref": "2.2.C Designing instructional content",\n      "page": 84\n    }\n  ]\n}';

    return '<div class="page-head"><div><h1>' + t("bank.title") + "</h1><p>" + t("bank.sub") + "</p></div></div>" +
      '<div class="stack">' +
        '<div class="grid cols-4 stats">' +
          A.stat(t("bank.total"), bank.length) +
          A.stat("EN", byLang.en || 0) +
          A.stat("عربي", byLang.ar || 0) +
          A.stat(t("bank.custom"), imported) +
        "</div>" +
        '<div class="grid cols-2">' +
          '<div class="card"><div class="card-title">' + t("bank.import") + '</div><div class="card-sub">' + t("bank.importHint") + "</div>" +
            '<div class="stack" style="gap:10px;margin-block-start:14px">' +
              '<label class="btn btn-block" for="bankFile" style="cursor:pointer">' + A.icon("upload") + " " + t("bank.choose") + "</label>" +
              '<input type="file" id="bankFile" accept=".json,application/json" class="hide" data-file="bank">' +
              '<label class="tiny muted" for="bankSource">' + t("bank.sourceLbl") + "</label>" +
              '<select class="input" id="bankSource">' +
                ((A.s.files || []).length
                  ? '<option value="">' + t("bank.sourcePick") + "</option>" +
                    (A.s.files || []).map(function (f) { return '<option value="' + A.esc(f.id) + '">' + A.esc(f.name) + "</option>"; }).join("")
                  : '<option value="">' + t("bank.sourceNone") + "</option>") +
              "</select>" +
              '<textarea class="input" id="bankJson" placeholder="' + t("bank.paste") + '" spellcheck="false"></textarea>' +
              '<button class="btn btn-primary" data-act="bank:import">' + t("bank.importBtn") + "</button>" +
              '<div id="bankMsg"></div>' +
              (imported ? '<button class="btn btn-sm btn-danger" data-act="bank:clear">' + A.icon("trash", 14) + " " + t("bank.clear") + "</button>" : "") +
            "</div></div>" +
          '<div class="card"><div class="card-title">' + t("bank.coverage") + '</div><div class="card-sub">' + t("bank.formatSub") + "</div>" +
            '<div class="stack" style="gap:10px;margin-block-start:14px">' + coverage + "</div></div>" +
        "</div>" +
        '<div class="card"><div class="card-title">' + t("bank.format") + '</div><div class="card-sub">' + t("bank.formatSub") + "</div>" +
          '<pre class="mono" style="overflow:auto;background:var(--surface-2);border:1px solid var(--line);border-radius:12px;padding:12px;margin-block:12px 0">' + A.esc(sample) + "</pre></div>" +
      "</div>";
  };

  /* ============================== SETTINGS ============================== */
  A.viewSettings = function () {
    var local = Store.mode() === "local";
    return '<div class="page-head"><div><h1>' + t("settings.title") + "</h1></div></div>" +
      '<div class="stack">' +
        ((A.isAdmin && A.isAdmin())
          ? '<div class="card"><div class="card-title">' + t("admin.title") + '</div>' +
            '<div class="card-sub">' + t("admin.sub") + '</div>' +
            '<div style="margin-block-start:12px"><button class="btn btn-primary" data-act="nav:admin">' + t("admin.title") + '</button></div></div>'
          : "") +
        /* the key lives on «حسابي» and nowhere else: here is one line that
           takes him there, with nothing to fill in */
        '<div class="card"><div class="card-title">' + t("gem.title") + "</div>" +
          '<div class="card-sub">' + t("gem.moved") + "</div>" +
          '<div style="margin-block-start:10px"><button class="btn btn-sm" data-act="nav:account">' +
            t("gem.openAccount") + "</button></div></div>" +
        (A.backupCard ? A.backupCard() : "") + (A.syncCard ? A.syncCard() : "") + (A.coachCard ? A.coachCard() : "") + (A.tokenCard ? A.tokenCard() : "") + (A.instrCard ? A.instrCard() : "") + (A.scopeCard ? A.scopeCard() : "") +
        '<div class="card"><div class="card-title">' + t("settings.profile") + "</div>" +
          '<form class="stack" style="margin-block-start:12px;max-width:420px" data-form="profile">' +
            '<div class="field"><label for="s-name">' + t("settings.name") + "</label>" +
            '<input class="input" id="s-name" name="name" value="' + A.esc(A.s.user.name) + '"></div>' +
            '<div class="field"><label>' + t("auth.email") + "</label>" +
            '<div class="input" style="display:flex;align-items:center;background:var(--surface-2);color:var(--muted)">' + A.esc(A.s.user.login) + "</div></div>" +
            '<button class="btn" type="submit">' + t("common.save") + "</button>" +
          "</form></div>" +

        '<div class="card"><div class="card-title">' + t("sound.title") + "</div>" +
          '<div class="seg" style="margin-block-start:12px;max-width:420px">' +
            '<button data-act="sound:on" aria-pressed="' + (A.soundOn() ? "true" : "false") + '">' + t("sound.on") + "</button>" +
            '<button data-act="sound:off" aria-pressed="' + (A.soundOn() ? "false" : "true") + '">' + t("sound.off") + "</button>" +
          "</div></div>" +

        '<div class="card"><div class="card-title">' + t("settings.lang") + '</div><div class="card-sub">' + t("settings.langSub") + "</div>" +
          '<div class="seg" style="margin-block-start:12px;max-width:320px">' +
            '<button data-act="lang:ar" aria-pressed="' + (s.lang === "ar") + '">العربية</button>' +
            '<button data-act="lang:en" aria-pressed="' + (s.lang === "en") + '">English</button></div></div>' +

        '<div class="card"><div class="card-title">' + t("settings.data") + "</div>" +
          '<div class="row-wrap" style="justify-content:space-between;margin-block-start:10px">' +
            "<div><div style=\"font-weight:650;font-size:13.5px\">" + t("settings.storage") + "</div>" +
            '<div class="small muted">' + (local ? t("settings.storageLocal") : t("settings.storageFirebase")) + "</div></div>" +
            '<span class="badge ' + (local ? "warn" : "ok") + '">' + (local ? "local" : "cloud") + "</span></div>" +
          (local ? '<div class="tiny muted" style="margin-block-start:8px">' + t("settings.storageLocalHint") + "</div>" : "") +
          '<div class="row-wrap" style="margin-block-start:14px">' +
            '<button class="btn btn-sm" data-act="settings:export">' + A.icon("upload", 14) + " " + t("settings.export") + "</button>" +
            '<button class="btn btn-sm btn-danger" data-act="settings:reset">' + A.icon("trash", 14) + " " + t("settings.reset") + "</button>" +
          "</div></div>" +

        '<div class="card"><div class="card-title">' + t("settings.about") + '</div>' +
          '<p class="small muted" style="margin-block-start:8px;max-width:60ch">' + t("settings.aboutBody") + "</p>" +
          '<div class="row-wrap" style="margin-block-start:14px">' +
            '<button class="btn btn-sm" data-act="settings:signout">' + A.icon("logout", 14) + " " + t("settings.signout") + "</button>" +
          "</div></div>" +
      "</div>";
  };

  /* ============================== ACTIONS ============================== */
  function refreshBankAndResults() {
    return Promise.all([Store.getBank(), Store.listResults()]).then(function (out) {
      A.s.bank = out[0] || []; A.s.results = out[1] || [];
    });
  }

  function afterAuth() {
    A.s.authErr = "";
    A.s.user = Store.currentUser();      /* the session user, not the form values */
    if (!A.s.user) { A.s.authErr = t("auth.errBad"); A.render(); return Promise.resolve(); }
    return A.afterLogin("home");
  }

  document.addEventListener("submit", function (e) {
    var form = e.target.closest("form[data-form]");
    if (!form) return;
    e.preventDefault();
    var kind = form.getAttribute("data-form");
    var fd = new FormData(form);

    if (kind === "auth") {
      var name = (fd.get("name") || "").toString().trim();
      var login = (fd.get("login") || "").toString().trim();
      var secret = (fd.get("secret") || "").toString();
      var create = A.s.authTab === "create";
      if (create && name.length < 2) { A.s.authErr = t("auth.errName"); return A.render(); }
      if (login.length < 3) { A.s.authErr = t("auth.errEmail"); return A.render(); }
      if (secret.length < 6) { A.s.authErr = t("auth.errPassword"); return A.render(); }
      Promise.resolve()
        .then(function () { return create ? Store.signUp(name, login, secret) : Store.signIn(login, secret); })
        .then(function (u) {
          if (create && u && u.recovery) { A.s.newRecovery = { login: login, code: u.recovery }; A.render(); return null; }
          return afterAuth();
        })
        .catch(function (err) { A.s.authErr = err.message || String(err); A.render(); });
      return;
    }

    if (kind === "reset") {
      var rl = (fd.get("login") || "").toString().trim();
      var rc = (fd.get("code") || "").toString();
      var rs = (fd.get("secret") || "").toString();
      if (rs.length < 6) { A.s.authErr = t("auth.errPassword"); return A.render(); }
      Store.resetWithCode(rl, rc, rs).then(function (r) {
        A.s.authErr = "";
        A.s.authTab = "signin";
        A.s.noCode = false;
        if (r && r.recovery) A.s.newRecovery = { login: rl, code: r.recovery };
        A.toast(t("auth.resetOk"));
        A.render();
      }).catch(function (err) { A.s.authErr = err.message || String(err); A.render(); });
      return;
    }

    if (kind === "resetdelete") {
      var dl = (fd.get("login") || "").toString().trim();
      if (!window.confirm(t("auth.deleteAsk"))) return;
      Store.deleteLocalAccount(dl).then(function () {
        A.s.authErr = ""; A.s.authTab = "signin"; A.s.noCode = false;
        A.toast(t("auth.deleted")); A.render();
      }).catch(function (err) { A.s.authErr = err.message || String(err); A.render(); });
      return;
    }

    if (kind === "profile") {
      var nm = (fd.get("name") || "").toString().trim();
      if (nm.length < 2) return;
      Store.setDisplayName(nm).then(function () {
        A.s.user = Store.currentUser() || A.s.user;
        A.toast(t("settings.saved")); A.render();
      });
      return;
    }
  });

  document.addEventListener("input", function (e) {
    var bind = e.target.getAttribute && e.target.getAttribute("data-bind");
    if (!bind) return;
    var v = parseInt(e.target.value, 10);
    if (bind === "count") {
      A.s.opts.count = v;
      A.s.opts.duration = Math.max(5, Math.round(v * 1.05));
      var cv = document.getElementById("countVal"), dv = document.getElementById("durVal");
      if (cv) cv.textContent = v;
      if (dv) dv.textContent = A.s.opts.duration;
    }
    if (bind === "duration") {
      A.s.opts.duration = v;
      var dv2 = document.getElementById("durVal");
      if (dv2) dv2.textContent = v;
    }
  });
  document.addEventListener("change", function (e) {
    if (e.target.getAttribute && e.target.getAttribute("data-bind")) A.render();
    if (e.target.getAttribute && e.target.getAttribute("data-file") === "src") {
      var sf = e.target.files && e.target.files[0];
      if (!sf) return;
      var slot = (A.s.opts && A.s.opts.lang === "en") ? "book_en" : "book_ar";
      A.uploadFiles([sf], slot).then(function (res) {
        if (res && res.rejected && res.rejected.length) A.toast(res.rejected[0]);
        else A.toast(t("lib.uploaded", { n: 1 }));
        A.render();
      }).catch(function (err) { A.toast(err.message || String(err)); });
      return;
    }
    if (e.target.getAttribute && e.target.getAttribute("data-file") === "bank") {
      var f = e.target.files && e.target.files[0];
      if (!f) return;
      var rd = new FileReader();
      rd.onload = function () {
        var ta = document.getElementById("bankJson");
        if (ta) ta.value = String(rd.result);
        A.importBankText(String(rd.result));
      };
      rd.readAsText(f);
    }
  });

  A.importBankText = function (text) {
    var msg = document.getElementById("bankMsg");
    function fail(m) { if (msg) msg.innerHTML = '<div class="err">' + A.esc(m) + "</div>"; }
    var data;
    try { data = JSON.parse(text); } catch (e) { return fail(t("bank.badJson")); }
    var list = Array.isArray(data) ? data : (data && Array.isArray(data.questions) ? data.questions : null);
    if (!list) return fail(t("bank.badShape"));

    for (var i = 0; i < list.length; i++) {
      var q = list[i], missing = [];
      if (!q.stem) missing.push("stem");
      if (!Array.isArray(q.options) || q.options.length !== 4) missing.push("options[4]");
      if (typeof q.answer !== "number" || q.answer < 0 || q.answer > 3) missing.push("answer 0-3");
      if (!q.cap) missing.push("cap");
      if (q.lang !== "ar" && q.lang !== "en") missing.push("lang ar|en");
      if (missing.length) return fail(t("bank.badItem", { i: i + 1, fields: missing.join(", ") }));
      if (!q.domain) q.domain = Engine.domainOf(q.cap);
      if (!Array.isArray(q.why)) q.why = ["", "", "", ""];
      if (!q.ref) q.ref = q.cap + " " + Engine.capName(q.cap);
    }

    /* provenance is required, and it is chosen, never guessed */
    var srcEl = document.getElementById("bankSource");
    var sourceId = srcEl ? srcEl.value : "";
    if (!sourceId) return fail(t("bank.sourceReq"));
    var srcFile = (A.s.files || []).filter(function (f) { return f.id === sourceId; })[0];
    if (!srcFile) return fail(t("bank.sourceReq"));
    list.forEach(function (q) {
      q.sourceId = sourceId;
      q.sourceName = srcFile.name;
      if (!q.src) q.src = "imported";
    });

    Store.importBank(list).then(function () {
      return refreshBankAndResults();
    }).then(function () {
      if (msg) msg.innerHTML = '<div class="small" style="color:var(--ok);font-weight:650">' + t("bank.imported", { n: list.length }) + "</div>";
      var ta = document.getElementById("bankJson"); if (ta) ta.value = "";
      A.render();
      A.toast(t("bank.imported", { n: list.length }));
    }).catch(function (err) { fail(String(err && err.message || err)); });
  };

  document.addEventListener("click", function (e) {
    var node = e.target.closest("[data-act]");
    if (!node) return;
    if (e.target.closest("[data-stop]") && node.getAttribute("data-act") === "dialog:close") return;
    var act = node.getAttribute("data-act");
    var p = act.split(":");

    switch (p[0]) {
      case "lang": A.setLang(p[1]); return;
      case "sound": A.setSound(p[1] === "on"); return;
      case "nav":
        if (p[1] === "builder") { A.s.openResult = null; if (A.s.view !== "builder" && A.oneEnter) A.oneEnter(); }
        A.go(p[1]); return;
      case "auth":
        if (p[1] === "google" && Store.signInGoogle) {
          A.s.authErr = "";
          Store.signInGoogle().then(function () { return afterAuth(); })
            .catch(function (err) { A.s.authErr = err.message || String(err); A.render(); });
          return;
        }
        if (p[1] === "tab") { A.s.authTab = p[2]; A.s.authErr = ""; A.s.noCode = false; A.s.newRecovery = null; A.render(); return; }
        if (p[1] === "nocode") { A.s.noCode = true; A.s.authErr = ""; A.render(); return; }
        if (p[1] === "recoveryDone") {
          A.s.newRecovery = null;
          return afterAuth();      /* the session was already created at sign-up */
        }
        if (p[1] === "demo") { A.seedDemo("home").then(function () { A.afterLogin("home"); }); return; }
        return;
      case "dialog":
        if (p[1] === "close") { A.s.dialog = null; A.render(); return; }
        if (p[1] === "ok") { var fn = A.s.dialog && A.s.dialog.onOk; A.s.dialog = null; A.render(); if (fn) fn(); return; }
        return;
      case "builder": {
        var o = A.s.opts;
        if (p[1] === "lang") { o.lang = p[2]; A.render(); return; }
        if (p[1] === "domains") {
          if (p[2] === "all") { o.domains = Engine.DOMAINS.map(function (d) { return d.id; }); o.caps = Engine.ALL_CAPS.slice(); }
          else { o.domains = [Engine.DOMAINS[0].id]; o.caps = Engine.DOMAINS[0].caps.slice(); }
          A.render(); return;
        }
        if (p[1] === "domain") {
          var di = o.domains.indexOf(p[2]);
          if (di > -1) o.domains.splice(di, 1); else o.domains.push(p[2]);
          if (!o.domains.length) o.domains = [p[2]];
          A.render(); return;
        }
        if (p[1] === "cap") {
          var ci = o.caps.indexOf(p[2]);
          if (ci > -1) o.caps.splice(ci, 1); else o.caps.push(p[2]);
          A.render(); return;
        }
        if (p[1] === "caps") {
          var dmeta = Engine.domainMeta(p[2]);
          if (p[3] === "all") dmeta.caps.forEach(function (c) { if (o.caps.indexOf(c) < 0) o.caps.push(c); });
          else o.caps = o.caps.filter(function (c) { return dmeta.caps.indexOf(c) < 0; });
          A.render(); return;
        }
        if (p[1] === "count") { o.count = parseInt(p[2], 10); o.duration = Math.max(5, Math.round(o.count * 1.05)); A.render(); return; }
        if (p[1] === "preset") {
          /* presets set the shape of the exam; the Start button is the only
             thing on this screen that starts one */
          o.domains = Engine.DOMAINS.map(function (d) { return d.id; });
          o.caps = Engine.ALL_CAPS.slice();
          o.mode = "end";
          if (p[2] === "mock") { o.count = 115; o.duration = 120; }
          else { o.count = 25; o.duration = 30; }
          A.s.builderNotice = null;
          A.render(); return;
        }
        if (p[1] === "mode") { o.mode = p[2]; A.render(); return; }
        if (p[1] === "start") { A.startExam(); return; }
        return;
      }
      case "qlang": {
        A.setQLang(p[2] || p[1]);
        return;
      }
      case "exam": {
        var st = A.s.exam;
        if (!st) { A.go("home"); return; }
        if (p[1] === "pick") {
          if (st.mode === "immediate" && st.checked[st.idx]) return;
          st.answers[st.idx] = parseInt(p[2], 10);
          Store.saveExamState(st); A.render(); return;
        }
        if (p[1] === "translate") { A.translateCurrent(); return; }
        if (p[1] === "submitnow") {
          if (A.s.exam) { A.s.exam.timeChoice = "submitted"; A.finishExam(true); }
          return;
        }
        if (p[1] === "keepgoing") {
          var kst = A.s.exam;
          if (kst) {
            kst.timeChoice = "continued";
            kst.timeUp = false; kst.noTimer = true; kst.timeNote = "";
            Store.saveExamState(kst);
            A.syncTimer();
            A.render();
          }
          return;
        }
        if (p[1] === "flag") {
          st.flags = st.flags || {};
          st.flags[st.idx] = !st.flags[st.idx];
          Store.saveExamState(st); A.render(); return;
        }
        if (p[1] === "check") {
          if (st.answers[st.idx] == null) { A.toast(t("exam.pickFirst")); return; }
          st.checked[st.idx] = true;
          var qNow = st.questions[st.idx];
          A.sfx(st.answers[st.idx] === qNow.answer ? "right" : "wrong");
          Store.saveExamState(st); A.render(); return;
        }
        if (p[1] === "next") { st.idx = Math.min(st.questions.length - 1, st.idx + 1); Store.saveExamState(st); A.render(); return; }
        if (p[1] === "prev") { st.idx = Math.max(0, st.idx - 1); Store.saveExamState(st); A.render(); return; }
        if (p[1] === "goto") { st.idx = parseInt(p[2], 10); Store.saveExamState(st); A.render(); return; }
        if (p[1] === "resume") { A.go("exam"); return; }
        if (p[1] === "exit") {
          A.confirm({ title: t("exam.exitTitle"), body: t("exam.exitBody"), ok: t("exam.exitLeave"), cancel: t("exam.stay"), onOk: function () { A.go("home"); } });
          return;
        }
        if (p[1] === "finish") {
          var un = st.questions.length - A.countAnswered();
          A.confirm({
            title: t("exam.finishTitle"),
            body: t("exam.finishBody", { a: A.countAnswered(), n: st.questions.length }) + (un ? " " + t("exam.finishUnanswered", { n: un }) : ""),
            ok: t("exam.finishConfirm"),
            onOk: function () { A.finishExam(false); }
          });
          return;
        }
        return;
      }
      case "result": {
        if (p[1] === "open") {
          A.s.openResult = (A.s.results || []).filter(function (x) { return x.id === p[2]; })[0] || null;
          A.go("results"); return;
        }
        if (p[1] === "del") {
          var delId = p[2];
          A.confirm({
            title: t("results.deleteTitle"), body: t("results.deleteBody"), ok: t("common.delete"), danger: true,
            onOk: function () {
              Store.deleteResult(delId).then(function () { return Store.listResults(); }).then(function (l) {
                A.s.results = l || [];
                if (A.s.openResult && A.s.openResult.id === delId) A.s.openResult = null;
                A.render();
              });
            }
          });
          return;
        }
        if (p[1] === "list") { A.s.openResult = null; A.go("results"); return; }
        if (p[1] === "review") { A.go("review"); return; }
        return;
      }
      case "review": A.s.reviewFilter = p[2]; A.render(); return;
      case "rec": {
        var cap = p[2];
        A.s.opts.caps = [cap];
        A.s.opts.count = 10;
        A.s.opts.duration = 12;
        A.go("builder");
        A.toast(t("builder.capsSub"));
        return;
      }
      case "bank": {
        if (p[1] === "import") {
          var ta = document.getElementById("bankJson");
          if (!ta || !ta.value.trim()) { A.toast(t("bank.importHint")); return; }
          A.importBankText(ta.value); return;
        }
        if (p[1] === "clear") {
          A.confirm({
            title: t("bank.clearTitle"), body: t("bank.clearBody"), ok: t("common.delete"), danger: true,
            onOk: function () { Store.clearImported().then(refreshBankAndResults).then(function () { A.render(); }); }
          });
          return;
        }
        return;
      }
      case "settings": {
        if (p[1] === "signout") {
          Store.signOut().then(function () { A.s.user = null; A.s.exam = null; A.s.openResult = null; A.s.view = "auth"; A.render(); });
          return;
        }
        if (p[1] === "reset") {
          A.confirm({
            title: t("settings.resetTitle"), body: t("settings.resetBody"), ok: t("common.delete"), danger: true,
            onOk: function () { Store.clearResults().then(function () { return Store.listResults(); }).then(function (l) { A.s.results = l; A.render(); }); }
          });
          return;
        }
        if (p[1] === "export") {
          var blob = new Blob([JSON.stringify({ user: A.s.user.name, results: A.s.results }, null, 2)], { type: "application/json" });
          var a = document.createElement("a");
          a.href = URL.createObjectURL(blob);
          a.download = "aptd-results-" + new Date().toISOString().slice(0, 10) + ".json";
          a.click();
          return;
        }
        return;
      }
      case "demo": {
        location.href = location.pathname;
        return;
      }
    }
  });

  /* boot after every script is defined */
  A.boot();

})();
