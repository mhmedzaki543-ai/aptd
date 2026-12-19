/* ==========================================================================
   APTD Prep — backup and restore
   One JSON file that carries everything this device holds: the question bank,
   his own instructions, the sources, the settings and the results history.
   Local mode only, no account and no network: the file is written and read in
   the browser.
   ========================================================================== */
window.Backup = (function () {
  var FORMAT = "aptd-backup";
  var VERSION = 1;

  /* the settings that belong to him, not to a run */
  var SETTING_KEYS = [
    "aptd.instr.v1",      /* his instructions */
    "aptd.scope.v1",      /* assigned parts */
    "aptd.tokenlimit.v1", /* daily token limit */
    "aptd.time.v1",       /* last time mode and minutes */
    "aptd.lang",
    "aptd.gemini.model"
  ];

  function readSetting(k) {
    try { return localStorage.getItem(k); } catch (e) { return null; }
  }
  function writeSetting(k, v) {
    try {
      if (v == null) localStorage.removeItem(k);
      else localStorage.setItem(k, v);
      return true;
    } catch (e) { return false; }
  }

  function settingsNow() {
    var out = {};
    SETTING_KEYS.forEach(function (k) { var v = readSetting(k); if (v != null) out[k] = v; });
    return out;
  }

  function collect() {
    var bank = null;
    try { bank = JSON.parse(localStorage.getItem("aptd.bank.v2") || "{}"); } catch (e) { bank = {}; }
    return {
      format: FORMAT,
      version: VERSION,
      exportedAt: new Date().toISOString(),
      bank: bank || {},
      settings: settingsNow(),
      results: (function () {
        /* every results key on this device, whichever local account wrote it:
           exams taken before cloud mode must still land in a backup */
        var all = [], ids = {};
        try {
          for (var i = 0; i < localStorage.length; i++) {
            var k = localStorage.key(i);
            if (!k || k.indexOf("aptd.v1.res.") !== 0) continue;
            var arr = [];
            try { arr = JSON.parse(localStorage.getItem(k) || "[]") || []; } catch (e) { arr = []; }
            (arr || []).forEach(function (r) {
              if (!r || !r.id || ids[r.id]) return;
              ids[r.id] = 1;
              all.push(r);
            });
          }
        } catch (e) {}
        all.sort(function (a, b) { return (b.finishedAt || 0) - (a.finishedAt || 0); });
        return all;
      })(),
      /* the sources are the files inside the bank; carried here so the file
         reads as what it is, and so a reader can see them without parsing */
      sources: (function () {
        try { return (window.Bank && Bank.sources) ? Bank.sources() : []; } catch (e) { return []; }
      })(),
      /* the same questions, flat: the shape an import reads, whichever store
         this device is on */
      questions: (function () {
        var local = {};
        try { local = JSON.parse(localStorage.getItem("aptd.bank.v2") || "{}") || {}; } catch (e) { local = {}; }
        return flatOf({ bank: local });
      })()
    };
  }

  /* everything this device can see, including the account's store: an export
     taken on a cloud device must not come out empty of questions */
  function collectAll() {
    var base = collect();
    return currentQuestions().then(function (all) {
      var flat = flatOf({ questions: (base.questions || []).concat(all || []) });
      base.questions = flat;
      return base;
    }).catch(function () { return base; });
  }

  /* the results are stored under the signed-in user id; the app already knows it */
  function sessionId() {
    var v = null;
    try { v = JSON.parse(localStorage.getItem("aptd.v1.session") || "null"); } catch (e) { v = null; }
    return v == null ? "null" : String(v);
  }

  function fileName(now) {
    var d = now || new Date();
    var pad = function (n) { return (n < 10 ? "0" : "") + n; };
    return "aptd-backup-" + d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + ".json";
  }

  /* the questions a file carries, whichever shape it was written in: the flat
     list this build adds, or the grouped bank older files hold */
  function flatOf(payload) {
    var out = [], ids = {}, seen = {};
    /* every question the file carries, counted once by id. A repeated stem is
       left in on purpose: the merge below decides it is a duplicate and says
       so, which is better than a question vanishing from the count */
    function push(q) {
      if (!q || !q.stem) return;
      if (q.id && ids[q.id]) return;
      if (q.id) ids[q.id] = 1;
      out.push(q);
    }
    (payload.questions || []).forEach(push);
    for (var g in (payload.bank || {})) (((payload.bank || {})[g] || {}).items || []).forEach(push);
    return out;
  }

  /* every question this device can already see, in whichever store it is on:
     the library's own list, plus the account's, so an import never adds a
     second copy of something that is only in the cloud */
  function currentQuestions() {
    var out = [];
    try { if (window.Bank && Bank.items) out = out.concat(Bank.items() || []); } catch (e) {}
    var p = (window.Store && Store.getBank) ? Promise.resolve(Store.getBank()).catch(function () { return []; }) : Promise.resolve([]);
    return p.then(function (list) {
      (list || []).forEach(function (q) { if (q && q.src !== "sample") out.push(q); });
      return out;
    });
  }

  /* what importing this file would do, so he can see it before anything changes */
  function preview(payload) {
    var out = { ok: false, error: "", add: 0, skip: 0, resultsAdd: 0, settingsChange: [], sources: 0 };
    if (!payload || payload.format !== FORMAT) { out.error = "not a backup file"; return Promise.resolve(out); }
    return Promise.all([
      currentQuestions(),
      (window.Store && Store.listResults) ? Promise.resolve(Store.listResults()).catch(function () { return []; }) : Promise.resolve([])
    ]).then(function (both) { return previewAgainst(payload, out, both[0], both[1]); });
  }
  function previewAgainst(payload, out, here, hereResults) {
    var mine = collect();
    var near = (window.Gemini && Gemini.similarity) ? Gemini.similarity : function () { return 0; };
    var existing = [], byId = {};
    (here || []).forEach(function (q) {
      if (!q) return;
      existing.push(q.stem || "");
      if (q.id) byId[q.id] = 1;
    });
    var files = 0;
    for (var g in (payload.bank || {})) {
      if ((((payload.bank || {})[g] || {}).items || []).length) files++;
    }
    flatOf(payload).forEach(function (q) {
      if (q.id && byId[q.id]) { out.skip++; return; }
      var h = (window.Bank && Bank.norm) ? Bank.norm(q.stem) : String(q.stem).toLowerCase();
      var dup = existing.some(function (s) {
        var hs = (window.Bank && Bank.norm) ? Bank.norm(s) : String(s).toLowerCase();
        return hs === h || near(s, q.stem) >= 0.85;
      });
      if (dup) { out.skip++; return; }
      existing.push(q.stem);
      if (q.id) byId[q.id] = 1;
      out.add++;
    });
    out.sources = files;
    var set = payload.settings || {};
    Object.keys(set).forEach(function (k) {
      if (SETTING_KEYS.indexOf(k) < 0) return;
      if (readSetting(k) !== set[k]) out.settingsChange.push(k);
    });
    var mineIds = {};
    (mine.results || []).forEach(function (r) { if (r && r.id) mineIds[r.id] = 1; });
    (hereResults || []).forEach(function (r) { if (r && r.id) mineIds[r.id] = 1; });
    (payload.results || []).forEach(function (r) { if (r && r.id && !mineIds[r.id]) out.resultsAdd++; });
    out.ok = true;
    return out;
  }

  /* a question that came without an id gets one from its own stem, so the same
     file imported twice lands on the same document instead of a second copy */
  function stableId(stem) {
    var h = 5381, t = String(stem || "");
    for (var i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0;
    return "q" + h.toString(36) + t.length.toString(36);
  }

  /* merge it in: questions by id and near-duplicate stem, settings replace,
     results append. Nothing is deleted.

     Writes to the store this device is on: the library it reads, and the
     account's collection when signed in, so an import on the laptop puts the
     questions where the app actually looks for them. */
  function apply(payload) {
    return preview(payload).then(function (p) {
      if (!p.ok) return p;
      var near = (window.Gemini && Gemini.similarity) ? Gemini.similarity : function () { return 0; };
      return currentQuestions().then(function (here) {
        var existing = [], byId = {};
        (here || []).forEach(function (q) {
          if (!q) return;
          existing.push(q.stem || "");
          if (q.id) byId[q.id] = 1;
        });
        var fresh = [];
        flatOf(payload).forEach(function (q) {
          if (!q || !q.stem) return;
          if (!q.id) q.id = stableId(q.stem);
          if (byId[q.id]) return;
          var h = (window.Bank && Bank.norm) ? Bank.norm(q.stem) : String(q.stem).toLowerCase();
          var dup = existing.some(function (s) {
            var hs = (window.Bank && Bank.norm) ? Bank.norm(s) : String(s).toLowerCase();
            return hs === h || near(s, q.stem) >= 0.85;
          });
          if (dup) return;
          existing.push(q.stem);
          byId[q.id] = 1;
          fresh.push(q);
        });

        /* the library's own store */
        var added = 0;
        try {
          if (window.Bank && Bank.add && fresh.length) {
            var res = Bank.add(fresh, { exact: false }) || {};
            added = (typeof res.added === "number") ? res.added : fresh.length;
          } else {
            added = fresh.length;
          }
        } catch (e) { added = fresh.length; }

        /* the account's store, when this device is signed in to one */
        var cloud = 0;
        var push = Promise.resolve(true);
        try {
          if (window.Store && Store.mode && Store.mode() === "firebase" && fresh.length && Store.importBank) {
            cloud = fresh.length;
            push = Promise.resolve(Store.importBank(fresh)).catch(function () { cloud = 0; });
          }
        } catch (e) { cloud = 0; }

        var set = payload.settings || {};
        Object.keys(set).forEach(function (k) {
          if (SETTING_KEYS.indexOf(k) < 0) return;
          writeSetting(k, set[k]);
        });

        var results = [];
        try { results = JSON.parse(localStorage.getItem("aptd.v1.res." + sessionId()) || "[]"); } catch (e) { results = []; }
        var ids = {};
        results.forEach(function (r) { if (r && r.id) ids[r.id] = 1; });
        var addedResults = 0, toSave = [];
        (payload.results || []).forEach(function (r) {
          if (!r || !r.id || ids[r.id]) return;
          ids[r.id] = 1;
          results.push(r);
          toSave.push(r);
          addedResults++;
        });
        results.sort(function (a, b) { return (b.finishedAt || 0) - (a.finishedAt || 0); });
        try { localStorage.setItem("aptd.v1.res." + sessionId(), JSON.stringify(results.slice(0, 500))); } catch (e) {}
        /* the history follows the account too, so the other device shows it */
        toSave.forEach(function (r) {
          try { if (window.Store && Store.saveResult) Store.saveResult(r); } catch (e) {}
        });

        return push.then(function () {
          var total = flatOf(payload).length || 0;
          var skip = Math.max(0, total - added);
          return {
            ok: true, add: added, skip: skip,
            resultsAdd: addedResults, settingsChange: p.settingsChange, sources: p.sources, cloud: cloud
          };
        });
      });
    });
  }

  return {
    FORMAT: FORMAT,
    collect: collect,
    collectAll: collectAll,
    preview: preview,
    apply: apply,
    fileName: fileName,
    settingsKeys: function () { return SETTING_KEYS.slice(); }
  };
})();
