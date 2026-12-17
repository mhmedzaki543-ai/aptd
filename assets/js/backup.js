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
      })()
    };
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

  /* what importing this file would do, so he can see it before anything changes */
  function preview(payload) {
    var out = { ok: false, error: "", add: 0, skip: 0, resultsAdd: 0, settingsChange: [], sources: 0 };
    if (!payload || payload.format !== FORMAT) { out.error = "not a backup file"; return out; }
    var mine = collect();
    var near = (window.Gemini && Gemini.similarity) ? Gemini.similarity : function () { return 0; };
    var existing = [], byId = {};
    for (var f in mine.bank) {
      ((mine.bank[f] || {}).items || []).forEach(function (q) {
        if (!q) return;
        existing.push(q.stem || "");
        if (q.id) byId[q.id] = 1;
      });
    }
    var files = 0;
    for (var g in (payload.bank || {})) {
      var items = (payload.bank[g] || {}).items || [];
      if (items.length) files++;
      items.forEach(function (q) {
        if (!q || !q.stem) { out.skip++; return; }
        if (q.id && byId[q.id]) { out.skip++; return; }
        var h = (window.Bank && Bank.norm) ? Bank.norm(q.stem) : String(q.stem).toLowerCase();
        var dup = existing.some(function (s) {
          var hs = (window.Bank && Bank.norm) ? Bank.norm(s) : String(s).toLowerCase();
          return hs === h || near(s, q.stem) >= 0.85;
        });
        if (dup) { out.skip++; return; }
        existing.push(q.stem);
        out.add++;
      });
    }
    out.sources = files;
    var set = payload.settings || {};
    Object.keys(set).forEach(function (k) {
      if (SETTING_KEYS.indexOf(k) < 0) return;
      if (readSetting(k) !== set[k]) out.settingsChange.push(k);
    });
    var mineIds = {};
    (mine.results || []).forEach(function (r) { if (r && r.id) mineIds[r.id] = 1; });
    (payload.results || []).forEach(function (r) { if (r && r.id && !mineIds[r.id]) out.resultsAdd++; });
    out.ok = true;
    return out;
  }

  /* merge it in: questions by id and near-duplicate stem, settings replace,
     results append. Nothing is deleted. */
  function apply(payload) {
    var p = preview(payload);
    if (!p.ok) return p;
    var bank = null;
    try { bank = JSON.parse(localStorage.getItem("aptd.bank.v2") || "{}"); } catch (e) { bank = {}; }
    var near = (window.Gemini && Gemini.similarity) ? Gemini.similarity : function () { return 0; };
    var existing = [], byId = {};
    for (var f in bank) {
      ((bank[f] || {}).items || []).forEach(function (q) {
        if (!q) return;
        existing.push(q.stem || "");
        if (q.id) byId[q.id] = 1;
      });
    }
    var added = 0;
    for (var g in (payload.bank || {})) {
      var src = payload.bank[g] || {};
      var items = src.items || [];
      if (!items.length) continue;
      var bucket = bank[g] || (bank[g] = { items: [], seen: {}, addedAt: Date.now() });
      bucket.items = bucket.items || [];
      bucket.seen = bucket.seen || {};
      items.forEach(function (q) {
        if (!q || !q.stem) return;
        if (q.id && byId[q.id]) return;
        var h = (window.Bank && Bank.norm) ? Bank.norm(q.stem) : String(q.stem).toLowerCase();
        var dup = existing.some(function (s) {
          var hs = (window.Bank && Bank.norm) ? Bank.norm(s) : String(s).toLowerCase();
          return hs === h || near(s, q.stem) >= 0.85;
        });
        if (dup) return;
        if (bucket.seen[h]) return;
        bucket.seen[h] = 1;
        existing.push(q.stem);
        if (q.id) byId[q.id] = 1;
        bucket.items.push(q);
        added++;
      });
    }
    try { localStorage.setItem("aptd.bank.v2", JSON.stringify(bank)); } catch (e) {}

    var set = payload.settings || {};
    Object.keys(set).forEach(function (k) {
      if (SETTING_KEYS.indexOf(k) < 0) return;
      writeSetting(k, set[k]);
    });

    var rid = sessionId();
    var results = [];
    try { results = JSON.parse(localStorage.getItem("aptd.v1.res." + rid) || "[]"); } catch (e) { results = []; }
    var ids = {};
    results.forEach(function (r) { if (r && r.id) ids[r.id] = 1; });
    var addedResults = 0;
    (payload.results || []).forEach(function (r) {
      if (!r || !r.id || ids[r.id]) return;
      ids[r.id] = 1;
      results.push(r);
      addedResults++;
    });
    results.sort(function (a, b) { return (b.finishedAt || 0) - (a.finishedAt || 0); });
    try { localStorage.setItem("aptd.v1.res." + rid, JSON.stringify(results.slice(0, 500))); } catch (e) {}

    return { ok: true, add: added, skip: p.skip, resultsAdd: addedResults, settingsChange: p.settingsChange, sources: p.sources };
  }

  return {
    FORMAT: FORMAT,
    collect: collect,
    preview: preview,
    apply: apply,
    fileName: fileName,
    settingsKeys: function () { return SETTING_KEYS.slice(); }
  };
})();
