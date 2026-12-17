/* ==========================================================================
   APTD Prep — the coach's setup, shared with the people he coaches
   One published document (shared/setup) carries the question bank and its
   sources, the instructions text, the assigned-parts scope and the default
   exam settings that are not personal. It never carries a Gemini key, a model
   choice tied to a key, or anybody's results.

   The owner publishes it from the dashboard. Everyone else adopts it on load:
   the bank merges into their own by id and near-duplicate stem, the
   instructions come in as a read-only inherited block above their own notes,
   and their uploads, their own questions, their notes and their results stay
   theirs alone.
   ========================================================================== */
window.Shared = (function () {
  var INSTR_KEY = "aptd.instr.shared.v1";   /* the inherited instructions text */
  var SCOPE_KEY = "aptd.scope.shared.v1";   /* the inherited scope, kept for the card */
  var META_KEY = "aptd.shared.meta.v1";     /* who published, when, what we adopted */
  var DEF_KEY = "aptd.shared.defaults.v1";  /* the published non-personal settings */
  var STATE_KEY = "aptd.shared.state.v1";    /* the last adoption attempt, kept so it can be shown */
  var PUB_KEY = "aptd.shared.pubstate.v1";   /* the last publish attempt, kept so it stays on screen */
  var INSTR_SHARE_KEY = "aptd.shared.instrshare.v1";  /* the one switch: share my instructions */
  var BACKFILL_KEY = "aptd.shared.backfill.v1";       /* the last backfill, so the pool row can show it */

  function read(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function write(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function json(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } }

  function meta() { return json(META_KEY) || null; }
  function saveMeta(m) { return write(META_KEY, JSON.stringify(m || {})); }

  /* the coach's instructions, as they stand on this device */
  function inheritedInstr() { return String(read(INSTR_KEY) || "").trim(); }
  function inheritedScope() { return String(read(SCOPE_KEY) || "").trim(); }
  function defaults() { return json(DEF_KEY) || null; }
  function hasInherited() { return !!inheritedInstr(); }

  /* what actually gets sent: the coach's instructions first, then his own notes */
  function effectiveInstr() {
    var own = "";
    try { own = localStorage.getItem("aptd.instr.v1") || ""; } catch (e) { own = ""; }
    return [inheritedInstr(), String(own || "").trim()].filter(Boolean).join("\n\n");
  }


  /* ------------------------------------------------------------ shared bank
     Every account's generated questions live in one collection. The cache below
     is only for deduplicating on the way in: ids already seen, and stems
     already seen (a near duplicate is refused with the same 0.85 bar the bank
     merge uses). */
  var BANK_CACHE = "aptd.shared.bankcache.v1";

  function bankCache() { return json(BANK_CACHE) || { ids: {}, stems: [] }; }
  function saveBankCache(c) { write(BANK_CACHE, JSON.stringify(c)); }
  function hash(s) {
    var h = 5381, i;
    for (i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
    return h.toString(36);
  }

  function canUseShared() {
    try { return !!(window.Store && Store.mode() === "firebase" && Store.currentUser()); } catch (e) { return false; }
  }

  /* pull everyone's questions into this device's bank */
  function syncBank() {
    if (!canUseShared()) return Promise.resolve({ skipped: true });
    return Store.listSharedQuestions().then(function (list) {
      var items = (list || []).filter(function (q) { return q && q.stem; });
      var r = (window.Bank && Bank.merge) ? Bank.merge(items, { file: "Shared bank", published: true, exact: true }) : { added: 0, skipped: 0 };
      var c = { ids: {}, stems: [] };
      items.forEach(function (q) { if (q.id) c.ids[q.id] = 1; if (q.stem) c.stems.push(q.stem); });
      saveBankCache(c);
      var removed = 0;
      var ids = {}, files = {};
      items.forEach(function (q) { if (q.id) ids[q.id] = 1; if (q.file) files[q.file] = 1; });
      if (window.Bank && Bank.reconcile) removed = Bank.reconcile(ids, files);
      /* the ids the pool holds right now: what the backfill compares against,
         so a question that is missing gets sent again however long it has been
         missing */
      return { added: r.added, skipped: r.skipped, total: items.length, removed: removed, ids: ids };
    }).catch(function (e) { return { error: (e && e.message) || String(e) }; });
  }

  /* Send whole-curriculum questions to the pool. opts.have is the set of ids
     the pool already holds, read fresh on every load: that, not a local list,
     is what decides whether something is missing. A write is recorded as done
     only once Firestore has taken it, so a refused write is retried on the
     next load instead of being remembered as sent. */
  function publishQuestions(items, opts) {
    if (!canUseShared() || !items || !items.length) return Promise.resolve({ skipped: true });
    var have = (opts && opts.have) || null;
    var c = bankCache();
    var out = { sent: 0, skipped: 0, failed: 0, error: "" };
    var norm = (window.Bank && Bank.norm) ? Bank.norm : function (x) { return String(x || "").toLowerCase(); };
    var haveStem = {};
    (c.stems || []).forEach(function (x) { haveStem[norm(x)] = 1; });
    var inFlight = {};
    var book = curriculumFile();
    var chain = Promise.resolve();
    items.forEach(function (q) {
      if (!q || !q.stem) return;
      /* only the book is shared. A question made from one of his own files, or
         from a section of the book, stays on his own account. */
      var isBook = (window.Bank && Bank.isBookQuestion) ? Bank.isBookQuestion(q, book) : (q.pool === "curriculum");
      if (!isBook) { out.skipped++; return; }
      var id = q.id || ("q-" + hash(norm(q.stem)));
      /* With a pool snapshot in hand the pool decides, and the device's own
         cache is not consulted: a cache left by an older build marked questions
         as sent before their write returned, and would block them for ever.
         Without a snapshot (a fresh generation) the cache still guards a repeat. */
      var known = have ? !!have[id] : (!!c.ids[id] || !!haveStem[norm(q.stem)]);
      if (known) { out.skipped++; return; }
      if (inFlight[id]) { out.skipped++; return; }
      var item = JSON.parse(JSON.stringify(q));
      item.id = id;
      item.by = item.by || ((window.Store && Store.currentUser() && Store.currentUser().id) || "");
      inFlight[id] = 1;
      chain = chain.then(function () {
        return Store.saveSharedQuestion(item).then(function () {
          out.sent++;
          c.ids[id] = 1;
          c.stems.push(q.stem);
          haveStem[norm(q.stem)] = 1;
        }).catch(function (e) {
          out.failed++;
          out.error = out.error || ((e && e.message) || String(e));
        });
      });
    });
    return chain.then(function () { saveBankCache(c); return out; });
  }

  /* ------------------------------------------------------------- backfill
     Questions generated before an account was in cloud mode never reached the
     shared pool. On every load, take this account's whole-curriculum questions
     and send the ones the pool does not already hold. The dedupe makes it
     idempotent: a second load sends nothing. */
  function backfill(poolIds) {
    if (!canUseShared()) return Promise.resolve({ sent: 0, skipped: 0, failed: 0, total: 0 });
    var mine = (window.Bank && Bank.poolItems) ? Bank.poolItems("curriculum-all") : [];
    if (!mine.length) return Promise.resolve({ sent: 0, skipped: 0, failed: 0, total: 0 });
    return publishQuestions(mine, { have: poolIds || null }).then(function (r) {
      var rec = { at: Date.now(), sent: r.sent || 0, failed: r.failed || 0, error: r.error || "", total: mine.length };
      write(BACKFILL_KEY, JSON.stringify(rec));
      return rec;
    }).catch(function (e) {
      var rec = { at: Date.now(), sent: 0, failed: mine.length, error: (e && e.message) || String(e), total: mine.length };
      write(BACKFILL_KEY, JSON.stringify(rec));
      return rec;
    });
  }

  function lastBackfill() { return json(BACKFILL_KEY) || null; }

  /* ------------------------------------------------------- the book, central
     One copy of the whole curriculum's text in Firestore, so a colleague can
     generate whole-curriculum questions without ever uploading the book. The
     owner sends it once; every device keeps it in its archive after the first
     read, so it is downloaded once per device, not once per exam. */
  var BOOK_KEY = "__book__";

  var BOOK_INFO = null;
  var BOOK_INFO_LAST = null;   /* what the centre holds, as last read: null until known */
  var BOOK_INFO_KNOWN = false;
  function bookInfo() {
    if (BOOK_INFO) return BOOK_INFO;
    /* no centre to ask: that is an answer, not a reason to ask again */
    if (!canUseShared()) { BOOK_INFO_KNOWN = true; BOOK_INFO_LAST = null; return Promise.resolve(null); }
    BOOK_INFO = Store.loadBookText().then(function (doc) {
      BOOK_INFO_KNOWN = true;
      if (!doc || !doc.text) { BOOK_INFO_LAST = null; return null; }
      /* the centre names the book: remember it, so the curriculum rows and the
         share filter agree with it on this device */
      if (doc.name) { try { localStorage.setItem(window.Bank.BOOK_NAME_KEY, doc.name); } catch (e) {} }
      BOOK_INFO_LAST = { name: doc.name || curriculumFile() || "", chars: doc.chars };
      return BOOK_INFO_LAST;
    }).catch(function () { BOOK_INFO_KNOWN = true; BOOK_INFO_LAST = null; return null; });
    return BOOK_INFO;
  }
  /* the last known state, for a screen that has to draw itself right now */
  function bookInfoNow() { return BOOK_INFO_LAST; }
  function bookInfoKnown() { return BOOK_INFO_KNOWN; }
  function bookInfoReset() { BOOK_INFO = null; BOOK_INFO_KNOWN = false; }

  function bookText() {
    function fromCentre() {
      if (!canUseShared()) return Promise.resolve(null);
      return Store.loadBookText().then(function (doc) {
        if (!doc || !doc.text) return null;
        if (doc.name) { try { localStorage.setItem(window.Bank.BOOK_NAME_KEY, doc.name); } catch (e) {} }
        var rec = { name: BOOK_KEY, label: doc.name || curriculumFile() || "", text: doc.text };
        if (window.Archive) return Archive.put(rec).then(function () { return { name: rec.label, text: doc.text }; });
        return { name: rec.label, text: doc.text };
      }).catch(function () { return null; });
    }
    if (!window.Archive) return fromCentre();
    return Archive.get(BOOK_KEY).then(function (rec) {
      if (rec && rec.text) return { name: rec.label || curriculumFile() || "", text: rec.text };
      return fromCentre();
    }).catch(fromCentre);
  }

  /* the owner's device sends the book once, without being asked, when it holds
     the text already. Nothing else ever writes it. */
  function seedBook() {
    if (!canUseShared() || !isAdmin()) return Promise.resolve({ skipped: true });
    var name = curriculumFile();
    if (!name || !window.Archive) return Promise.resolve({ skipped: true });
    return Archive.get(name).then(function (rec) {
      if (!rec || !rec.text) return { none: true };
      return Store.loadBookText().then(function (doc) {
        if (doc && doc.text && doc.chars === rec.text.length && doc.name === name) return { same: true };
        return Store.saveBookText(rec.text, name).then(function (r) { BOOK_INFO = null; return { sent: true, chars: r.chars }; });
      });
    }).catch(function (e) { return { error: (e && e.message) || String(e) }; });
  }

  /* ------------------------------------------------------------- the roles */
  function isAdmin() {
    try { return !!(window.Store && Store.isAdmin && Store.isAdmin()); } catch (e) { return false; }
  }
  function isMember() {
    try { return !!(window.Store && Store.currentUser && Store.currentUser()) && !isAdmin(); } catch (e) { return false; }
  }

  /* The one file that carries the whole curriculum, worked out from the
     questions themselves: the file holding the most whole-curriculum
     questions. That file is the book everybody practises from, so it stays;
     every other file a person uploads is theirs to remove. It used to come
     from a list frozen at the last publish, which nothing refreshed once the
     publish button was gone. */
  function curriculumFile() {
    return (window.Bank && Bank.curriculumFile) ? Bank.curriculumFile() : "";
  }
  function lockedSources() {
    /* Nothing is locked any more. The book is the file the curriculum rows and
       the share filter use, but it is the person's own file and they can still
       remove it, with the same confirm as any other. */
    return [];
  }
  function isLocked(file) {
    var f = String(file || "");
    if (!f) return false;
    return lockedSources().some(function (n) { return String(n) === f; });
  }

  /* one entry point from sign-in: the shared bank for everyone, the inherited
     instructions and scope for members */
  function noteState(v) { write(STATE_KEY, JSON.stringify(v || {})); }
  function state() { return json(STATE_KEY) || null; }
  function pubState() { return json(PUB_KEY) || null; }

  function onLoad() {
    if (!canUseShared()) return Promise.resolve({ skipped: true });
    return syncBank().then(function (bank) {
      return backfill(bank && bank.ids).then(function (bf) {
      if (isAdmin()) { try { seedBook(); } catch (e) {} }
      if (isAdmin() && instrShared()) { try { syncSharedInstr(); } catch (e) {} }
      return adopt().then(function (rest) {
        noteState({
          at: Date.now(),
          ok: !rest.error && !rest.skipped,
          error: rest.error || "",
          none: !!rest.none,
          bankAdded: rest.bankAdded || 0,
          bankFromOthers: (bank && bank.added) || 0,
          instr: rest.instr || "none",
          backfilled: bf.sent || 0,
          backfillFailed: bf.failed || 0,
          backfillError: bf.error || ""
        });
        return { bank: bank, adopt: rest, backfill: bf };
      });
      });
    });
  }

  /* ------------------------------------------------------------- publishing */
  function payload() {
    var bank = {};
    try { bank = JSON.parse(localStorage.getItem("aptd.bank.v2") || "{}") || {}; } catch (e) { bank = {}; }
    var time = null;
    try { time = JSON.parse(localStorage.getItem("aptd.time.v1") || "null"); } catch (e) { time = null; }
    var opts = (window.App && App.s && App.s.opts) || {};
    return {
      version: 1,
      bank: bank,
      sources: (window.Bank && Bank.sources) ? Bank.sources() : [],
      instructions: String(read("aptd.instr.v1") || "").trim(),
      scope: String(read("aptd.scope.v1") || "").trim(),
      defaults: {
        time: time || null,
        order: opts.order || null,
        feedback: opts.feedback || null,
        level: opts.level || null
      }
    };
  }

  /* what a publish would carry, for the confirm that comes before it */
  function summary() {
    var p = payload(), questions = 0, files = 0;
    Object.keys(p.bank || {}).forEach(function (f) {
      var items = (p.bank[f] || {}).items || [];
      if (items.length) files++;
      questions += items.length;
    });
    return {
      questions: questions,
      sources: files,
      instrLines: p.instructions ? p.instructions.split("\n").filter(function (x) { return x.trim(); }).length : 0,
      scopeLines: p.scope ? p.scope.split("\n").filter(function (x) { return x.trim(); }).length : 0,
      hasDefaults: !!(p.defaults && (p.defaults.time || p.defaults.order || p.defaults.feedback || p.defaults.level))
    };
  }

  function publishFail(e) {
    var sum = summary();
    write(PUB_KEY, JSON.stringify({ at: Date.now(), ok: false, error: (e && e.message) || String(e), questions: sum.questions, sources: sum.sources }));
  }

  function publish() {
    var p = payload();
    var sum = summary();
    return Store.publishShared(p).then(function (doc) {
      var m = meta() || {};
      m.publishedAt = doc.publishedAt;
      m.publishedBy = doc.publishedBy;
      m.publishedName = doc.publishedName;
      m.locked = (doc.sources || []).map(function (x) { return x && x.file; }).filter(Boolean);
      saveMeta(m);
      write(PUB_KEY, JSON.stringify({ at: Date.now(), ok: true, error: "", questions: sum.questions, sources: sum.sources }));
      return doc;
    });
  }

  /* ------------------------------------------------------- the one switch
     "Share my instructions with everyone". On: his instructions live in one
     small document every signed-in account reads, shown read-only. Off: the
     document is removed and nobody sees them. */
  function instrShared() { return read(INSTR_SHARE_KEY) === "1"; }

  function setInstrShared(on) {
    write(INSTR_SHARE_KEY, on ? "1" : "0");
    if (!on) return Store.clearSharedInstr().catch(function () { return false; });
    return Store.saveSharedInstr(String(read("aptd.instr.v1") || "").trim()).catch(function () { return false; });
  }

  function syncSharedInstr() {
    if (!instrShared() || !canUseShared() || !isAdmin()) return Promise.resolve({ skipped: true });
    return Store.saveSharedInstr(String(read("aptd.instr.v1") || "").trim()).catch(function () { return false; });
  }

  /* One question out of the shared pool, by the owner. It leaves the pool and
     this device's copy in the same breath, because the next load backfills
     whatever this device still holds: deleting only the pool copy would put it
     back. Other devices drop theirs on their next sync. */
  function deleteQuestion(id) {
    if (!id) return Promise.resolve({ deleted: false });
    function local() {
      var hit = (window.Bank && Bank.removeItem) ? Bank.removeItem(id) : false;
      var c = bankCache();
      if (c.ids) { delete c.ids[id]; saveBankCache(c); }
      return { deleted: !!hit };
    }
    if (!canUseShared()) return Promise.resolve(local());
    return Store.deleteSharedQuestion(id).then(local).catch(function (e) {
      return { error: (e && e.message) || String(e) };
    });
  }

  /* ------------------------------------------------- the owner's pool delete
     Every question in the pool, grouped by the file it came from and the
     account that published it, so the owner can take one file's rows out for
     good. The owner can only delete pool rows: another account's own device
     data is out of reach by design, and does not need reaching, because the
     copies everyone adopted are marked as published and reconcile against the
     pool on their next load. */
  function poolFiles(authorId) {
    if (!canUseShared()) return Promise.resolve([]);
    return Store.listSharedQuestions().then(function (list) {
      var by = {};
      (list || []).forEach(function (q) {
        if (!q || !q.file) return;
        if (authorId && q.by && q.by !== authorId) return;
        var row = by[q.file] || (by[q.file] = { file: q.file, count: 0 });
        row.count++;
      });
      return Object.keys(by).map(function (f) { return by[f]; })
        .sort(function (a, b) { return b.count - a.count || (a.file < b.file ? -1 : 1); });
    }).catch(function () { return []; });
  }

  function deletePoolFile(file, authorId) {
    var f = String(file || "");
    if (!f) return Promise.resolve({ deleted: 0 });
    if (!isAdmin()) return Promise.resolve({ deleted: 0, error: "only the owner can remove pool questions" });
    return Store.listSharedQuestions().then(function (list) {
      var hit = (list || []).filter(function (q) {
        if (!q || q.file !== f) return false;
        return !authorId || !q.by || q.by === authorId;
      });
      var chain = Promise.resolve(), gone = 0;
      hit.forEach(function (q) {
        chain = chain.then(function () {
          return Store.deleteSharedQuestion(q.id).then(function () { gone++; }).catch(function () {});
        });
      });
      return chain.then(function () {
        /* his own device holds these as his own questions, not as adopted
           copies, so nothing would drop them there: take them out here too */
        var mine = (window.Store && Store.currentUser && Store.currentUser()) ? Store.currentUser().id : "";
        var local = 0;
        if (mine && (!authorId || authorId === mine) && window.Bank && Bank.removeItem) {
          hit.forEach(function (q) { if (Bank.removeItem(q.id)) local++; });
        }
        return { deleted: gone, local: local };
      });
    }).catch(function (e) { return { deleted: 0, error: (e && e.message) || String(e) }; });
  }

  /* Remove a published source for everyone: its questions leave the shared
     pool and the owner's own bank, then a publish makes that the complete
     published set, which members reconcile against on their next load. */
  function removePublishedSource(file) {
    var f = String(file || "");
    if (!f) return Promise.reject(new Error("no source"));
    if (!isAdmin()) return Promise.reject(new Error("only the owner can remove a published source"));
    var mine = (window.Bank && Bank.items) ? Bank.items().filter(function (q) { return q && q.file === f; }).length : 0;
    return Store.deleteSharedQuestionsForFile(f).then(function (sharedRemoved) {
      if (window.Bank && Bank.clearSource) Bank.clearSource(f, { force: true });
      return publish().then(function () {
        return { file: f, fromBank: mine, fromShared: sharedRemoved };
      });
    });
  }

  /* --------------------------------------------------------------- adopting */
  function canAdopt() {
    try {
      if (!window.Store) return false;
      if (Store.mode() !== "firebase") return false;
      if (!Store.currentUser()) return false;
      if (Store.isAdmin && Store.isAdmin()) return false;   /* the owner keeps his own */
      return true;
    } catch (e) { return false; }
  }

  function applyDefaultsOnce(d) {
    if (!d) return false;
    var changed = false;
    try {
      if (d.time && !localStorage.getItem("aptd.time.v1")) {
        localStorage.setItem("aptd.time.v1", JSON.stringify(d.time));
        changed = true;
      }
      var s = window.App && App.s;
      if (s && s.opts) {
        if (d.order && !s.opts.order) { s.opts.order = d.order; changed = true; }
        if (d.feedback && !s.opts.feedback) { s.opts.feedback = d.feedback; changed = true; }
        if (d.level && !s.opts.level) { s.opts.level = d.level; changed = true; }
      }
    } catch (e) {}
    return changed;
  }

  /* Runs on load for a signed-in member. Safe to run every time: the bank merge
     is idempotent, and the instructions are only inherited, never overwritten. */
  function adopt() {
    if (!canAdopt()) return Promise.resolve({ skipped: true });
    return Store.loadSharedInstr().then(function (doc) {
      if (!doc || !doc.text) return { none: true };
      var out = { bankAdded: 0, bankSkipped: 0, instr: "none", scope: "none", defaults: false,
                  publishedAt: doc.publishedAt || 0, publishedName: doc.publishedName || "" };

      if (doc.text) {
        write(INSTR_KEY, doc.text);
        var own = "";
        try { own = localStorage.getItem("aptd.instr.v1") || ""; } catch (e) {}
        out.instr = String(own || "").trim() ? "kept-own" : "inherited";
      }


      if (doc.sources) {
        var mm = meta() || {};
        mm.locked = doc.sources.map(function (x) { return x && x.file; }).filter(Boolean);
        saveMeta(mm);
      }

      var m = meta() || {};
      m.publishedAt = doc.publishedAt || m.publishedAt || 0;
      m.publishedBy = doc.publishedBy || m.publishedBy || "";
      m.publishedName = doc.publishedName || m.publishedName || "";
      m.adoptedAt = Date.now();
      m.instr = out.instr;
      m.scope = out.scope;
      m.bankAdded = (m.bankAdded || 0) + out.bankAdded;
      saveMeta(m);
      return out;
    }).catch(function (e) {
      return { error: (e && e.message) || String(e) };
    });
  }

  return {
    INSTR_KEY: INSTR_KEY,
    inheritedInstr: inheritedInstr,
    inheritedScope: inheritedScope,
    effectiveInstr: effectiveInstr,
    hasInherited: hasInherited,
    defaults: defaults,
    meta: meta,
    summary: summary,
    payload: payload,
    publish: publish,
    publishFail: publishFail,
    removePublishedSource: removePublishedSource,
    deleteQuestion: deleteQuestion,
    poolFiles: poolFiles,
    deletePoolFile: deletePoolFile,
    backfill: backfill,
    lastBackfill: lastBackfill,
    bookInfo: bookInfo,
    bookInfoNow: bookInfoNow,
    bookInfoKnown: bookInfoKnown,
    bookInfoReset: bookInfoReset,
    bookText: bookText,
    seedBook: seedBook,
    instrShared: instrShared,
    setInstrShared: setInstrShared,
    syncSharedInstr: syncSharedInstr,
    state: state,
    pubState: pubState,
    adopt: adopt,
    onLoad: onLoad,
    syncBank: syncBank,
    publishQuestions: publishQuestions,
    isAdmin: isAdmin,
    isMember: isMember,
    lockedSources: lockedSources,
    curriculumFile: curriculumFile,
    isLocked: isLocked,
    canAdopt: canAdopt,
    /* tests only */
    _clear: function () {
      [INSTR_KEY, SCOPE_KEY, META_KEY, DEF_KEY, "aptd.shared.bankcache.v1", STATE_KEY, PUB_KEY, INSTR_SHARE_KEY, BACKFILL_KEY].forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
    }
  };
})();
