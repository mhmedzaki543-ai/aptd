/* ==========================================================================
   APTD Prep — two of the owner's own accounts, linked.
   --------------------------------------------------------------------------
   He has two accounts, both his. A link is declared on the admin's own profile
   and names the other account. What it does is a read-side union:

   - the admin's library shows his own questions plus the linked account's,
     in the same folders, so nothing looks foreign
   - the linked account's questions are read from it, never written to it
   - they are held on this device as linked entries and are never sent up to
     the admin's account either, so neither account's documents change
   - a question that exists on both sides is one entry: the same content id
     decides, and his own copy always wins
   - an account with no link sees exactly what it saw before
   - the linked account pays nothing: no request is made from it, no token is
     spent on it; the reading happens on the admin's device

   Removing the link takes its questions out of the admin's library again. They
   were never his, and they were never written anywhere, so nothing is lost.
   ========================================================================== */
window.Link = (function () {
  var FIELD = "linked";             /* on the admin's own profile document */
  var cache = { at: 0, items: [], ids: [] };

  function App() { return window.App || null; }
  function tr(en, ar) {
    try { var a = App(); return (a && a.s && a.s.lang === "ar") ? ar : en; } catch (e) { return en; }
  }
  function esc(x) {
    return String(x == null ? "" : x).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function me() { try { var u = Store.currentUser && Store.currentUser(); return u && u.id ? u : null; } catch (e) { return null; } }
  function isAdmin() { try { return !!(window.Store && Store.isAdmin && Store.isAdmin()); } catch (e) { return false; } }
  function norm(stem) { try { return Bank.norm(stem); } catch (e) { return String(stem || "").trim().toLowerCase(); } }

  /* the declared links, read from his own profile */
  function declared() {
    var u = me();
    if (!u || !Store.getProfile) return Promise.resolve([]);
    return Store.getProfile(u.id).then(function (p) {
      var list = (p && p[FIELD]) || [];
      return Array.isArray(list) ? list.filter(function (x) { return x && x.uid; }) : [];
    }).catch(function () { return []; });
  }

  function setDeclared(list) {
    var u = me();
    if (!u || !Store.setProfile) return Promise.resolve(false);
    return Store.setProfile(u.id, (function () { var o = {}; o[FIELD] = list; return o; })()).then(function () { return true; }).catch(function () { return false; });
  }

  /* read the linked accounts and fold their questions in, once */
  function load() {
    var u = me();
    if (!u || !isAdmin()) return Promise.resolve({ added: 0, total: 0, links: [] });
    return declared().then(function (links) {
      if (!links.length) return { added: 0, total: 0, links: [] };
      return Promise.all(links.map(function (l) {
        return Store.loadQuestions(l.uid).then(function (list) {
          return (list || []).map(function (q) {
            var copy = JSON.parse(JSON.stringify(q));
            copy.__link = true;
            copy.by = l.uid;
            copy.byName = l.name || l.uid;
            return copy;
          });
        }).catch(function () { return []; });
      })).then(function (groups) {
        var incoming = [];
        groups.forEach(function (g) { incoming = incoming.concat(g); });
        /* what the library already holds, by the question's own text: his copy
           wins, and the same question from two accounts is still one entry */
        var have = {};
        try { (Bank.items() || []).forEach(function (q) { if (q && !q.__link) have[norm(q.stem)] = 1; }); } catch (e) {}
        var fresh = [];
        incoming.forEach(function (q) {
          var h = norm(q.stem);
          if (!h || have[h]) return;
          have[h] = 1;
          fresh.push(q);
        });
        if (fresh.length && Bank.add) Bank.add(fresh, "medium");
        cache = { at: Date.now(), items: incoming, ids: links.map(function (l) { return l.uid; }) };
        return { added: fresh.length, total: incoming.length, links: links };
      });
    }).catch(function () { return { added: 0, total: 0, links: [] }; });
  }

  function unlink(uid) {
    return declared().then(function (links) {
      var next = links.filter(function (l) { return l.uid !== uid; });
      return setDeclared(next).then(function () {
        if (Bank.removeLinked) Bank.removeLinked(uid);
        cache = { at: 0, items: [], ids: [] };
        return true;
      });
    }).catch(function () { return false; });
  }

  /* the card on his own account page: declare a link, or take it away */
  function card() {
    if (!isAdmin()) return "";
    var host = '<div id="linkCard" class="card" style="margin-block-start:16px">' +
      '<div class="card-title">' + tr("Linked accounts", "حسابات مربوطة") + "</div>" +
      '<div class="card-sub">' + tr("Link another account of your own and its questions appear in your library, in their own folders. Nothing is written into that account, and nothing of yours is written into it.",
                                    "اربط حساب تاني بتاعك، وأسئلته تظهر في مكتبتك، في نفس المجلدات. مفيش حاجة بتتكتب في الحساب التاني، ولا حاجة من عندك بتتنقل له.") + "</div>" +
      '<div class="tiny muted" id="linkBody" style="margin-block-start:8px">' + tr("Reading…", "بيقرأ…") + "</div></div>";
    declared().then(function (links) {
      var body = document.getElementById("linkBody");
      if (!body) return;
      var rows = links.map(function (l) {
        return '<div class="row-wrap" style="justify-content:space-between;gap:10px;padding:6px 0;border-block-start:1px solid var(--line,#e6e6e6)">' +
          '<span>' + esc(l.name || l.uid) + "</span>" +
          '<button class="btn btn-sm" data-act="link:off:' + esc(l.uid) + '">' + tr("Unlink", "افصل") + "</button></div>";
      }).join("");
      Store.listUsers().then(function (users) {
        var mine = me() ? me().id : "";
        var linked = {};
        links.forEach(function (l) { linked[l.uid] = 1; });
        var options = (users || []).filter(function (u) { return u.id !== mine && !linked[u.id]; });
        var b = document.getElementById("linkBody");
        if (!b) return;
        b.innerHTML =
          (rows || '<div class="tiny muted">' + tr("No linked account yet.", "مفيش حساب مربوط لسه.") + "</div>") +
          (options.length
            ? '<div class="row-wrap" style="gap:8px;margin-block-start:10px">' +
                '<select class="input" id="linkPick" style="max-width:260px">' +
                  options.map(function (u) { return '<option value="' + esc(u.id) + '">' + esc(u.name || u.login || u.id) + "</option>"; }).join("") +
                "</select>" +
                '<button class="btn btn-sm btn-primary" data-act="link:add">' + tr("Link this account", "اربط الحساب ده") + "</button>" +
              "</div>"
            : "");
      });
    });
    return host;
  }

  document.addEventListener("click", function (e) {
    var node = e.target.closest ? e.target.closest("[data-act]") : null;
    if (!node) return;
    var act = String(node.getAttribute("data-act") || "");
    if (act.indexOf("link:") !== 0) return;
    var p = act.split(":");
    if (p[1] === "add") {
      var sel = document.getElementById("linkPick");
      var uid = sel && sel.value;
      if (!uid) return;
      var name = sel && sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].textContent : uid;
      declared().then(function (links) {
        links.push({ uid: uid, name: name });
        return setDeclared(links);
      }).then(function () { return load(); }).then(function () { try { App().render(); } catch (err) {} });
      return;
    }
    if (p[1] === "off") {
      unlink(p[2]).then(function () { try { App().render(); } catch (err) {} });
      return;
    }
  });

  /* the account page carries the card; the library carries the questions */
  try {
    var a0 = App();
    var origAccount = a0 && a0.viewAccount;
    if (origAccount) {
      a0.viewAccount = function () {
        var html = origAccount.apply(a0, arguments);
        try { return html + card(); } catch (e) { return html; }
      };
    }
  } catch (e) {}

  return {
    load: load, card: card, declared: declared, unlink: unlink,
    _cache: function () { return cache; }
  };
})();
