/* ==========================================================================
   APTD Prep — every account's questions in the owner's library, by itself.
   --------------------------------------------------------------------------
   No card, no picker, no link to declare, nothing to press. If the account
   signed in is the owner's, this reads the other accounts' questions and folds
   them into his own library, in the folders they came from. If it is anyone
   else's, it does nothing at all.

   The safety is the same as before:
   - read only: nothing is written into another account's documents
   - nothing is sent up from here either: these entries are marked, and the
     sync skips them, so his own account's documents do not change
   - a question is one entry whatever account it came from, decided by its own
     text; his own copy always wins
   - every other account sees exactly what it saw before
   - the accounts being read pay nothing: the reading happens on his device
   ========================================================================== */
window.Collect = (function () {
  var EVERY_MS = 5 * 60 * 1000;    /* while the page is open */
  var GAP_MS = 45 * 1000;          /* never twice in a row faster than this */
  var last = 0, busy = false, lastResult = { added: 0, seen: 0, at: 0 };

  function App() { return window.App || null; }
  function isAdmin() { try { return !!(window.Store && Store.isAdmin && Store.isAdmin()); } catch (e) { return false; } }
  function me() { try { var u = Store.currentUser && Store.currentUser(); return u && u.id ? u.id : ""; } catch (e) { return ""; } }
  function norm(stem) { try { return Bank.norm(stem); } catch (e) { return String(stem || "").trim().toLowerCase(); } }

  function run() {
    if (busy || !isAdmin()) return Promise.resolve(lastResult);
    if (Date.now() - last < GAP_MS) return Promise.resolve(lastResult);
    var mine = me();
    if (!mine || !Store.listUsers || !Store.loadQuestions) return Promise.resolve(lastResult);
    busy = true;
    last = Date.now();
    return Store.listUsers().then(function (users) {
      var others = (users || []).filter(function (u) { return u && u.id && u.id !== mine; });
      return Promise.all(others.map(function (u) {
        return Store.loadQuestions(u.id).then(function (list) {
          return (list || []).map(function (q) {
            var copy = JSON.parse(JSON.stringify(q));
            copy.__link = true;          /* shown here, never sent from here */
            copy.by = u.id;
            copy.byName = u.name || u.id;
            return copy;
          });
        }).catch(function () { return []; });
      }));
    }).then(function (groups) {
      var incoming = [];
      groups.forEach(function (g) { incoming = incoming.concat(g); });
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
      lastResult = { added: fresh.length, seen: incoming.length, at: Date.now() };
      /* only a library screen is redrawn, and only when something arrived: a
         run in progress is never disturbed */
      try {
        var a = App();
        if (fresh.length && a && (a.s.view === "library" || a.s.view === "sets") && a.s.one && a.s.one.phase !== "exam") a.render();
      } catch (e) {}
      busy = false;
      return lastResult;
    }).catch(function () { busy = false; return lastResult; });
  }

  try {
    setTimeout(function () { run(); }, 1500);
    setTimeout(function () { run(); }, 9000);
    setInterval(function () { run(); }, EVERY_MS);
    window.addEventListener("online", function () { last = 0; run(); });
  } catch (e) {}

  return { run: run, last: function () { return lastResult; }, _reset: function () { last = 0; lastResult = { added: 0, seen: 0, at: 0 }; } };
})();
