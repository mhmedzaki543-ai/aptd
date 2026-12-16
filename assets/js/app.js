/* ==========================================================================
   APTD Prep — app core: state, router, shell, auth, home, builder
   ========================================================================== */
window.App = (function () {
  var A = {};

  A.s = {
    view: "auth",
    lang: (window.APTD_CONFIG && window.APTD_CONFIG.defaultLang) || "ar",
    user: null,
    results: [],
    bank: [],
    exam: null,
    checked: {},
    reviewFilter: "all",
    authTab: "signin",
    authErr: "",
    dialog: null,
    toastTimer: null,
    recs: null,
    openResult: null,
    opts: { lang: "en", domains: ["personal", "professional", "organizational"], caps: null, count: 25, duration: 30, mode: "immediate" }
  };

  var el = function () { return document.getElementById("app"); };

  /* ---------------------------------------------------------------- utils */
  A.esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };
  A.$ = function (sel, root) { return (root || document).querySelector(sel); };
  /* The only reference the exam flow shows: the statement code and its text.
     No book title, no page. */
  A.stmtLine = function (code, label) {
    if (!code) return "";
    var text = window.TAXONOMY ? TAXONOMY.short(code, A.s.lang) : "";
    return '<div class="stmt-line">' + A.icon("book", 13) +
      '<span class="tiny muted">' + t(label || "exam.stmt") + "</span>" +
      A.codeChip(code) +
      (text ? "<span>" + A.esc(text) + "</span>" : "") + "</div>";
  };

  /* The digit code leads because that is how the book numbers statements;
     the handbook's letter code follows, small. */
  A.codeChip = function (code) {
    if (!code) return "";
    var dig = window.TAXONOMY ? TAXONOMY.digit(code) : code;
    var letr = window.TAXONOMY ? TAXONOMY.letter(code) : "";
    return '<span class="badge neutral code-chip">' + dig +
      (letr && letr !== dig ? '<span class="code-alt">' + letr + "</span>" : "") + "</span>";
  };

  /* Text direction for a piece of content, so an English question inside the
     Arabic interface does not render its punctuation at the wrong end. */
  A.dirOf = function (text) { return /[\u0600-\u06FF]/.test(text || "") ? "rtl" : "ltr"; };

  A.$$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  A.toast = function (msg) {
    var node = document.getElementById("toast");
    if (!node) return;
    node.textContent = msg;
    node.classList.add("show");
    clearTimeout(A.s.toastTimer);
    A.s.toastTimer = setTimeout(function () { node.classList.remove("show"); }, 2600);
  };

  var ICONS = {
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    check: '<path d="M4 12.5l5 5L20 6.5"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    left: '<path d="M15 5l-7 7 7 7"/>',
    right: '<path d="M9 5l7 7-7 7"/>',
    home: '<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    chart: '<path d="M5 20V10M12 20V4M19 20v-7"/>',
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',
    book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H19v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M19 18v3H6.5"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5M21 12H9"/>',
    upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
    spark: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/>',
    minus: '<path d="M5 12h14"/>'
  };
  A.icon = function (name, size) {
    return '<svg viewBox="0 0 24 24" width="' + (size || 16) + '" height="' + (size || 16) +
      '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      (ICONS[name] || "") + "</svg>";
  };

  /* ---------------------------------------------------------------- lang */
  A.setLang = function (lang) {
    A.s.lang = lang;
    window.__lang = lang;
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
    try { localStorage.setItem("aptd.lang", lang); } catch (e) {}
    A.render();
  };

  /* ---------------------------------------------------------------- router */
  A.go = function (view, data) {
    A.s.view = view;
    if (data) A.s.viewData = data;
    A.s.dialog = null;
    window.scrollTo(0, 0);
    A.render();
  };

  /* ---------------------------------------------------------------- dialog */
  A.confirm = function (opts) {
    A.s.dialog = opts;
    A.render();
  };

  /* ---------------------------------------------------------------- boot */
  A.boot = function () {
    var params = new URLSearchParams(location.search);
    var savedLang = null;
    try { savedLang = localStorage.getItem("aptd.lang"); } catch (e) {}
    var lang = params.get("lang") || savedLang || A.s.lang;
    A.s.lang = lang;
    window.__lang = lang;
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";

    var demoView = params.get("demo");
    var demoState = params.get("state");
    if (params.get("chat")) A.s.openChat = true;

    Store.init().then(function () {
      if (demoView) {
        return A.seedDemo(demoView, demoState).then(function () { A.afterLogin(demoView); });
      }
      A.s.user = Store.currentUser();
      if (A.s.user) return A.afterLogin("home");
      A.render();
    }).catch(function (e) {
      console.error(e);
      A.render();
    });
  };

  A.afterLogin = function (view) {
    return Promise.all([
      Store.listResults(), Store.getBank(),
      Store.fileList().catch(function () { return []; }),
      Store.listNotes().catch(function () { return []; }),
      Store.getTarget().catch(function () { return null; }),
      Store.getManualCovers().catch(function () { return {}; })
    ]).then(function (out) {
      A.s.results = out[0] || [];
      A.s.bank = out[1] || [];
      A.s.files = out[2] || [];
      A.s.notes = out[3] || [];
      A.s.target = out[4] || null;
      A.s.manualCovers = out[5] || {};
      if (!A.s.opts.caps) A.s.opts.caps = Engine.ALL_CAPS.slice();
      return Store.loadExamState().then(function (st) {
        if (st && st.questions && st.questions.length) A.s.exam = st;
        if (A.s.demoOpenResult && A.s.results.length) { A.s.openResult = A.s.results[0]; A.s.demoOpenResult = false; }
      if (A.s.openChat && A.chat) {
        A.chat.open = true;
        A.chat.msgs = [{ role: "user", text: t("chat.whatStudy") }, { role: "assistant", text: "• **" + Engine.capName("2.1") + "** (2.1) — " + t("recommend.need", { m: 3, t: 6 }) + "\n  " + t("recommend.ref", { ref: "2.1.A Cognitive science principles" }) }];
      }
        A.s.view = view || "home";
        A.render();
      });
    });
  };

  /* ---------------------------------------------------------------- demo */
  A.seedDemo = function (target, state) {
    Store.setDemo(true);
    var u = Store.currentUser();
    var p = u ? Promise.resolve(u) : Store.signUp("محمد زكي", "zaki@demo", "1234");
    return p.then(function () {
      return Store.listResults().then(function (res) {
        if (res && res.length) { A.s.user = Store.currentUser(); return; }
        /* three realistic exams built from the sample bank */
        var seeds = [
          { lang: "en", count: 20, mode: "end", wrong: 5, days: 8 },
          { lang: "en", count: 20, mode: "immediate", wrong: 7, days: 4 },
          { lang: "ar", count: 20, mode: "end", wrong: 4, days: 1 }
        ];
        var chain = Promise.resolve();
        seeds.forEach(function (sd) {
          chain = chain.then(function () {
            var exam = Engine.buildExam(window.SAMPLE_BANK || [], {
              lang: sd.lang, domains: ["personal", "professional", "organizational"],
              caps: Engine.ALL_CAPS, count: sd.count, allowSample: true
            });
            var answers = exam.questions.map(function (q, i) {
              if (i < sd.wrong) return (q.answer + 1) % 4;
              if (i === sd.wrong) return null;          /* one left unanswered */
              return q.answer;
            });
            var st = {
              questions: exam.questions, answers: answers, idx: 0,
              startedAt: Date.now() - (sd.days * 86400000) - 1000 * 900,
              durationSec: 1800, mode: sd.mode, lang: sd.lang,
              domains: ["personal", "professional", "organizational"], caps: Engine.ALL_CAPS
            };
            var r = Engine.score(st, answers);
            r.finishedAt = Date.now() - sd.days * 86400000;
            r.usedSec = 780 + sd.wrong * 47;
            r.startedAt = r.finishedAt - r.usedSec * 1000;
            return Store.saveResult(r);
          });
        });
        return chain.then(function () { A.s.user = Store.currentUser(); });
      });
    }).then(function () {
      if (target === "review" || state === "detail") A.s.demoOpenResult = true;
      /* a believable source library + one note, so the demo shows real states */
      return Store.fileList().catch(function () { return []; }).then(function (list) {
        if (list && list.length) return;
        var mk = function (slot, name, size, pages, covers) {
          return Store.fileAdd({ slot: slot, name: name, size: size, pages: pages, type: "application/pdf", covers: covers || {} });
        };
        var all = [
          ["book_ar", "APTD-كتاب-الجزء-1.pdf", 4820000, 148, { "1.1": "full", "1.2": "full", "1.3": "full", "1.4": "partial" }],
          ["book_ar", "APTD-كتاب-الجزء-2.pdf", 3910000, 120, { "1.5": "full", "1.6": "full", "2.1": "full", "2.2": "full" }],
          ["book_en", "ATD-Talent-Development-Body-of-Knowledge-1.pdf", 6120000, 210, { "2.3": "full", "2.4": "full", "2.5": "partial" }],
          ["domains", "محاور-الاختبار.pdf", 240000, 6, {}],
          ["handbook", "APTD-Certification-Handbook.pdf", 863075, 52, {}],
          ["practice", "Practice-Test-Form-A.pdf", 1250000, 64, {}]
        ];
        if (state === "partial") all = all.slice(0, 3);
        var chain = Promise.resolve();
        all.forEach(function (f) { chain = chain.then(function () { return mk(f[0], f[1], f[2], f[3], f[4]); }); });
        return chain.then(function () {
          return Store.listNotes().then(function (n) {
            if (n && n.length) return;
            return Store.saveNote({ title: "Kirkpatrick level 3", body: "Level 3 = behaviour on the job. Re-read the chapter before the next mock." });
          });
        });
      });
    }).then(function () {
      if (target !== "exam") return;
      var exam = Engine.buildExam(window.SAMPLE_BANK || [], {
        lang: A.s.lang === "ar" ? "ar" : "en",
        domains: ["personal", "professional", "organizational"], caps: Engine.ALL_CAPS, count: 12, allowSample: true
      });
      var st = {
        questions: exam.questions, answers: [], idx: 2,
        startedAt: Date.now() - 1000 * 437, durationSec: 1200, mode: "immediate",
        lang: A.s.lang === "ar" ? "ar" : "en",
        domains: ["personal", "professional", "organizational"], caps: Engine.ALL_CAPS
      };
      st.answers[0] = st.questions[0].answer;
      st.answers[1] = (st.questions[1].answer + 2) % 4;
      st.checked = { 0: true, 1: true };
      if (state === "checked") { st.answers[2] = (st.questions[2].answer + 1) % 4; st.checked[2] = true; }
      A.s.exam = st;
      A.s.demoChecked = st.checked;
    });
  };

  /* ---------------------------------------------------------------- render */
  A.isAdmin = function () { return !!(Store.isAdmin && Store.isAdmin()); };

  A.render = function () {
    if (!A.s.user) {
      el().innerHTML = A.viewAuth();
      return;
    }
    var body = "";
    switch (A.s.view) {
      case "builder": body = A.viewBuilder(); break;
      case "exam": body = A.viewExam(); break;
      case "results": body = A.viewResults(); break;
      case "review": body = A.viewReview(); break;
      case "recommend": body = A.viewRecommend(); break;
      case "bank": body = A.viewBank(); break;
      case "library": body = A.viewLibrary(); break;
      case "profile": body = A.viewProfile(); break;
      case "settings": body = A.viewSettings(); break;
      case "admin": body = A.viewAdmin(); break;
      default: body = A.viewHome();
    }
    el().innerHTML = A.shell(body) + A.dialogHtml();
    var cur = A.$('.nav [aria-current="page"]');
    if (cur && cur.scrollIntoView) { try { cur.scrollIntoView({ block: "nearest", inline: "center" }); } catch (e) {} }
    A.syncHead();
    if (A.s.view === "exam") A.syncTimer();
  };

  /* the sticky header wraps to two rows on a wide screen, so anything sticky
     under it has to know its real height, not the 60px brand row */
  A.syncHead = function () {
    var tb = A.$(".topbar");
    if (!tb) return;
    var h = Math.round(tb.getBoundingClientRect().height);
    if (h > 0) document.documentElement.style.setProperty("--head-h", h + "px");
  };
  window.addEventListener("resize", function () { A.syncHead(); });

  A.shell = function (body) {
    var demo = Store.isDemo() ? '<div class="demo-banner">' + (A.s.lang === "ar" ? "وضع العرض التجريبي — بيانات وهمية" : "Demo mode — sample data") + ' · <a data-act="demo:exit">' + (A.s.lang === "ar" ? "خروج" : "Exit") + "</a></div>" : "";
    return '<div class="shell">' + demo +
      '<header class="topbar"><div class="topbar-in">' +
        '<div class="brand"><span class="brand-mark">APTD</span><span>' + t("app.name") +
          "<small>" + t("app.tagline") + "</small></span></div>" +
        '<div class="spacer"></div>' +
        '<div class="lang-toggle" role="group" aria-label="Language">' +
          '<button data-act="lang:ar" aria-pressed="' + (A.s.lang === "ar") + '">ع</button>' +
          '<button data-act="lang:en" aria-pressed="' + (A.s.lang === "en") + '">EN</button>' +
        "</div>" +
        '<button class="usermenu" data-act="nav:profile" title="' + A.esc(A.s.user.name) + '">' +
          '<span class="avatar">' + A.esc((A.s.user.name || "?").trim().charAt(0).toUpperCase()) + "</span>" +
          "<span>" + A.esc(A.s.user.name) + "</span>" +
        "</button>" +
      "</div>" +
      '<nav class="nav">' + A.navBtn("home") + A.navBtn("builder") + A.navBtn("results") +
        A.navBtn("recommend") + A.navBtn("library") + A.navBtn("settings") +
        (A.isAdmin && A.isAdmin() ? A.navBtn("admin") : "") + "</nav>" +
      "</header>" +
      '<main class="container">' + body + "</main>" +
      (A.chatHtml ? A.chatHtml() : "") +
    "</div>";
  };

  A.navBtn = function (v) {
    var cur = (A.s.view === v) ? ' aria-current="page"' : "";
    return '<button data-act="nav:' + v + '"' + cur + ">" + t("nav." + v) + "</button>";
  };

  A.dialogHtml = function () {
    var d = A.s.dialog;
    if (!d) return "";
    return '<div class="scrim" data-act="dialog:close"><div class="sheet" data-stop="1" role="dialog" aria-modal="true">' +
      "<h3>" + A.esc(d.title) + "</h3><p>" + A.esc(d.body || "") + "</p>" +
      '<div class="sheet-actions">' +
        '<button class="btn" data-act="dialog:close">' + A.esc(d.cancel || t("common.cancel")) + "</button>" +
        '<button class="btn ' + (d.danger ? "btn-danger" : "btn-primary") + '" data-act="dialog:ok">' + A.esc(d.ok || t("common.ok")) + "</button>" +
      "</div></div></div>";
  };

  /* ---------------------------------------------------------------- auth */
  A.viewAuth = function () {
    var s = A.s, tab = s.authTab || "signin";

    return '<div class="auth-wrap">' +
      '<section class="auth-hero">' +
        '<div class="brand"><span class="brand-mark">APTD</span><span>' + t("app.name") + "<small>" + t("app.tagline") + "</small></span></div>" +
        "<div>" +
          "<h1>" + t("auth.heroTitle") + "</h1>" +
          '<p>' + t("auth.heroBody") + "</p>" +
        "</div>" +
        '<div class="auth-points">' +
          '<div class="auth-point"><i>1</i><span>' + t("auth.point1") + "</span></div>" +
          '<div class="auth-point"><i>2</i><span>' + t("auth.point2") + "</span></div>" +
          '<div class="auth-point"><i>3</i><span>' + t("auth.point3") + "</span></div>" +
        "</div>" +
      "</section>" +
      '<section class="auth-panel"><div class="auth-card card pad-lg">' +
        '<div class="row" style="justify-content:space-between;margin-block-end:14px">' +
          '<div class="lang-toggle"><button data-act="lang:ar" aria-pressed="' + (s.lang === "ar") + '">ع</button>' +
          '<button data-act="lang:en" aria-pressed="' + (s.lang === "en") + '">EN</button></div>' +
        "</div>" +
        "<h2>" + (tab === "create" ? t("auth.create") : tab === "reset" ? t("auth.reset") : t("auth.title")) + "</h2>" +
        '<p class="sub">' + (tab === "reset" ? t("auth.resetSub") : t("auth.sub")) + "</p>" +

        (s.newRecovery
          ? '<div class="card pad-lg" style="border-color:var(--brand-ring);background:var(--brand-soft);margin-block-end:14px">' +
              '<div class="card-title">' + t("auth.recoveryTitle") + "</div>" +
              '<div class="card-sub">' + t("auth.recoveryBody") + "</div>" +
              '<div class="mono" style="font-size:24px;font-weight:800;letter-spacing:.12em;margin-block:14px 6px" dir="ltr">' + A.esc(s.newRecovery.code) + "</div>" +
              '<div class="tiny muted" dir="ltr">' + A.esc(s.newRecovery.login) + "</div>" +
              '<button class="btn btn-primary btn-block" style="margin-block-start:14px" data-act="auth:recoveryDone">' + t("auth.recoveryDone") + "</button>" +
            "</div>"
          : "") +

        (tab === "reset"
          ? (s.noCode
            ? '<div class="hint" style="margin-block-end:12px">' + t("auth.noCodeBody") + "</div>" +
              '<form class="stack" data-form="resetdelete">' +
                '<div class="field"><label for="f-login">' + t("auth.email") + '</label><input class="input" id="f-login" name="login" autocomplete="username" placeholder="' + t("auth.emailPh") + '"></div>' +
                (s.authErr ? '<div class="err">' + A.esc(s.authErr) + "</div>" : "") +
                '<button class="btn btn-danger btn-block" type="submit">' + t("auth.deleteAccount") + "</button>" +
                '<button class="btn btn-sm btn-ghost" type="button" data-act="auth:tab:reset">' + t("common.cancel") + "</button>" +
              "</form>"
            : '<form class="stack" data-form="reset">' +
                '<div class="field"><label for="f-login">' + t("auth.email") + '</label><input class="input" id="f-login" name="login" autocomplete="username" placeholder="' + t("auth.emailPh") + '"></div>' +
                '<div class="field"><label for="f-code">' + t("auth.code") + '</label><input class="input" id="f-code" name="code" autocomplete="one-time-code" placeholder="' + t("auth.codePh") + '" dir="ltr"></div>' +
                '<div class="field"><label for="f-secret">' + t("auth.newPassword") + '</label><input class="input" id="f-secret" name="secret" type="password" autocomplete="new-password" placeholder="' + t("auth.passwordPh") + '"></div>' +
                (s.authErr ? '<div class="err">' + A.esc(s.authErr) + "</div>" : "") +
                '<button class="btn btn-primary btn-lg btn-block" type="submit">' + t("auth.resetBtn") + "</button>" +
                '<a class="small" data-act="auth:nocode" style="cursor:pointer">' + t("auth.noCode") + "</a>" +
              "</form>")
          : '<div class="seg" style="margin-block-end:14px">' +
              '<button data-act="auth:tab:signin" aria-pressed="' + (tab === "signin") + '">' + t("auth.signin") + "</button>" +
              '<button data-act="auth:tab:create" aria-pressed="' + (tab === "create") + '">' + t("auth.create") + "</button>" +
            "</div>" +
            '<form class="stack" data-form="auth">' +
              (tab === "create" ? '<div class="field"><label for="f-name">' + t("auth.name") + '</label><input class="input" id="f-name" name="name" autocomplete="name" placeholder="' + t("auth.namePh") + '"></div>' : "") +
              '<div class="field"><label for="f-login">' + t("auth.email") + '</label><input class="input" id="f-login" name="login" autocomplete="username" placeholder="' + t("auth.emailPh") + '"></div>' +
              '<div class="field"><label for="f-secret">' + t("auth.password") + '</label><input class="input" id="f-secret" name="secret" type="password" autocomplete="' + (tab === "create" ? "new-password" : "current-password") + '" placeholder="' + t("auth.passwordPh") + '"></div>' +
              (s.authErr ? '<div class="err">' + A.esc(s.authErr) + "</div>" : "") +
              '<button class="btn btn-primary btn-lg btn-block" type="submit">' + (tab === "create" ? t("auth.createBtn") : t("auth.signinBtn")) + "</button>" +
              (tab === "create" ? '<div class="hint">' + t("auth.openNote") + "</div>"
                                : '<a class="small" data-act="auth:tab:reset" style="cursor:pointer">' + t("auth.forgot") + "</a>") +
            "</form>") +
        '<p class="tiny muted" style="margin-block-start:16px">' + t("auth.footNote") + "</p>" +
        '<div class="divider"></div>' +
        '<span class="small muted">' + t("auth.noQuestionsYet") + "</span>" +
      "</div></section>" +
    "</div>";
  };

  /* ---------------------------------------------------------------- home */
  A.viewHome = function () {
    var r = A.s.results || [];
    var recs = Engine.recommendations(r);
    var n = r.length;
    var avg = n ? Math.round(r.reduce(function (a, x) { return a + x.pct; }, 0) / n) : 0;
    var best = n ? Math.max.apply(null, r.map(function (x) { return x.pct; })) : 0;
    var weakest = recs.priorities[0];
    var examOpen = A.s.exam && A.s.exam.questions && A.s.exam.questions.length;

    var domBars = Engine.DOMAINS.map(function (d) {
      var t1 = 0, c1 = 0;
      r.forEach(function (x) { var b = x.byDomain && x.byDomain[d.id]; if (b) { t1 += b.t; c1 += b.c; } });
      var acc = t1 ? Math.round(c1 / t1 * 100) : 0;
      return '<div class="bar-row"><span class="lbl">' + Engine.domainName(d.id) + "</span>" +
        '<span class="val">' + (t1 ? acc + "%" : "—") + "</span>" +
        '<div class="bar ' + d.color + '"><span style="width:' + (t1 ? acc : 0) + '%"></span></div></div>';
    }).join("");

    var recent = n ? r.slice(0, 5).map(function (x) {
      return '<div class="lrow"><div class="avatar" style="background:var(--line-2);color:var(--ink-2)">' + x.pct + "</div>" +
        '<div class="grow"><div class="ttl"><span class="num">' + x.correct + "/" + x.total + '</span> · ' + (x.mode === "immediate" ? t("builder.immediate") : t("builder.end")) + "</div>" +
        '<div class="meta">' + A.fmtDate(x.finishedAt) + " · " + Engine.fmtClock(x.usedSec) + "</div></div>" +
        '<button class="btn btn-sm" data-act="result:open:' + x.id + '">' + t("review.title") + "</button></div>";
    }).join("") : '<div class="empty"><div class="ic">' + A.icon("chart", 20) + "</div><b>" + t("home.noExams") + "</b><p>" + t("home.noExamsSub") + "</p></div>";

    return '<div class="page-head"><div><h1>' + t("home.hello", { name: A.esc(A.s.user.name.split(" ")[0]) }) + "</h1>" +
        '<p>' + t("home.sub") + "</p></div>" +
        '<button class="btn btn-primary" data-act="nav:builder">' + A.icon("plus") + " " + t("home.start") + "</button></div>" +
      '<div class="stack">' +
        (examOpen ? '<div class="card" style="border-color:#c7d0ff;background:var(--brand-soft)"><div class="row-wrap" style="justify-content:space-between">' +
          "<div><div class=\"card-title\">" + t("home.continue") + "</div>" +
          '<div class="card-sub">' + t("exam.answered", { a: A.countAnswered(), n: A.s.exam.questions.length }) + "</div></div>" +
          '<button class="btn btn-primary" data-act="exam:resume">' + A.icon("right") + " " + t("home.continue") + "</button></div></div>" : "") +
        '<div class="grid cols-4 stats">' +
          A.stat(t("home.exams"), n) +
          A.stat(t("home.avg"), avg + "<small>%</small>") +
          A.stat(t("home.best"), best + "<small>%</small>") +
          A.stat(t("home.answered"), recs.overall.t) +
        "</div>" +
        '<div class="grid cols-2">' +
          '<div class="card"><div class="card-title">' + t("home.byDomain") + '</div><div class="card-sub">' + t("home.byDomainSub") + "</div>" +
            '<div class="stack" style="gap:12px;margin-block-start:14px">' + domBars + "</div></div>" +
          (weakest ? '<div class="card"><div class="card-title">' + t("home.weakest") + '</div><div class="card-sub">' + t("home.weakestSub") + "</div>" +
            '<div class="stack" style="gap:10px;margin-block-start:14px">' +
              '<div class="row-wrap"><span class="badge ' + Engine.domainColor(weakest.domain) + '">' + Engine.domainName(weakest.domain) + "</span>" +
              '<span class="badge neutral">' + weakest.cap + "</span></div>" +
              '<div style="font-size:16px;font-weight:700">' + Engine.capName(weakest.cap) + "</div>" +
              '<div class="bar-row"><span class="lbl">' + t("recommend.acc") + '</span><span class="val">' + weakest.acc + "%</span>" +
              '<div class="bar bad"><span style="width:' + weakest.acc + '%"></span></div></div>' +
              '<div class="small muted">' + t("recommend.need", { m: weakest.wrong, t: weakest.seen }) + "</div>" +
              '<button class="btn btn-sm" data-act="rec:practice:' + weakest.cap + '">' + A.icon("target") + " " + t("recommend.practice") + "</button>" +
            "</div></div>"
          : '<div class="card"><div class="card-title">' + t("home.noData") + '</div><div class="card-sub">' + t("home.noDataSub") + "</div></div>") +
        "</div>" +
        '<div class="card"><div class="row" style="justify-content:space-between"><div class="card-title">' + t("home.recent") + "</div>" +
          (n ? '<button class="btn btn-sm btn-ghost" data-act="nav:results">' + t("nav.results") + "</button>" : "") + "</div>" +
          '<div style="margin-block-start:6px">' + recent + "</div></div>" +
      "</div>";
  };

  A.stat = function (k, v, note) {
    return '<div class="stat"><div class="stat-k">' + k + '</div><div class="stat-v">' + v + "</div>" +
      (note ? '<div class="stat-n">' + note + "</div>" : "") + "</div>";
  };

  A.fmtDate = function (ts) {
    try {
      return new Date(ts).toLocaleDateString(A.s.lang === "ar" ? "ar-EG" : "en-GB", { day: "numeric", month: "short", year: "numeric" });
    } catch (e) { return ""; }
  };

  A.countAnswered = function () {
    if (!A.s.exam) return 0;
    return A.s.exam.answers.filter(function (a) { return a != null; }).length;
  };

  /* ---------------------------------------------------------------- builder */
  A.viewBuilder = function () {
    var o = A.s.opts;
    var bank = A.s.bank || [];
    /* a real exam counts only questions tied to a source the person uploaded;
       the sample items are a preview and are counted separately */
    var mine = bank.filter(function (q) { return q.src !== "sample" && q.sourceId; });
    var avail = mine.filter(function (q) {
      return (o.lang === "mixed" || q.lang === o.lang) &&
        o.domains.indexOf(q.domain || Engine.domainOf(q.cap)) > -1 &&
        o.caps.indexOf(q.cap) > -1;
    }).length;
    var notice = A.s.builderNotice;

    var domainCards = Engine.DOMAINS.map(function (d) {
      var on = o.domains.indexOf(d.id) > -1;
      var cnt = mine.filter(function (q) { return (q.domain || Engine.domainOf(q.cap)) === d.id && (o.lang === "mixed" || q.lang === o.lang); }).length;
      return '<button class="pick ck-row' + (cnt ? "" : " ck-empty") + '" data-act="builder:domain:' + d.id + '"' +
        ' role="checkbox" aria-checked="' + on + '" aria-label="' + A.esc(Engine.domainName(d.id)) + '">' +
        '<div class="t"><span class="ck' + (on ? " on" : "") + '" aria-hidden="true">' + (on ? A.icon("check", 12) : "") + "</span>" +
        '<span class="badge ' + d.color + '">' + d.weight + "%</span></div>" +
        '<div style="font-weight:700;font-size:13.5px">' + Engine.domainName(d.id) + "</div>" +
        '<div class="d">' + t("domain." + d.id + ".d") + "</div>" +
        '<div class="w tiny ' + (cnt ? "muted" : "") + '"' + (cnt ? "" : ' style="color:var(--warn);font-weight:650"') + ">" +
          (cnt ? cnt + " " + (A.s.lang === "ar" ? "سؤال" : "questions") : t("builder.zeroDomain")) + "</div>" +
        "</button>";
    }).join("");

    var allDomains = o.domains.length === Engine.DOMAINS.length;

    var capGroups = Engine.DOMAINS.filter(function (d) { return o.domains.indexOf(d.id) > -1; }).map(function (d) {
      var chips = d.caps.map(function (c) {
        var on = o.caps.indexOf(c) > -1;
        var cnt = mine.filter(function (q) { return q.cap === c && (o.lang === "mixed" || q.lang === o.lang); }).length;
        return '<button class="chip" data-act="builder:cap:' + c + '" aria-pressed="' + on + '">' +
          '<span class="mono" style="font-size:10.5px;opacity:.65">' + c + "</span>" + Engine.capName(c) +
          '<span class="tiny muted" style="font-weight:700">' + cnt + "</span></button>";
      }).join("");
      return '<div style="margin-block-start:12px"><div class="row-wrap" style="justify-content:space-between">' +
        '<div class="section-label">' + Engine.domainName(d.id) + "</div>" +
        '<div class="row" style="gap:6px">' +
          '<button class="btn btn-sm btn-ghost" data-act="builder:caps:' + d.id + ':all">' + t("builder.all") + "</button>" +
          '<button class="btn btn-sm btn-ghost" data-act="builder:caps:' + d.id + ':none">' + t("builder.none") + "</button>" +
        "</div></div>" +
        '<div class="row-wrap" style="gap:7px;margin-block-start:8px">' + chips + "</div></div>";
    }).join("");

    var langName = o.lang === "mixed" ? t("builder.mixed") : (o.lang === "ar" ? "العربية" : "English");

    /* one start control on this screen: these presets only fill in the length,
       the timing and the scope. They never start anything themselves. */
    var isQuick = o.count === 25 && o.duration === 30;
    var isMock = o.count === 115 && o.duration === 120;
    var presetCard = '<div class="card"><div class="card-title">' + t("builder.preset") + "</div>" +
      '<div class="card-sub">' + t("builder.presetSub") + "</div>" +
      '<div class="seg" style="margin-block-start:10px;max-width:560px">' +
        '<button data-act="builder:preset:quick" aria-pressed="' + isQuick + '">' + t("builder.presetQuick") + "</button>" +
        '<button data-act="builder:preset:mock" aria-pressed="' + isMock + '">' + t("builder.presetMock") + "</button>" +
      "</div>" +
      (avail && avail < o.count ? '<div class="tiny" style="color:var(--warn);margin-block-start:8px">' + t("builder.mockShort", { n: avail }) + "</div>" : "") +
      "</div>";

    var noticeCard = notice ? '<div class="card" style="border-color:var(--warn-line);background:var(--warn-soft)">' +
      '<div class="card-title" style="color:var(--warn)">' + t("builder.noSources") + "</div>" +
      '<div class="card-sub" style="color:var(--ink-2)">' + t("builder.noSourcesSub") + "</div>" +
      (notice.empty && notice.empty.length ? '<div class="row-wrap" style="gap:6px;margin-block-start:10px">' +
        notice.empty.map(function (c) { return '<span class="badge warn">' + A.codeChip(c) + " " + Engine.capName(c) + "</span>"; }).join("") + "</div>" : "") +
      '<div class="row-wrap" style="gap:8px;margin-block-start:12px">' +
        '<label class="btn btn-primary btn-sm" for="srcFile" style="cursor:pointer">' + A.icon("upload", 14) + " " + t("builder.upload") + "</label>" +
        '<input type="file" id="srcFile" class="hide" data-file="src" accept=".pdf,.txt,.docx">' +

      "</div>" +
      "</div>" : "";

    var sourceCard = '<div class="card"><div class="row-wrap" style="justify-content:space-between;gap:10px">' +
      '<div style="flex:1 1 240px"><div class="card-title">' + t("builder.sources") + "</div>" +
      '<div class="card-sub">' + (mine.length ? t("builder.fromSources", { n: mine.length }) : t("builder.noSources")) + "</div></div>" +
      '<div class="row" style="gap:8px">' +
        '<label class="btn btn-sm" for="srcFile2" style="cursor:pointer">' + A.icon("upload", 14) + " " + t("builder.upload") + "</label>" +
        '<input type="file" id="srcFile2" class="hide" data-file="src" accept=".pdf,.txt,.docx">' +
        '<button class="btn btn-sm btn-ghost" data-act="nav:library">' + t("builder.openSources") + "</button>" +

      "</div></div>" +
      "</div>";

    return '<div class="page-head"><div><h1>' + t("builder.title") + '</h1><p>' + t("builder.sub") + "</p></div></div>" +
      '<div class="stack">' + noticeCard + sourceCard + presetCard +
        '<div class="card"><div class="card-title">' + t("builder.lang") + '</div>' +
          '<div class="seg" style="margin-block-start:10px;max-width:420px">' +
            '<button data-act="builder:lang:ar" aria-pressed="' + (o.lang === "ar") + '">العربية</button>' +
            '<button data-act="builder:lang:en" aria-pressed="' + (o.lang === "en") + '">English</button>' +
            '<button data-act="builder:lang:mixed" aria-pressed="' + (o.lang === "mixed") + '">' + t("builder.mixed") + "</button>" +
          "</div></div>" +

        '<div class="card"><div class="row-wrap" style="justify-content:space-between;gap:10px">' +
          '<div><div class="card-title">' + t("builder.domains") + '</div><div class="card-sub">' + t("builder.domainsSub") + "</div></div>" +
          '<button class="btn btn-sm ' + (allDomains ? "btn-primary" : "btn-ghost") + '" data-act="builder:domains:' + (allDomains ? "none" : "all") + '"' +
            ' role="checkbox" aria-checked="' + allDomains + '">' +
            '<span class="ck' + (allDomains ? " on" : "") + '" aria-hidden="true">' + (allDomains ? A.icon("check", 12) : "") + "</span> " +
            t("builder.selectAll") + "</button></div>" +
          '<div class="grid cols-3" style="margin-block-start:12px">' + domainCards + "</div></div>" +

        '<div class="card"><div class="card-title">' + t("builder.caps") + '</div><div class="card-sub">' + t("builder.capsSub") + "</div>" +
          capGroups + "</div>" +

        '<div class="grid cols-2">' +
          '<div class="card"><div class="row" style="justify-content:space-between">' +
            '<div><div class="card-title">' + t("builder.count") + '</div><div class="card-sub">' + t("builder.countSub") + "</div></div>" +
            '<div style="font-size:24px;font-weight:800;font-variant-numeric:tabular-nums" id="countVal">' + o.count + "</div></div>" +
            '<input type="range" min="5" max="115" step="5" value="' + o.count + '" data-bind="count" style="margin-block-start:16px">' +
            '<div class="row-wrap" style="gap:6px;margin-block-start:10px">' +
              [10, 25, 50, 115].map(function (n) { return '<button class="btn btn-sm" data-act="builder:count:' + n + '">' + n + "</button>"; }).join("") +
            "</div></div>" +
          '<div class="card"><div class="row" style="justify-content:space-between">' +
            '<div><div class="card-title">' + t("builder.duration") + '</div><div class="card-sub">' + t("builder.durationSub") + "</div></div>" +
            '<div style="font-size:24px;font-weight:800;font-variant-numeric:tabular-nums" id="durVal">' + o.duration + '<small style="font-size:13px;font-weight:600;color:var(--muted)"> ' + t("common.min") + "</small></div></div>" +
            '<input type="range" min="5" max="120" step="5" value="' + o.duration + '" data-bind="duration" style="margin-block-start:16px">' +
            '<div class="small muted" style="margin-block-start:10px">' + t("builder.est", { s: o.count ? (o.duration * 60 / o.count).toFixed(0) + "s" : "—" }) + "</div></div>" +
        "</div>" +

        '<div class="card"><div class="card-title">' + t("builder.mode") + '</div>' +
          '<div class="grid cols-2" style="margin-block-start:12px">' +
            '<button class="pick" data-act="builder:mode:immediate" aria-pressed="' + (o.mode === "immediate") + '">' +
              '<div class="t"><span>' + t("builder.immediate") + "</span>" + (o.mode === "immediate" ? '<span class="w">' + A.icon("check", 15) + "</span>" : "") + "</div>" +
              '<div class="d">' + t("builder.immediateD") + "</div></button>" +
            '<button class="pick" data-act="builder:mode:end" aria-pressed="' + (o.mode === "end") + '">' +
              '<div class="t"><span>' + t("builder.end") + "</span>" + (o.mode === "end" ? '<span class="w">' + A.icon("check", 15) + "</span>" : "") + "</div>" +
              '<div class="d">' + t("builder.endD") + "</div></button>" +
          "</div></div>" +

        '<div class="summary-bar"><div class="summary-in">' +
          '<div class="facts"><span><b>' + o.count + "</b> " + (A.s.lang === "ar" ? "سؤال" : "questions") + "</span>" +
          "<span><b>" + o.duration + "</b> " + t("common.min") + "</span><span><b>" + langName + "</b></span>" +
          "<span>" + avail + " " + (A.s.lang === "ar" ? "متاح" : "available") + "</span></div>" +
          '<div class="spacer"></div>' +
          '<button class="btn btn-primary btn-lg" data-act="builder:start"' + (avail ? "" : " disabled") + ">" + A.icon("right") + " " + t("builder.start") + "</button>" +
          (avail ? "" : '<div class="tiny muted" style="margin-block-start:6px">' + t("builder.needSource") + "</div>") +
        "</div></div>" +
        (avail ? (avail < o.count ? '<div class="card" style="border-color:var(--warn-line);background:var(--warn-soft)"><div class="small" style="color:var(--warn);font-weight:600">' + t("builder.limited", { n: avail }) + "</div></div>" : "")
               : '<div class="card"><div class="empty"><div class="ic">' + A.icon("book", 20) + "</div><b>" + t("builder.noQuestions") + "</b><p>" + t("builder.noQuestionsSub") + "</p></div></div>") +
      "</div>";
  };

  return A;
})();
