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
          '<button class="btn btn-sm btn-ghost" data-act="admin:toggle:' + r.id + ':' + (r.disabled ? "0" : "1") + '">' +
            (r.disabled ? t("admin.enable") : t("admin.disable")) + "</button>" +
          '<button class="btn btn-sm btn-ghost" data-act="admin:reset:' + r.id + '">' + t("admin.reset") + "</button>" +
        "</div></td></tr>";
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
      "</div>" +
      A.adminPublishCard();
  };


  /* Publish my setup to everyone: one shared document that every other account
     adopts on its next load. The confirm states what goes out, because it
     replaces the copy that is already published. */
  A.adminPublishCard = function () {
    if (!window.Shared) return "";
    var sum = Shared.summary();
    var m = Shared.meta();
    var when = m && m.publishedAt ? new Date(m.publishedAt).toLocaleString(s.lang === "ar" ? "ar" : "en") : "";
    var line = sum.questions + " " + t("admin.pubQuestions") + " · " + sum.sources + " " + t("admin.pubSources") +
      " · " + sum.instrLines + " " + t("admin.pubInstr") + " · " + sum.scopeLines + " " + t("admin.pubScope");
    return '<div class="card" style="margin-block-start:16px"><div class="card-title">' + t("admin.pubTitle") + '</div>' +
      '<div class="card-sub">' + t("admin.pubSub") + "</div>" +
      '<div class="tiny" style="margin-block-start:10px">' + A.esc(t("admin.pubWillSend")) + "</div>" +
      '<div class="tiny muted" style="margin-block-start:4px">' + A.esc(line) + "</div>" +
      (when ? '<div class="tiny muted" style="margin-block-start:4px">' + A.esc(t("admin.pubLast") + " " + when) + "</div>" : "") +
      (function () {
        var ps = (window.Shared && Shared.pubState) ? Shared.pubState() : null;
        if (!ps) return "";
        var at = ps.at ? new Date(ps.at).toLocaleString(s.lang === "ar" ? "ar" : "en") : "";
        return ps.ok
          ? '<div class="tiny" style="margin-block-start:8px;color:var(--ok,#15803d)">' + A.esc(t("admin.pubOkLine") + " " + at) + "</div>"
          : '<div class="tiny" style="margin-block-start:8px;color:var(--danger,#dc2626)">' + A.esc(t("admin.pubFailLine") + " " + at + ": " + ps.error) + "</div>";
      })() +
      '<div class="row" style="margin-block-start:12px"><button class="btn btn-primary btn-sm" data-act="admin:publish">' + t("admin.pubBtn") + "</button></div></div>";
  };

  document.addEventListener("click", function (e) {
    var node = e.target.closest("[data-act]");
    if (!node) return;
    var p = node.getAttribute("data-act").split(":");
    if (p[0] !== "admin") return;
    if (p[1] === "publish") {
      var sum = Shared.summary();
      A.s.dialog = {
        title: t("admin.pubConfirmTitle"),
        body: sum.questions + " " + t("admin.pubQuestions") + ", " + sum.sources + " " + t("admin.pubSources") +
              ", " + sum.instrLines + " " + t("admin.pubInstr") + ", " + sum.scopeLines + " " + t("admin.pubScope") +
              ". " + t("admin.pubConfirmBody"),
        ok: t("admin.pubBtn"),
        onOk: function () {
          Shared.publish().then(function () {
            A.toast(t("admin.pubDone"));
            A.render();
          }).catch(function (err) {
            if (Shared.publishFail) Shared.publishFail(err);
            A.toast(err.message || String(err));
            A.render();
          });
        }
      };
      A.render();
      return;
    }
    if (p[1] === "reload") { A.adminRows = null; A.loadAdmin(); return; }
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
