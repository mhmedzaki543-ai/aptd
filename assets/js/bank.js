/* ==========================================================================
   APTD Prep — the saved question bank.
   Every item the model writes is kept in this browser, per source, so a run
   never throws away what was already paid for. New items are appended and
   duplicates are skipped. When an exam starts, the site uses saved items
   first (least recently used first) and only writes the shortfall.
   Nothing here is ever sent anywhere: it is localStorage on this device.
   ========================================================================== */
window.Bank = (function () {
  var LS = "aptd.bank.v2";

  function all() {
    try { var b = JSON.parse(localStorage.getItem(LS) || "{}"); return b && typeof b === "object" ? b : {}; }
    catch (e) { return {}; }
  }
  function save(b) { try { localStorage.setItem(LS, JSON.stringify(b)); return true; } catch (e) { return false; } }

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

  function add(items, level) {
    var b = all();
    var added = 0;
    (items || []).forEach(function (q) {
      if (!q || !q.stem) return;
      var file = String(q.file || "unnamed").slice(0, 160);
      var bucket = b[file] || (b[file] = { items: [], seen: {} });
      bucket.seen = bucket.seen || {};
      var h = norm(q.stem);
      if (!h || bucket.seen[h]) return;         /* never replace, never duplicate */
      if (window.Gemini && Gemini.isExemplar && Gemini.isExemplar(q.stem)) return;  /* never a reference item */
      bucket.seen[h] = 1;
      var item = JSON.parse(JSON.stringify(q));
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
      var items = (b[f] && b[f].items) || [];
      if (!items.length) continue;
      var parts = {};
      items.forEach(function (q) { var p = q.part || 1; parts[p] = (parts[p] || 0) + 1; });
      out.push({
        file: f, count: items.length,
        parts: Object.keys(parts).sort(function (x, y) { return x - y; })
          .map(function (p) { return { part: parseInt(p, 10), count: parts[p] }; })
      });
    }
    out.sort(function (x, y) { return y.count - x.count || (x.file < y.file ? -1 : 1); });
    return out;
  }

  /* the pool for one exam, from the sources and parts he picked: items he has
     not answered yet first, then the least recently used ones only if the
     unseen pool runs short. The caller is told how many repeats that took. */
  function pickExam(sel, n, level, lang) {
    var b = all(), pool = [];
    Object.keys(sel || {}).forEach(function (f) {
      var bk = b[f];
      if (!bk || !bk.items) return;
      var want = sel[f];
      bk.items.forEach(function (q) {
        if (level && q.level && q.level !== level) return;
        if (lang && q.lang && q.lang !== lang) return;
        if (!want.all && !(want.parts && want.parts[q.part || 1])) return;
        pool.push(q);
      });
    });
    var unseen = pool.filter(function (q) { return !(q.usedCount > 0); })
      .sort(function (x, y) { return (x.addedAt || 0) - (y.addedAt || 0); });
    var used = pool.filter(function (q) { return q.usedCount > 0; })
      .sort(function (x, y) { return (x.lastUsedAt || 0) - (y.lastUsedAt || 0); });
    var items = unseen.slice(0, n), repeated = 0;
    if (items.length < n) {
      var extra = used.slice(0, n - items.length);
      repeated = extra.length;
      items = items.concat(extra);
    }
    return { items: items, repeated: repeated, total: pool.length };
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

  function clear(key) {
    var b = all();
    if (key) delete b[key]; else b = {};
    save(b);
  }

  return { keyOf: keyOf, add: add, count: count, total: total, sources: sources, pickExam: pickExam, markUsed: markUsed, clear: clear, norm: norm };
})();
