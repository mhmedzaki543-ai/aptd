/* ==========================================================================
   APTD Prep — the saved question bank.
   Every item the model writes is kept in this browser, per source, so a run
   never throws away what was already paid for. New items are appended and
   duplicates are skipped. When an exam starts, the site uses saved items
   first (least recently used first) and only writes the shortfall.
   Nothing here is ever sent anywhere: it is localStorage on this device.
   ========================================================================== */
window.Bank = (function () {
  /* This key is stable from here on. Everything ever saved lives under it. */
  var LS = "aptd.bank.v2";
  var OLD = ["aptd.bank.v1", "aptd.bank", "aptd.bank.v0"];

    function all() {
    try { var b = JSON.parse(localStorage.getItem(LS) || "{}"); return b && typeof b === "object" ? b : {}; }
    catch (e) { return {}; }
  }
  function save(b) { try { localStorage.setItem(LS, JSON.stringify(b)); return true; } catch (e) { return false; } }

  /* A redeploy must never lose what he already paid to generate: anything
     saved under an older bank key is folded into the current one on load. */
  function migrate() {
    var cur = all();
    var changed = false;
    OLD.forEach(function (k) {
      var raw = null;
      try { raw = localStorage.getItem(k); } catch (e) { return; }
      if (!raw) return;
      var old = null;
      try { old = JSON.parse(raw); } catch (e) { old = null; }
      if (old && typeof old === "object") {
        Object.keys(old).forEach(function (bk) {
          var src = old[bk] || {};
          var items = src.items || [];
          var label = (items[0] && (items[0].file || items[0].sourceName)) || bk;
          label = String(label).slice(0, 160);
          var bucket = cur[label] || (cur[label] = { items: [], seen: {}, addedAt: Date.now() });
          bucket.seen = bucket.seen || {};
          items.forEach(function (q) {
            if (!q || !q.stem) return;
            var h = norm(q.stem);
            if (!h || bucket.seen[h]) return;
            bucket.seen[h] = 1;
            q.file = label;
            q.part = q.part || 1;
            q.partTotal = q.partTotal || 1;
            q.lang = q.lang || "en";
            bucket.items.push(q);
            changed = true;
          });
        });
      }
      try { localStorage.removeItem(k); } catch (e) {}
      changed = true;
    });
    if (changed) save(cur);
  }

  /* every item is filed under the name of the file it came from, and tagged
     with the part of that file (one generation chunk) it was written from,
     so an exam can be built from one file, or one part of one file. */
  function keyOf(names) {
    return (names || []).map(function (n) { return String(n || "").toLowerCase().trim(); })
      .sort().join("|").slice(0, 200) || "unnamed";
  }
  function norm(s) {
    return String(s || "").toLowerCase().replace(/[^a-z0-9\u0600-\u06FF ]/g, "")
      .replace(/\s+/g, " ").trim().slice(0, 180);
  }

  /* every uploaded file is a saved source immediately, with 0 questions if
     generation has not run or produced nothing */
  function touch(file) {
    var name = String(file || "").slice(0, 160);
    if (!name) return;
    var b = all();
    var bucket = b[name] || (b[name] = { items: [], seen: {}, addedAt: Date.now() });
    bucket.addedAt = bucket.addedAt || Date.now();
    bucket.seen = bucket.seen || {};
    save(b);
  }

  function add(items, level) {
    var b = all();
    var added = 0;
    (items || []).forEach(function (q) {
      if (!q || !q.stem) return;
      var file = String(q.file || "unnamed").slice(0, 160);
      var bucket = b[file] || (b[file] = { items: [], seen: {}, addedAt: Date.now() });
      bucket.seen = bucket.seen || {};
      var h = norm(q.stem);
      if (!h || bucket.seen[h]) return;         /* never replace, never duplicate */
      if (window.Gemini && Gemini.isExemplar && Gemini.isExemplar(q.stem)) return;  /* never a reference item */
      bucket.seen[h] = 1;
      var item = JSON.parse(JSON.stringify(q));
      item.id = item.id || ("bank-" + Date.now().toString(36) + "-" + bucket.items.length);
      item.file = file;
      item.part = item.part || 1;
      item.partTotal = item.partTotal || 1;
      item.addedAt = item.addedAt || Date.now();
      item.level = item.level || level || "medium";
      item.lastUsedAt = item.lastUsedAt || 0;
      item.usedCount = item.usedCount || 0;
      bucket.items.push(item);
      added++;
    });
    save(b);
    return added;
  }

  function bucket(key) { return all()[key] || { items: [] }; }
  function count(key) { return (bucket(key).items || []).length; }
  function total() {
    var b = all(), n = 0;
    for (var k in b) n += ((b[k] && b[k].items) || []).length;
    return n;
  }

  /* every uploaded source that has saved questions, with its count and the
     count in each part of it */
  function sources() {
    var b = all(), out = [];
    for (var f in b) {
      if (!b[f] || typeof b[f] !== "object") continue;
      var items = b[f].items || [];
      var parts = {};
      items.forEach(function (q) { var p = q.part || 1; parts[p] = (parts[p] || 0) + 1; });
      out.push({
        file: f,
        count: items.length,
        addedAt: b[f].addedAt || (items[0] && items[0].addedAt) || 0,
        stems: items.map(function (q) { return q.stem; }).filter(Boolean).slice(-60),
        parts: Object.keys(parts).sort(function (x, y) { return x - y; })
          .map(function (p) { return { part: parseInt(p, 10), count: parts[p] }; })
      });
    }
    out.sort(function (x, y) { return (y.addedAt || 0) - (x.addedAt || 0) || (x.file < y.file ? -1 : 1); });
    return out;
  }

  /* The pool for one exam. The source and the parts he picked decide what is
     allowed in; the difficulty and the language only decide the order and are
     reported as a mismatch, never used to empty the exam. */
  function pickExam(sel, n, level, lang) {
    var b = all(), pool = [];
    Object.keys(sel || {}).forEach(function (f) {
      var bk = b[f];
      if (!bk || !bk.items) return;
      var want = sel[f];
      bk.items.forEach(function (q) {
        if (!want.all && !(want.parts && want.parts[q.part || 1])) return;
        pool.push(q);
      });
    });
    function rank(q) {
      var r = 0;
      if (level && q.level === level) r += 2;
      if (lang && q.lang === lang) r += 1;
      return r;
    }
    var unseen = pool.filter(function (q) { return !(q.usedCount > 0); })
      .sort(function (x, y) { return rank(y) - rank(x) || (x.addedAt || 0) - (y.addedAt || 0); });
    var used = pool.filter(function (q) { return q.usedCount > 0; })
      .sort(function (x, y) { return rank(y) - rank(x) || (x.lastUsedAt || 0) - (y.lastUsedAt || 0); });
    var items = unseen.slice(0, n), repeated = 0;
    if (items.length < n) {
      var extra = used.slice(0, n - items.length);
      repeated = extra.length;
      items = items.concat(extra);
    }
    var offLevel = 0, offLang = 0;
    items.forEach(function (q) {
      if (level && q.level && q.level !== level) offLevel++;
      if (lang && q.lang && q.lang !== lang) offLang++;
    });
    return { items: items, repeated: repeated, total: pool.length, offLevel: offLevel, offLang: offLang };
  }

  /* the translation of an item is cached on the item itself, so the same item
     is never paid for twice and the language switch can use it later */
  function saveVersion(id, lang, version) {
    if (!id || !lang || !version) return false;
    var b = all(), hit = false;
    for (var f in b) {
      var items = (b[f] && b[f].items) || [];
      items.forEach(function (q) {
        if (q.id !== id) return;
        q.versions = q.versions || {};
        q.versions[lang] = version;
        q.versions[lang].at = Date.now();
        hit = true;
      });
    }
    if (hit) save(b);
    return hit;
  }

  function version(id, lang) {
    var b = all();
    for (var f in b) {
      var items = (b[f] && b[f].items) || [];
      for (var i = 0; i < items.length; i++) {
        if (items[i].id === id && items[i].versions && items[i].versions[lang]) return items[i].versions[lang];
      }
    }
    return null;
  }

  function markUsed(items) {
    var b = all();
    var ids = {};
    (items || []).forEach(function (q) { if (q && q.id) ids[q.id] = 1; });
    for (var f in b) {
      var bk = b[f];
      if (!bk || !bk.items) continue;
      bk.items.forEach(function (q) {
        if (ids[q.id]) { q.lastUsedAt = Date.now(); q.usedCount = (q.usedCount || 0) + 1; }
      });
    }
    save(b);
  }

  /* drop one source and its questions (only when he says so) */
  function clearSource(file) {
    var b = all();
    if (!file || !b[file]) return false;
    delete b[file];
    save(b);
    return true;
  }

  function clear(key) {
    var b = all();
    if (key) delete b[key]; else b = {};
    save(b);
  }

  migrate();
  return { keyOf: keyOf, touch: touch, add: add, count: count, total: total, sources: sources, pickExam: pickExam, markUsed: markUsed, saveVersion: saveVersion, version: version, clearSource: clearSource, clear: clear, norm: norm, migrate: migrate };
})();
