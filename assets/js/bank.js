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
  /* a linked account's questions live in this bank so they show up in the same
     folders, and they are marked. Taking the link away takes them out again;
     they were never his, so nothing of his is lost. */
  function removeLinked(uid) {
    var b = all(), removed = 0;
    Object.keys(b).forEach(function (f) {
      var bucket = b[f] || {};
      var keep = (bucket.items || []).filter(function (q) {
        if (q && q.__link && String(q.by || "") === String(uid)) { removed++; return false; }
        return true;
      });
      if (keep.length !== (bucket.items || []).length) {
        bucket.items = keep;
        var seen = {};
        keep.forEach(function (q) { seen[norm(q.stem)] = 1; });
        bucket.seen = seen;
      }
    });
    if (removed) save(b);
    return removed;
  }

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
    /* uploading it again puts the file back on the list */
    if (bucket.filedAway) delete bucket.filedAway;
    save(b);
  }

  function add(items, level) {
    var b = all();
    var added = 0;
    var accepted = [];
    (items || []).forEach(function (q) {
      if (!q || !q.stem) return;
      var file = String(q.file || "unnamed").slice(0, 160);
      var bucket = b[file] || (b[file] = { items: [], seen: {}, addedAt: Date.now() });
      bucket.seen = bucket.seen || {};
      if (bucket.filedAway) delete bucket.filedAway;
      var h = norm(q.stem);
      if (!h || bucket.seen[h]) return;         /* never replace, never duplicate */
      if (window.Gemini && Gemini.isExemplar && Gemini.isExemplar(q.stem)) return;  /* never a reference item */
      bucket.seen[h] = 1;
      var item = JSON.parse(JSON.stringify(q));
      item.id = item.id || ("bank-" + Date.now().toString(36) + "-" + bucket.items.length);
      item.file = file;
      item.pool = item.pool === "curriculum" ? "curriculum" : "file";
      if (!item.by) {
        try { item.by = (window.Store && Store.currentUser && Store.currentUser()) ? Store.currentUser().id : ""; } catch (e) { item.by = ""; }
      }
      item.part = item.part || 1;
      item.partTotal = item.partTotal || 1;
      item.addedAt = item.addedAt || Date.now();
      item.level = item.level || level || "medium";
      item.lastUsedAt = item.lastUsedAt || 0;
      item.usedCount = item.usedCount || 0;
      bucket.items.push(item);
      accepted.push(item);
      added++;
    });
    save(b);
    /* everything accepted here also goes to the shared bank, so one person's
       generation shows up for everyone (deduplicated on the way in) */
    if (accepted.length && window.Shared && Shared.publishQuestions) {
      try { Shared.publishQuestions(accepted); } catch (e) {}
    }
    return added;
  }

  /* the three pools the chooser names: this account's whole-curriculum
     questions, everyone's whole-curriculum questions, and this account's own
     uploaded files */
  function items() {
    var b = all(), out = [];
    Object.keys(b).forEach(function (f) {
      ((b[f] || {}).items || []).forEach(function (q) { if (q) out.push(q); });
    });
    return out;
  }
  function me() {
    try { return (window.Store && Store.currentUser && Store.currentUser()) ? Store.currentUser().id : ""; } catch (e) { return ""; }
  }
  /* The one file that carries the whole curriculum. The book is a file, not a
     scope: every question in it is the curriculum whether it was generated
     with the file scope or the whole-curriculum scope, because to the person
     that file IS the whole curriculum.
     Which file? The one the centre named when it was sent there, if this device
     has it; otherwise the file holding the most questions. */
  var BOOK_NAME_KEY = "aptd.book.name.v1";

  function bookName() {
    var named = "";
    try { named = String(localStorage.getItem(BOOK_NAME_KEY) || ""); } catch (e) { named = ""; }
    var b = all();
    /* a named book is the book, even before it holds a single question: only
       a device that was never told the name falls back to guessing, otherwise
       the biggest statement card would be taken for the book and vanish from
       the library */
    if (named) return named;
    var best = "", n = 0;
    Object.keys(b).forEach(function (f) {
      var bucket = b[f];
      if (!bucket || !bucket.items) return;
      var c = bucket.items.length;
      if (c > n) { best = f; n = c; }
    });
    return best;
  }

  function curriculumFile() { return bookName(); }

  /* the book, and only the book, is the curriculum: both curriculum rows and
     the share filter use this one test */
  function isBookQuestion(q, book) {
    var f = book || bookName();
    return !!q && !!f && String(q.file || "") === f;
  }

  function poolItems(kind) {
    var uid = me(), list = items(), book = curriculumFile();
    if (kind === "curriculum-mine") {
      return list.filter(function (q) { return isBookQuestion(q, book) && (!uid || !q.by || q.by === uid); });
    }
    if (kind === "curriculum-all") {
      return list.filter(function (q) { return isBookQuestion(q, book); });
    }
    return list.filter(function (q) { return !isBookQuestion(q, book); });
  }

  /* Publishing is authoritative for the published subset: anything that came
     from the published set and is no longer in it is dropped. Nothing a person
     made themselves is ever touched - those items never carry published:true. */
  function reconcile(publishedIds, publishedFiles) {
    var b = all(), removed = 0, changed = false;
    var ids = publishedIds || {}, files = publishedFiles || {};
    Object.keys(b).forEach(function (f) {
      var bucket = b[f];
      if (!bucket || !bucket.items) return;
      var keep = [];
      bucket.items.forEach(function (q) {
        if (!q) return;
        if (q.published === true && (files[f] ? !ids[q.id] : true)) { removed++; changed = true; return; }
        keep.push(q);
      });
      if (keep.length !== bucket.items.length) {
        bucket.items = keep;
        bucket.seen = {};
        keep.forEach(function (q) { var h = norm(q.stem); if (h) bucket.seen[h] = 1; });
        if (!keep.length) delete b[f];
      }
    });
    if (changed) save(b);
    return removed;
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
      if (b[f].filedAway) continue;      /* the file row was taken off the list; its questions stay */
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

  /* The pool for one exam. The files he ticked decide what is allowed in; the
     difficulty and the language only decide the order and are reported as a
     mismatch, never used to empty the exam. A file is one unit: the chunks the
     text was split into for generation are not something he can aim at. */
  var MIX = { hard: 0.5, medium: 0.3, easy: 0.2 };
  function levelOf(q) { return (q && (q.level === "easy" || q.level === "hard")) ? q.level : "medium"; }
  function pickLevel(pool, n, level, lang) {
    function shuffle(a) {
      for (var i = a.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var t = a[i]; a[i] = a[j]; a[j] = t;
      }
      return a;
    }
    function ordered(list) {
      /* unseen first, then a language preference, each shuffled so a big bank
         does not give the same opening questions every time */
      var fresh = shuffle(list.filter(function (q) { return !(q.usedCount > 0); }));
      var used = shuffle(list.filter(function (q) { return q.usedCount > 0; }));
      function lg(a, b) { return ((lang && b.lang === lang) ? 1 : 0) - ((lang && a.lang === lang) ? 1 : 0); }
      return fresh.sort(lg).concat(used.sort(lg));
    }
    var by = { hard: [], medium: [], easy: [] };
    (pool || []).forEach(function (q) { by[levelOf(q)].push(q); });
    /* the library has no difficulty choice any more: a saved exam takes the
       pool as it is, in the order it would have been offered anyway */
    if (level === "any") {
      var want = Math.max(0, n);
      var picked = ordered(pool || []).slice(0, want);
      var rep = 0; picked.forEach(function (q) { if (q.usedCount > 0) rep++; });
      /* fewer saved than asked for is said plainly, not passed off as a full set */
      var shortAll = picked.length < want ? [{ level: "any", want: want, got: picked.length }] : [];
      return { items: picked, repeated: rep, short: shortAll, have: { hard: by.hard.length, medium: by.medium.length, easy: by.easy.length } };
    }
    var want = { hard: 0, medium: 0, easy: 0 };
    if (level === "mixed") {
      var rem = [], tot = 0;
      Object.keys(MIX).forEach(function (k) { want[k] = Math.floor(n * MIX[k]); tot += want[k]; rem.push({ k: k, r: n * MIX[k] - want[k] }); });
      rem.sort(function (a, b) { return b.r - a.r; });
      for (var z = 0; z < n - tot; z++) want[rem[z % 3].k]++;
    } else {
      want[level] = n;
    }
    var items = [], repeated = 0, short = [], have = { hard: by.hard.length, medium: by.medium.length, easy: by.easy.length };
    Object.keys(want).forEach(function (k) {
      if (!want[k]) return;
      var got = ordered(by[k]).slice(0, want[k]);
      got.forEach(function (q) { if (q.usedCount > 0) repeated++; });
      if (got.length < want[k]) short.push({ level: k, want: want[k], got: got.length });
      items = items.concat(got);
    });
    items = shuffle(items);
    return { items: items, repeated: repeated, short: short, have: have };
  }

  function pickExam(sel, n, level, lang) {
    var b = all(), pool = [], seenStem = {};
    Object.keys(sel || {}).forEach(function (f) {
      var want = sel[f];
      var list = (f.indexOf("__pool:") === 0) ? poolItems(f.slice(7))
        : ((b[f] && b[f].items) || []);
      list.forEach(function (q) {
        if (!q) return;
        if (!want || !want.all) return;
        var h = norm(q.stem);
        if (!h || seenStem[h]) return;      /* never the same question twice in one paper */
        seenStem[h] = 1;
        pool.push(q);
      });
    });
    /* a large bank must not mean the same opening questions every time: the
       pool is shuffled before the level/language preference is applied, so
       equal-preference items come out in a different order on every paper */
    function shuffle(a) {
      for (var i = a.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var t = a[i]; a[i] = a[j]; a[j] = t;
      }
      return a;
    }
    /* the exam level is a real choice: easy takes only easy, medium only
       medium, hard only hard, and mixed takes the three at 50/30/20. A level
       that holds fewer than asked is reported, never topped up from another. */
    if (level === "easy" || level === "medium" || level === "hard" || level === "mixed" || level === "any") {
      var lv = pickLevel(pool, n, level, lang);
      return { items: lv.items, repeated: lv.repeated, total: pool.length, offLevel: 0, offLang: 0, levelShort: lv.short, levelHave: lv.have };
    }
    function rank(q) {
      var r = 0;
      if (level && q.level === level) r += 2;
      if (lang && q.lang === lang) r += 1;
      return r;
    }
    var unseen = shuffle(pool.filter(function (q) { return !(q.usedCount > 0); }))
      .sort(function (x, y) { return rank(y) - rank(x); });
    var used = shuffle(pool.filter(function (q) { return q.usedCount > 0; }))
      .sort(function (x, y) { return rank(y) - rank(x); });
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

  /* one question out of the bank, wherever it sits */
  function removeItem(id) {
    if (!id) return false;
    var b = all(), hit = false;
    Object.keys(b).forEach(function (f) {
      var bucket = b[f];
      if (!bucket || !bucket.items) return;
      var keep = bucket.items.filter(function (q) {
        if (q && q.id === id) { hit = true; return false; }
        return true;
      });
      if (keep.length !== bucket.items.length) {
        bucket.items = keep;
        bucket.seen = {};
        keep.forEach(function (q) { var h = norm(q.stem); if (h) bucket.seen[h] = 1; });
        if (!keep.length) delete b[f];
      }
    });
    if (hit) save(b);
    return hit;
  }

  /* Take a file's row off the list but keep every question in it. The bucket
     stays, the questions stay in the "my files" pool, and sources() stops
     naming the file. Nothing paid for is lost. */
  function fileAway(file) {
    var b = all(), f = String(file || "");
    if (!f || !b[f]) return false;
    b[f].filedAway = true;
    save(b);
    return true;
  }

  /* drop one source and its questions (only when he says so) */
  function clearSource(file, opts) {
    var b = all();
    if (!file || !b[file]) return false;
    /* the published full book is fixed: nobody removes it by accident. The
       owner's deliberate "remove for everyone" passes {force:true}. */
    if (!(opts && opts.force) && window.Shared && Shared.isLocked && Shared.isLocked(file)) return false;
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
  /* Questions published by the coach. Merged by id and by near-duplicate stem
     against everything already here, never replacing an item and never adding
     the same one twice, so a re-publish only brings what is new. */
  function merge(items, opts) {
    var b = all(), added = 0, skipped = 0;
    var seen = {}, ids = {}, stems = [];
    for (var f in b) {
      ((b[f] || {}).items || []).forEach(function (q) {
        if (!q) return;
        if (q.id) ids[q.id] = 1;
        var h = norm(q.stem);
        if (h) seen[h] = 1;
        if (q.stem) stems.push(q.stem);
      });
    }
    var near = (window.Gemini && Gemini.similarity) ? Gemini.similarity : function () { return 0; };
    (items || []).forEach(function (q) {
      if (!q || !q.stem) { skipped++; return; }
      if (window.Gemini && Gemini.isExemplar && Gemini.isExemplar(q.stem)) { skipped++; return; }
      if (q.id && ids[q.id]) { skipped++; return; }
      var h = norm(q.stem);
      if (!h) { skipped++; return; }
      var exact = !!(opts && opts.exact);
      var dup = !!seen[h] || (!exact && stems.some(function (s) { return near(s, q.stem) >= 0.85; }));
      if (dup) { skipped++; return; }
      var file = String(q.file || (opts && opts.file) || "coach").slice(0, 160);
      var bucket = b[file] || (b[file] = { items: [], seen: {}, addedAt: Date.now() });
      bucket.items = bucket.items || [];
      bucket.seen = bucket.seen || {};
      var item = JSON.parse(JSON.stringify(q));
      item.src = item.src || "shared";
      if (opts && opts.published) item.published = true;
      item.sharedAt = Date.now();
      bucket.items.push(item);
      bucket.seen[h] = 1;
      if (item.id) ids[item.id] = 1;
      seen[h] = 1;
      stems.push(item.stem);
      added++;
    });
    if (added) save(b);
    return { added: added, skipped: skipped };
  }

  return { keyOf: keyOf, touch: touch, add: add, count: count, total: total, sources: sources, removeLinked: removeLinked, pickExam: pickExam, pickLevel: pickLevel, markUsed: markUsed, saveVersion: saveVersion, version: version, clearSource: clearSource, fileAway: fileAway, removeItem: removeItem, clear: clear, norm: norm, migrate: migrate, merge: merge, items: items, poolItems: poolItems, curriculumFile: curriculumFile, isBookQuestion: isBookQuestion, BOOK_NAME_KEY: BOOK_NAME_KEY, reconcile: reconcile };
})();
