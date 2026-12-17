/* ==========================================================================
   APTD Prep — owner dashboard.
   Visible only to the Google address listed in APTD_CONFIG.adminEmails, and
   enforced in firestore.rules as well: the rules check the signed-in email,
   so hiding the tab is convenience, not the security boundary.
   ========================================================================== */
(function () {
  var A = window.App, s = A.s;

  A.adminRows = null;
  A.adminErr = "";
  A.adminOpen = null;      /* which account's shared files are showing */
  A.adminFiles = null;     /* [{file, count}] for that account */
  A.adminAsk = null;       /* {file, count} waiting on a confirm */

  A.loadAdmin = function () {
    if (!A.isAdmin || !A.isAdmin()) return Promise.resolve();
    return Store.adminUsers().then(function (rows) {
      A.adminRows = rows || [];
      A.adminErr = "";
      A.render();
    }).catch(function (e) {
      A.adminErr = e.message || String(e);
      A.adminRows = [];
      A.render();
    });
  };

  function tr(en, ar) { return s.lang === "ar" ? ar : en; }

  function fmt(ts) {
    if (!ts) return "—";
    try { return new Date(ts).toLocaleDateString(s.lang === "ar" ? "ar" : "en", { year: "numeric", month: "short", day: "numeric" }); }
    catch (e) { return "—"; }
  }

  A.viewAdmin = function () {
    if (!A.isAdmin || !A.isAdmin()) {
      return '<div class="card pad-lg"><div class="empty"><div class="ic">' + A.icon("lock", 20) + "</div><b>" +
        t("admin.notAdmin") + "</b></div></div>";
    }
    if (A.adminRows == null) {
      A.loadAdmin();
      return '<div class="page-head"><div><h1>' + t("admin.title") + "</h1><p>" + t("admin.sub") + "</p></div></div>" +
        '<div class="card pad-lg"><div class="empty"><b>' + t("admin.loading") + "</b></div></div>";
    }

    var rows = A.adminRows;
    var active = rows.filter(function (r) { return !r.disabled; }).length;
    var exams = rows.reduce(function (n, r) { return n + (r.exams > 0 ? r.exams : 0); }, 0);

    var body = rows.map(function (r) {
      var isMe = A.s.user && (A.s.user.login || "").toLowerCase() === (r.email || "").toLowerCase();
      return '<tr>' +
        '<td><div style="font-weight:650">' + A.esc(r.name || "—") + (isMe ? ' <span class="badge neutral tiny">' + t("admin.you") + "</span>" : "") + "</div>" +
          '<div class="tiny muted" style="unicode-bidi:plaintext">' + A.esc(r.email || "—") + "</div></td>" +
        '<td class="num">' + fmt(r.createdAt) + "</td>" +
        '<td class="num">' + (r.exams < 0 ? "—" : r.exams) + "</td>" +
        '<td class="num">' + (r.questions == null ? "—" : r.questions) + "</td>" +
        '<td>' + A.esc(r.uploads && r.uploads.length ? r.uploads.join(", ") : "—") + "</td>" +
        '<td class="num">' + (r.lastAt ? fmt(r.lastAt) : "—") + "</td>" +
        '<td><span class="badge ' + (r.disabled ? "bad" : "ok") + '">' + (r.disabled ? t("admin.disabled") : t("admin.active")) + "</span></td>" +
        '<td><div class="row" style="gap:6px;justify-content:flex-end">' +
          '<button class="btn btn-sm btn-ghost" data-act="admin:pf:' + r.id + '">' + tr("Shared files", "ملفات مشتركة") + "</button>" +
          '<button class="btn btn-sm btn-ghost" data-act="admin:toggle:' + r.id + ':' + (r.disabled ? "0" : "1") + '">' +
            (r.disabled ? t("admin.enable") : t("admin.disable")) + "</button>" +
          '<button class="btn btn-sm btn-ghost" data-act="admin:reset:' + r.id + '">' + t("admin.reset") + "</button>" +
        "</div></td></tr>" +
        (A.adminOpen === r.id ? '<tr><td colspan="8" style="background:var(--surface-2)">' + poolFilesHtml(r.id) + "</td></tr>" : "");
    }).join("");

    return '<div class="page-head"><div><h1>' + t("admin.title") + "</h1><p>" + t("admin.sub") + "</p></div>" +
      '<button class="btn btn-sm btn-ghost" data-act="admin:reload">' + A.icon("refresh", 14) + " " + t("admin.reload") + "</button></div>" +
      (A.adminErr ? '<div class="err" style="margin-block-end:12px">' + A.esc(A.adminErr) + "</div>" : "") +
      (Store.mode() !== "firebase" ? '<div class="hint" style="margin-block-end:12px">' + t("admin.localNote") + "</div>" : "") +
      '<div class="grid cols-3 stats" style="margin-block-end:16px">' +
        A.stat(t("admin.users"), rows.length) +
        A.stat(t("admin.activeCount"), active) +
        A.stat(t("admin.examsCount"), exams) +
      "</div>" +
      '<div class="card"><div class="card-title">' + t("admin.users") + "</div>" +
        '<div class="tbl-wrap" style="margin-block-start:10px"><table class="tbl"><thead><tr>' +
        "<th>" + t("admin.person") + "</th><th>" + t("admin.joined") + "</th><th>" + t("admin.exams") + "</th><th>" + t("admin.questions") + "</th><th>" + t("admin.uploads") + "</th><th>" + t("admin.last") + "</th><th>" + t("admin.status") + "</th><th></th>" +
        "</tr></thead><tbody>" + (body || '<tr><td colspan="8" class="tiny muted">' + t("admin.empty") + "</td></tr>") + "</tbody></table></div></div>" +
      '<div class="grid cols-2" style="margin-block-start:16px">' +
        '<div class="card"><div class="card-title">' + t("admin.bankTitle") + '</div><div class="card-sub">' + t("admin.bankSub") + "</div>" +
          '<div class="row" style="margin-block-start:12px"><button class="btn btn-sm" data-act="admin:bank">' + A.icon("book", 14) + " " + t("admin.openBank") + "</button></div></div>" +
        '<div class="card"><div class="card-title">' + t("admin.settingsTitle") + '</div><div class="card-sub">' + t("admin.settingsSub") + "</div>" +
          '<div class="row" style="margin-block-start:12px"><button class="btn btn-sm btn-ghost" data-act="nav:settings">' + t("nav.settings") + "</button></div></div>" +
      "</div>";
  };


  /* The questions one account has in the shared pool, file by file. Deleting
     a file here takes its rows out of the pool for everyone; the copies other
     accounts adopted are marked as published and go on their next load. */
  function poolFilesHtml(uid) {
    var rows = A.adminFiles;
    if (!rows) return '<div class="tiny muted" style="padding:10px 4px">' + tr("Reading the pool…", "بيقرأ الأسئلة المشتركة…") + "</div>";
    if (!rows.length) return '<div class="tiny muted" style="padding:10px 4px">' + tr("This account has nothing in the shared pool.", "الحساب ده مفيهوش حاجة في الأسئلة المشتركة.") + "</div>";
    return rows.map(function (x, i) {
      var asking = A.adminAsk && A.adminAsk.file === x.file;
      return '<div class="row-wrap" style="justify-content:space-between;gap:10px;padding:8px 4px;border-block-end:1px solid var(--line)">' +
        '<span style="font-size:13px" dir="auto">' + A.esc(x.file) + ' <span class="tiny muted">· ' + x.count + " " + tr(x.count === 1 ? "question" : "questions", "سؤال") + "</span></span>" +
        (asking
          ? '<span class="row" style="gap:6px">' +
              '<button class="btn btn-sm btn-danger" data-act="admin:pfok">' + tr("Delete from the pool", "احذف من المشترك") + "</button>" +
              '<button class="btn btn-sm btn-ghost" data-act="admin:pfcancel">' + tr("Cancel", "إلغاء") + "</button></span>"
          : '<button class="btn btn-sm btn-ghost" data-act="admin:pfdel:' + i + '">' + A.icon("trash", 14) + "</button>") +
        "</div>" +
        (asking
          ? '<div class="tiny" style="padding:6px 4px 10px;color:var(--bad)">' +
              A.esc(tr("Deletes " + x.count + " question(s) of this file from the shared pool for everyone. Colleagues' copies go on their next load. This cannot be undone.",
                       "بيحذف " + x.count + " سؤال من الملف ده من الأسئلة المشتركة عند الجميع. نسخ الزمايل بتتمسح مع التحميل اللي بعده. مفيش رجوع.")) + "</div>"
          : "");
    }).join("");
  }

  /* Publish my setup to everyone: one shared document that every other account
     adopts on its next load. The confirm states what goes out, because it
     replaces the copy that is already published. */
  document.addEventListener("click", function (e) {
    var node = e.target.closest("[data-act]");
    if (!node) return;
    var p = node.getAttribute("data-act").split(":");
    if (p[0] !== "admin") return;
    if (p[1] === "reload") { A.adminRows = null; A.loadAdmin(); return; }
    if (p[1] === "pf") {
      var who = p[2];
      A.adminOpen = A.adminOpen === who ? null : who;
      A.adminAsk = null; A.adminFiles = null;
      A.render();
      if (A.adminOpen && window.Shared && Shared.poolFiles) {
        Shared.poolFiles(who).then(function (list) {
          if (A.adminOpen !== who) return;
          A.adminFiles = list || [];
          A.render();
        });
      }
      return;
    }
    if (p[1] === "pfdel") {
      var row = (A.adminFiles || [])[parseInt(p[2], 10)];
      if (!row) return;
      A.adminAsk = { file: row.file, count: row.count };
      A.render();
      return;
    }
    if (p[1] === "pfcancel") { A.adminAsk = null; A.render(); return; }
    if (p[1] === "pfok") {
      var ask = A.adminAsk, who2 = A.adminOpen;
      A.adminAsk = null;
      if (!ask) return;
      Shared.deletePoolFile(ask.file, who2).then(function (r) {
        A.toast((r && r.error) ? r.error : t("admin.resetDone"));
        A.adminFiles = null;
        return Shared.poolFiles(who2).then(function (list) { A.adminFiles = list || []; A.render(); });
      }).catch(function (err) { A.toast((err && err.message) || String(err)); });
      return;
    }
    if (p[1] === "bank") { A.s.libTab = "bank"; A.go("library"); return; }
    if (p[1] === "toggle") {
      var id = p[2], off = p[3] === "1";
      Store.setUserDisabled(id, off).then(function () {
        A.toast(t(off ? "admin.disabledDone" : "admin.enabledDone"));
        A.adminRows = null; A.loadAdmin();
      }).catch(function (err) { A.toast(err.message || String(err)); });
      return;
    }
    if (p[1] === "reset") {
      if (!window.confirm(t("admin.resetAsk"))) return;
      Store.resetUser(p[2]).then(function () {
        A.toast(t("admin.resetDone"));
        A.adminRows = null; A.loadAdmin();
      }).catch(function (err) { A.toast(err.message || String(err)); });
      return;
    }
  });
})();
