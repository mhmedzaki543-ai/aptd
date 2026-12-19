/* ==========================================================================
   APTD Prep — carrying his own data with the account
   The four things that belong to him travel together: the question bank (and
   the sources it came from), his instructions, his settings and his results.
   Results already live in their own per-user collection; this file keeps the
   other three in step.

   In local mode nothing here runs at all: the device is the only copy and the
   card in Settings says so. In firebase mode every save is mirrored to
   users/<uid>/data/<name> after a short pause, and a save that cannot reach
   the server stays on the device, is marked as waiting, and is tried again.
   The device copy is never deleted to make room for the server copy.
   ========================================================================== */
window.Sync = (function () {
  var STATE_KEY = "aptd.sync.v1";
  var CONFLICT_KEY = "aptd.sync.conflict.v1";
  var PAUSE = 800;              /* let a burst of saves settle before sending */
  var RETRY = 30000;            /* and try a failed one again this often */
  var WRITE_TIMEOUT = 12000;    /* a write that has not answered by now is not going to */
  var CHUNK = 10;               /* questions in flight together: a phone cannot carry 322 at once */
  var PER_ATTEMPT = 40;         /* what one attempt carries before it rests and continues */
  var BANK_ATTEMPT_MS = 60000;  /* the longest one attempt may take, so the card never sits silent */
  var bankProgress = { done: 0, total: 0 };
  /* what the account last said, per item, so a settled item is not sent again */
  var remoteSeen = {};
  /* true while this file is writing to the device itself */
  var quietWrite = false;
  /* a refusal is terminal until something changes: the retries back off, so
     the card cannot sit there pulsing at a wall that will not move */
  var BACKOFF = [60000, 300000, 900000, 3600000];

  /* the local keys that follow the account, one document each */
  var ITEMS = [
    { name: "bank",  key: "aptd.bank.v2",       kind: "json" },
    { name: "instr", key: "aptd.instr.v1",      kind: "string" },
    { name: "scope", key: "aptd.scope.v1",      kind: "string" },
    { name: "limit", key: "aptd.tokenlimit.v1", kind: "string" },
    { name: "model", key: "aptd.gemini.model",  kind: "string" },
    { name: "time",  key: "aptd.time.v1",       kind: "json" },
    { name: "lang",  key: "aptd.lang",          kind: "string" }
  ];

  var forced = null;            /* tests set this to exercise the firebase path */
  var remote = null;            /* tests swap in a stub; the app uses Store */
  var timer = null;
  var running = false;

  function mode() {
    if (forced) return forced;
    try { return (window.Store && Store.mode) ? Store.mode() : "local"; } catch (e) { return "local"; }
  }
  function signedIn() {
    try {
      if (forced) return !!forcedUser;
      var u = window.Store && Store.currentUser ? Store.currentUser() : null;
      return !!u;
    } catch (e) { return false; }
  }
  var forcedUser = false;

  function item(name) {
    for (var i = 0; i < ITEMS.length; i++) if (ITEMS[i].name === name) return ITEMS[i];
    return null;
  }
  function keyOf(k) {
    for (var i = 0; i < ITEMS.length; i++) if (ITEMS[i].key === k) return ITEMS[i];
    return null;
  }

  function readState() {
    try { return JSON.parse(localStorage.getItem(STATE_KEY) || "{}") || {}; } catch (e) { return {}; }
  }
  function writeState(st) {
    try { localStorage.setItem(STATE_KEY, JSON.stringify(st)); } catch (e) {}
  }
  function mark(name, state, err) {
    var st = readState();
    st[name] = { state: state, at: Date.now(), err: err ? String(err).slice(0, 200) : "" };
    writeState(st);
  }

  /* what this device holds for one item, or null when it holds nothing */
  function readLocal(name) {
    if (name === "sources") {
      try { return (window.Bank && Bank.sources) ? Bank.sources() : []; } catch (e) { return []; }
    }
    var it = item(name);
    if (!it) return null;
    var raw = null;
    try { raw = localStorage.getItem(it.key); } catch (e) { return null; }
    if (raw == null) return null;
    if (it.kind === "json") {
      try { return JSON.parse(raw); } catch (e) { return raw; }
    }
    return raw;
  }
  function writeLocal(name, payload) {
    var it = item(name);
    if (!it || payload == null) return false;
    try {
      /* writing down what the account already holds is not a change that has
         to go back up: it must not mark the item pending again */
      quietWrite = true;
      localStorage.setItem(it.key, it.kind === "json" ? JSON.stringify(payload) : String(payload));
      return true;
    } catch (e) { return false; } finally { quietWrite = false; }
  }

  function adapter() {
    if (remote) return remote;
    return {
      save: function (n, p) { return Store.saveUserData(n, p); },
      load: function (n) { return Store.loadUserData(n); },
      list: function () { return Store.listUserData(); },
      listResults: function () { return Store.listResults(); },
      saveResult: function (r) { return Store.saveResult(r); },
      saveQuestion: function (uid, id, q) { return Store.saveQuestion(uid, id, q); },
      loadQuestions: function (uid) { return Store.loadQuestions(uid); },
      saveBankIndex: function (uid, index) { return Store.saveBankIndex(uid, index); },
      loadBankIndex: function (uid) { return Store.loadBankIndex(uid); }
    };
  }

  function canSync() {
    return mode() === "firebase" && signedIn() && !(window.Store && Store.isDemo && Store.isDemo());
  }

  /* ---------------------------------------------------------------- pushing
     One document per item, plus the source list whenever the bank moves. */
  function pushOne(name) {
    if (name === "bank") {
      return convergeBank(uidNow()).then(function (r) {
        return { name: "bank", pushed: !r.failed, failed: !!r.failed, error: r.error };
      });
    }
    var payload = readLocal(name);
    if (payload == null) { mark(name, "empty"); return Promise.resolve({ name: name, empty: true }); }
    if (remoteSeen.hasOwnProperty(name) && JSON.stringify(remoteSeen[name]) === JSON.stringify(payload)) {
      /* the account already holds exactly this: there is nothing to send, and
         sending it again is how a settled item kept re-sending itself */
      mark(name, "synced");
      return Promise.resolve({ name: name, same: true, pushed: false });
    }
    mark(name, "pending");
    return adapter().save(name, payload).then(function () {
      remoteSeen[name] = payload;
      mark(name, "synced");
      return { name: name, pushed: true };
    }).catch(function (e) {
      /* the device keeps its copy; this is only a note that the server is behind */
      mark(name, "failed", e && e.message ? e.message : e);
      return { name: name, failed: true, error: (e && e.message) || String(e) };
    });
  }

  function dirtyNames() {
    var st = readState(), out = [];
    Object.keys(st).forEach(function (n) {
      if (st[n] && (st[n].state === "pending" || st[n].state === "failed")) out.push(n);
    });
    return out;
  }

  /* what the last attempt did, in numbers the card can print: a button that
     says "send now" has to say what happened when it was pressed */
  var lastFlush = null;
  function note(rec) { lastFlush = rec; return rec; }
  function isBusy() { return running; }

  /* the backoff: zero means normal, and it climbs one step per refusal */
  var backoff = { step: 0, until: 0, reason: "", kind: "" };
  function refusedKind(err) {
    var t = String((err && (err.message || err.code || err)) || "");
    if (/permission|insufficient|denied|unauthor/i.test(t)) return "rules";
    if (/quota|deadline|unavailable|network|offline|timeout/i.test(t)) return "network";
    return "other";
  }
  function slowDown(err) {
    var kind = refusedKind(err);
    var ms = BACKOFF[Math.min(backoff.step, BACKOFF.length - 1)];
    backoff.step = Math.min(backoff.step + 1, BACKOFF.length - 1);
    backoff.until = Date.now() + ms;
    backoff.reason = String((err && (err.message || err)) || "");
    backoff.kind = kind;
    return ms;
  }
  function resetBackoff() { backoff.step = 0; backoff.until = 0; backoff.reason = ""; backoff.kind = ""; }
  function backingOff() { return backoff.until > Date.now(); }

  /* nothing waits forever: a promise that has not settled by the deadline is
     treated as a refusal, so the card always comes back to rest */
  function within(p, ms, label) {
    return new Promise(function (resolve) {
      var done = false;
      var t = setTimeout(function () {
        if (done) return;
        done = true;
        resolve({ name: label, failed: true, error: "the account did not answer in " + Math.round(ms / 1000) + "s" });
      }, ms);
      Promise.resolve(p).then(function (v) {
        if (done) return;
        done = true; clearTimeout(t); resolve(v);
      }, function (e) {
        if (done) return;
        done = true; clearTimeout(t);
        resolve({ name: label, failed: true, error: (e && e.message) || String(e) });
      });
    });
  }

  function flush() {
    if (running) return Promise.resolve(note({ at: Date.now(), alreadyRunning: true }));
    if (!canSync()) {
      /* nothing to do in local mode: the device is the only copy */
      return Promise.resolve(note({ at: Date.now(), local: true }));
    }
    running = true;
    var names = dirtyNames();
    if (names.indexOf("bank") >= 0 && names.indexOf("sources") < 0) names.push("sources");
    if (!names.length) { running = false; return Promise.resolve(note({ at: Date.now(), nothing: true, sent: 0, failed: 0 })); }
    return Promise.all(names.map(function (n) {
      return within(pushOne(n), n === "bank" ? BANK_ATTEMPT_MS : WRITE_TIMEOUT, n);
    })).then(function (res) {
      running = false;
      var sent = res.filter(function (r) { return r && r.pushed; }).length;
      var fails = res.filter(function (r) { return r && r.failed; });
      var partial = res.filter(function (r) { return r && r.partial; });
      if (fails.length) {
        /* a write that timed out is a failure like any other: the item says so,
           and the card prints the reason instead of going quiet */
        fails.forEach(function (r) { if (r.name) mark(r.name, "failed", (r.step === "read" ? "reading: " : "writing: ") + (r.error || "refused")); });
        var ms = slowDown(fails[0].error);
        var finish = function () {
          return note({
            at: Date.now(), asked: names.length, sent: sent, failed: fails.length,
            nextTryAt: backoff.until, backoffMs: ms, kind: backoff.kind,
            errors: fails.map(function (r) { return r.name + ": " + (r.error || "refused"); })
          });
        };
        if (refusedKind(fails[0].error) === "rules") { backoff.kind = "rules"; return finish(); }
        /* silence is not a refusal: ask the network itself before the card
           blames the account, and wait for the answer so the card is settled
           by the time this promise resolves */
        return within(window.Store && Store.reach ? Store.reach() : Promise.resolve(true), 6000, "reach").then(function (ok) {
          backoff.kind = (ok === true) ? "slow" : "offline";
          return finish();
        });
      }
      resetBackoff();
      return note({
        at: Date.now(), asked: names.length, sent: sent, failed: 0, errors: []
      });
    }).catch(function (e) {
      running = false;
      var ms = slowDown(e);
      return note({ at: Date.now(), error: (e && e.message) || String(e), nextTryAt: Date.now() + ms, backoffMs: ms, kind: backoff.kind });
    });
  }

  function schedule() {
    if (!canSync()) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(function () { timer = null; if (backingOff()) return; flush(); }, PAUSE);
  }

  /* a save landed on this device: note it, and send it when we can */
  function touch(key) {
    var it = keyOf(key);
    if (!it) return;
    if (!canSync()) { mark(it.name, mode() === "firebase" ? "pending" : "local"); return; }
    mark(it.name, "pending");
    if (it.name === "bank") mark("sources", "pending");
    /* while the account is refusing, the save is recorded as pending and the
       card says so; it does not start another attempt that would fail again */
    if (backingOff()) return;
    schedule();
  }

  /* ------------------------------------------------------------- results
     Before cloud mode, every exam a person took was saved on this device under
     "res.<local id>", one key per account that ever signed in here. A new
     cloud account reads its results from users/<uid>/results, which starts
     empty, so those exams look lost while sitting right there in the browser.
     They are carried up on the first sign-in: every key that looks like a
     local results key, merged by id, skipping what the account already has,
     and the device copies are left exactly where they are. */
  var RESULTS_PREFIX = "aptd.v1.res.";

  function localResultKeys() {
    var out = [];
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf(RESULTS_PREFIX) === 0) out.push(k);
      }
    } catch (e) {}
    return out;
  }

  function localResults() {
    var all = [], ids = {};
    localResultKeys().forEach(function (k) {
      var arr = [];
      try { arr = JSON.parse(localStorage.getItem(k) || "[]") || []; } catch (e) { arr = []; }
      (arr || []).forEach(function (r) {
        if (!r || !r.id || ids[r.id]) return;
        ids[r.id] = 1;
        all.push(r);
      });
    });
    return all;
  }

  function carryResults() {
    var a = adapter();
    var mine = localResults();
    if (!a.listResults || !a.saveResult) return Promise.resolve({ unsupported: true, added: 0, total: mine.length });
    if (!mine.length) { return Promise.resolve({ added: 0, total: 0, alreadyThere: 0 }); }
    return a.listResults().then(function (remote) {
      var have = {};
      (remote || []).forEach(function (r) { if (r && r.id) have[r.id] = 1; });
      var add = mine.filter(function (r) { return !have[r.id]; });
      return Promise.all(add.map(function (r) { return a.saveResult(r); })).then(function () {
        var st = readState();
        st.results = { state: "synced", at: Date.now(), err: "",
                       carried: ((st.results && st.results.carried) || 0) + add.length };
        writeState(st);
        return { added: add.length, total: mine.length, alreadyThere: mine.length - add.length };
      });
    }).catch(function (e) {
      mark("results", "failed", (e && e.message) || e);
      return { added: 0, total: mine.length, error: (e && e.message) || String(e) };
    });
  }

  /* -------------------------------------------------------------- sign-in
     The first time an account sees this device: anything here that the
     account does not have goes up. Anything the account has and this device
     does not comes down. When both sides hold something different, the
     device's copy is what the app keeps using, it goes up, and the other
     copy is kept aside so nothing is silently thrown away. */
  function recordConflict(name, remotePayload) {
    var all = [];
    try { all = JSON.parse(localStorage.getItem(CONFLICT_KEY) || "[]") || []; } catch (e) { all = []; }
    /* an item is named once, however many passes it took to settle: five lines
       of the same name read as five broken things */
    all = all.filter(function (c) { return c && c.name !== name; });
    all.unshift({ name: name, at: Date.now(), payload: remotePayload });
    try { localStorage.setItem(CONFLICT_KEY, JSON.stringify(all.slice(0, 6))); } catch (e) {}
  }

  /* ------------------------------------------------------------ converging
     A device that signs in brings what it holds and takes what is there, by
     itself. Nothing is asked, nothing is overwritten, and running it twice or
     on two devices at once lands on the same state, because every merge is a
     union. A question is identified by its own text, so the same question on
     both sides is one question, not two. */
  function contentId(q) {
    var t = String((q && q.stem) || "");
    var h = 5381;
    for (var i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0;
    return (q && q.id) || ("q" + h.toString(36) + t.length.toString(36));
  }
  function normStem(q) {
    try { if (window.Bank && Bank.norm) return Bank.norm(q && q.stem); } catch (e) {}
    return String((q && q.stem) || "").toLowerCase().replace(/\s+/g, " ").trim();
  }
  function mergeBank(localP, remoteP) {
    var out = {}, seenId = {}, seenStem = {}, added = 0, same = 0;
    function take(src) {
      var from = src || {};
      Object.keys(from).forEach(function (file) {
        var items = (from[file] || {}).items || [];
        if (!items.length) return;
        var bucket = out[file] || (out[file] = { items: [], seen: {}, addedAt: (from[file] || {}).addedAt || Date.now() });
        bucket.items = bucket.items || [];
        items.forEach(function (q) {
          if (!q || !q.stem) return;
          var id = contentId(q), st = normStem(q);
          if (seenId[id] || seenStem[st]) { same++; return; }
          seenId[id] = 1; seenStem[st] = 1;
          bucket.items.push(q);
          added++;
        });
      });
    }
    take(remoteP);
    var before = added;
    take(localP);
    return { value: out, fromDevice: added - before, total: added, alreadyThere: same };
  }
  function mergeSources(localP, remoteP) {
    var out = [], seen = {};
    ([]).concat(remoteP || []).concat(localP || []).forEach(function (x) {
      var k = (x && (x.file || x.name)) || "";
      if (!k || seen[k]) return;
      seen[k] = 1; out.push(x);
    });
    return { value: out, total: out.length };
  }
  /* settings are one value each, so they cannot be a union: the account is the
     shared truth and the device's differing value is kept and reported, never
     dropped on the floor */
  function resolveSetting(localP, remoteP) {
    return { value: remoteP, deviceKept: localP, changed: true };
  }
  function mergePayload(name, localP, remoteP) {
    if (name === "bank") return mergeBank(localP, remoteP);
    if (name === "sources") return mergeSources(localP, remoteP);
    return resolveSetting(localP, remoteP);
  }

  /* which account this browser's data belongs to: set the first time a device
     converges, so a second account on the same machine is never handed the
     first one's questions */
  var OWNER_KEY = "aptd.sync.uid";
  function ownerTag() { try { return localStorage.getItem(OWNER_KEY) || ""; } catch (e) { return ""; } }
  function setOwner(uid) { try { localStorage.setItem(OWNER_KEY, String(uid || "")); } catch (e) {} }
  function uidNow() { try { var u = Store.currentUser && Store.currentUser(); return u && u.id ? u.id : ""; } catch (e) { return ""; } }

  /* ------------------------------------------------------------ the bank
     A question lives in its own document, keyed by its own text. Converging is
     a union: take what the account holds, add what this device holds and the
     account does not, write the union down here, and send up only what is
     missing. Repeating it, or running it on two devices at once, lands on the
     same set, because the key is the text. */
  function flattenBank(payload) {
    var out = [], ids = {};
    Object.keys(payload || {}).forEach(function (file) {
      ((payload[file] || {}).items || []).forEach(function (q) {
        if (!q || !q.stem) return;
        /* a linked account's question is shown here and never sent from here:
           it belongs to the other account, and neither account's documents
           change because of the link */
        if (q.__link) return;
        var id = contentId(q);
        if (ids[id]) return;
        ids[id] = 1;
        var copy = {};
        Object.keys(q).forEach(function (k) { copy[k] = q[k]; });
        copy.id = q.id || id;
        copy.file = copy.file || file;
        out.push({ id: id, q: copy });
      });
    });
    return out;
  }
  function groupBank(list, prior) {
    var out = {};
    (list || []).forEach(function (x) {
      var q = x.q || x;
      var file = String(q.file || "shared").slice(0, 160);
      var b = out[file];
      if (!b) {
        /* the file keeps the date it was first added: a list that changes its
           own dates every pass would never stop looking different */
        b = out[file] = { items: [], seen: {}, addedAt: (prior && prior[file] && prior[file].addedAt) || (q.addedAt || 0) || Date.now() };
      }
      b.items.push(q);
      b.seen[normStem(q)] = 1;
    });
    return out;
  }
  function bankIndexFrom(grouped) {
    var files = Object.keys(grouped || {}).map(function (f) {
      return { file: f, count: ((grouped[f] || {}).items || []).length };
    });
    var total = files.reduce(function (n, f) { return n + f.count; }, 0);
    return { files: files, total: total, at: Date.now() };
  }
  function convergeBank(uid) {
    var a = adapter();
    var localPayload = readLocal("bank") || {};
    var localList = flattenBank(localPayload);
    var readFail = "";
    function readOr(p, label, fallback) {
      return within(p, WRITE_TIMEOUT, label).then(function (v) {
        if (v && v.failed && v.name) { readFail = v.name + ": " + v.error; return fallback; }
        return v;
      });
    }
    return Promise.all([
      a.loadQuestions ? readOr(a.loadQuestions(uid), "questions", []) : Promise.resolve([]),
      a.loadBankIndex ? readOr(a.loadBankIndex(uid), "index", null) : Promise.resolve(null),
      a.load ? readOr(Promise.resolve(a.load("bank")).catch(function () { return null; }), "bank", null) : Promise.resolve(null)
    ]).then(function (res) {
      if (readFail) {
        mark("bank", "failed", readFail);
        return { name: "bank", failed: true, error: readFail, step: "read" };
      }
      var cloudList = (res[0] || []).map(function (q) { return { id: contentId(q), q: q }; });
      var index = res[1];
      var legacy = res[2] && res[2].payload != null ? res[2].payload : null;

      /* the old single-document bank is read, never written again, and its
         questions join the same union: the migration is the union */
      var legacyList = legacy ? flattenBank(legacy) : [];

      /* A question is the same question when its text is the same, whatever id
         the copy on either side happens to carry: a local item is given an id
         when it is saved, and the account's document is keyed by the id it had
         when it went up, so ids alone would let one question in twice. */
      var have = {}, cloudIds = {}, cloudStem = {}, union = [], seenStem = {};
      cloudList.forEach(function (x) { cloudIds[x.id] = 1; cloudStem[normStem(x.q)] = 1; });
      cloudList.concat(legacyList).forEach(function (x) {
        var st = normStem(x.q);
        if (have[x.id] || seenStem[st]) return;
        have[x.id] = 1; seenStem[st] = 1; union.push(x);
      });
      var missing = localList.filter(function (x) { return !have[x.id] && !seenStem[normStem(x.q)]; });
      missing.forEach(function (x) { have[x.id] = 1; seenStem[normStem(x.q)] = 1; union.push(x); });

      var grouped = groupBank(union, localPayload);
      if (JSON.stringify(grouped) !== JSON.stringify(localPayload)) writeLocal("bank", grouped);

      /* send up every question the account does not hold as its own document.
         That is what lifts the old single-document bank into the new shape, and
         it is also how a question saved on this device reaches the account. */
      var perQ = typeof a.saveQuestion === "function" && typeof a.loadQuestions === "function";
      if (!perQ) {
        /* nothing to split into: the old single document is the only shape this
           storage has, so the union goes there and nothing is lost */
        return Promise.resolve(a.save("bank", grouped)).then(function () {
          mark("bank", "synced");
          return { name: "bank", merged: true, pushed: 1, total: union.length, single: true };
        });
      }
      var toWrite = union.filter(function (x) { return !cloudIds[x.id] && !cloudStem[normStem(x.q)]; });
      /* One attempt carries a fixed slice of the missing questions, in small
         chunks, each write bounded on its own. A phone with 322 questions to
         send is not one twelve-second job: it is a run that reports where it
         got to and continues from there. */
      var slice = toWrite.slice(0, PER_ATTEMPT);
      var rest = toWrite.length - slice.length;
      /* the progress counts the whole upload, not this attempt: a number that
         restarts every forty questions is not progress, it is a stuck counter */
      if (!bankProgress.total || bankProgress.done >= bankProgress.total) bankProgress = { done: 0, total: 0 };
      if (!bankProgress.total) bankProgress.total = toWrite.length;
      function writeChunk(at) {
        if (at >= slice.length) return Promise.resolve([]);
        var part = slice.slice(at, at + CHUNK);
        return Promise.all(part.map(function (x) {
          var p = (a.saveQuestion ? a.saveQuestion(uid, x.id, x.q) : Promise.resolve(true));
          return within(p, WRITE_TIMEOUT, "question").then(function (r) {
            if (r && r.failed && r.name) return { error: r.error };
            bankProgress.done++;
            return true;
          });
        })).then(function (outs) {
          return writeChunk(at + CHUNK).then(function (more) { return outs.concat(more); });
        });
      }
      var writes = slice.length ? [writeChunk(0)] : [];
      return Promise.all(writes).then(function (groups) {
        var outs = [];
        (groups || []).forEach(function (g) { if (Array.isArray(g)) outs = outs.concat(g); else if (g) outs.push(g); });
        if (rest > 0 && !outs.filter(function (o) { return o && o.error; }).length) {
          /* there is more to send: this is progress, not a failure */
          mark("bank", "pending");
          setTimeout(function () { if (!backingOff()) flush(); }, 1200);
          return {
            name: "bank", partial: true, pushed: outs.length, total: bankProgress.total,
            done: bankProgress.done, remaining: rest
          };
        }
        var refused = outs.filter(function (o) { return o && o.error; });
        if (refused.length) {
          mark("bank", "failed", refused[0].error);
          return { name: "bank", failed: true, error: refused[0].error, refused: refused.length };
        }
        var idx = bankIndexFrom(grouped);
        var sameIndex = index && index.total === idx.total &&
          JSON.stringify(index.files || []) === JSON.stringify(idx.files);
        if (sameIndex) idx = null;
        return Promise.resolve(idx && a.saveBankIndex ? a.saveBankIndex(uid, idx) : true).then(function () {
          mark("bank", "synced");
          return {
            name: "bank", merged: true, pushed: toWrite.length, total: union.length,
            pulled: Math.max(0, union.length - localList.length), legacy: legacyList.length
          };
        }).catch(function (e) {
          mark("bank", "failed", (e && e.message) || e);
          return { name: "bank", failed: true, error: (e && e.message) || String(e) };
        });
      });
    });
  }

  function onSignIn() {
    if (!canSync()) return Promise.resolve({ skipped: true });
    /* a sign-in is a change: it deserves one honest attempt, not a wait left
       over from a refusal before it */
    resetBackoff();
    var uid0 = uidNow(), tag = ownerTag();
    if (tag && uid0 && tag !== uid0) {
      /* this browser still holds another account's data: take nothing from it
         and give nothing of the account's to it */
      var st0 = readState();
      ITEMS.forEach(function (i) { st0[i.name] = { state: "failed", at: Date.now(), err: "this device holds data from another account" }; });
      writeState(st0);
      return Promise.resolve({ blocked: true, reason: "another account's data is on this device" });
    }
    if (uid0) setOwner(uid0);
    var names = ITEMS.map(function (i) { return i.name; }).concat(["sources"]);
    return Promise.all(names.map(function (n) {
      if (n === "bank") return within(convergeBank(uid0), WRITE_TIMEOUT * 3, "bank").catch(function (e) {
        mark("bank", "failed", (e && e.message) || e);
        return { name: "bank", failed: true, error: (e && e.message) || String(e) };
      });
      return adapter().load(n).then(function (doc) {
        var rp = doc && doc.payload != null ? doc.payload : null;
        remoteSeen[n] = rp;
        var lp = readLocal(n);
        if (rp != null && lp == null) {
          if (n === "sources") return { name: n, skippedSource: true };
          writeLocal(n, rp);
          mark(n, "synced");
          return { name: n, pulled: true };
        }
        if (lp != null && rp == null) {
          mark(n, "pending");
          return pushOne(n).then(function (r) { return { name: n, pushed: !!r.pushed, failed: !!r.failed }; });
        }
        if (lp != null && rp != null) {
          if (JSON.stringify(lp) === JSON.stringify(rp)) { mark(n, "synced"); return { name: n, same: true }; }
          /* both sides hold something different: merge them into one, write it
             here, and send the union up. Nothing on either side is dropped. */
          var m = mergePayload(n, lp, rp);
          if (m.deviceKept !== undefined && n !== "bank" && n !== "sources") {
            recordConflict(n, lp);          /* the account's value stands; this device's is kept here */
            writeLocal(n, m.value);
            mark(n, "synced");
            return { name: n, merged: true, setting: true, kept: true, conflict: true };
          }
          writeLocal(n, m.value);
          mark(n, "pending");
          return pushOne(n).then(function (r) {
            return { name: n, pushed: !!r.pushed, merged: true, fromDevice: m.fromDevice, total: m.total, failed: !!r.failed };
          });
        }
        return { name: n, empty: true };
      }).catch(function (e) {
        mark(n, "failed", (e && e.message) || e);
        return { name: n, failed: true, error: (e && e.message) || String(e) };
      });
    })).then(function (res) {
      /* a refusal during the sign-in is the same wall as a refusal during a
         flush: it earns the same wait, so nothing retries it on a loop */
      var failedNow = res.filter(function (r) { return r && r.failed; });
      if (failedNow.length) slowDown(failedNow[0].error);
      var out = { items: res };
      out.pushed = res.filter(function (r) { return r.pushed; }).length;
      out.pulled = res.filter(function (r) { return r.pulled; }).length;
      out.conflicts = res.filter(function (r) { return r.conflict; }).length;
      out.failed = res.filter(function (r) { return r.failed; }).length;
      return carryResults().then(function (r) {
        out.carried = r.added || 0;
        out.resultsOnDevice = r.total || 0;
        out.resultsFailed = r.error ? 1 : 0;
        return out;
      });
    });
  }

  /* ----------------------------------------------------------------- status */
  function status() {
    var st = readState();
    var items = {};
    var pending = 0, failed = 0, lastAt = 0;
    ITEMS.concat([{ name: "sources" }, { name: "results" }]).forEach(function (it) {
      var s = st[it.name] || { state: mode() === "firebase" ? "waiting" : "local", at: 0, err: "" };
      items[it.name] = s;
      if (s.state === "pending") pending++;
      if (s.state === "failed") failed++;
      if (s.at > lastAt) lastAt = s.at;
    });
    var conflicts = [];
    try { conflicts = JSON.parse(localStorage.getItem(CONFLICT_KEY) || "[]") || []; } catch (e) { conflicts = []; }
    return {
      mode: mode(),
      carried: (st.results && st.results.carried) || 0,
      signedIn: signedIn(),
      items: items,
      pending: pending,
      failed: failed,
      failedReason: (function () {
        for (var i = 0; i < ITEMS.length; i++) {
          var it = items[ITEMS[i].name];
          if (it && it.state === "failed" && it.err) return it.err;
        }
        if (items.sources && items.sources.state === "failed" && items.sources.err) return items.sources.err;
        return "";
      })(),
      lastAt: lastAt,
      conflicts: conflicts.length,
      conflictNames: conflicts.map(function (c) { return c.name; }),
      busy: running,
      bank: { done: bankProgress.done, total: bankProgress.total },
      backingOff: backingOff(),
      nextTryAt: backoff.until || 0,
      backoffKind: backoff.kind,
      lastFlush: lastFlush
    };
  }

  /* --------------------------------------------------------------- wiring
     Saves are caught where they happen, at the storage layer, so the bank and
     every card keep writing exactly the way they do today. */
  function install() {
    try {
      var proto = Object.getPrototypeOf(window.localStorage);
      if (!proto || proto.__aptdSync) return;
      var origSet = proto.setItem, origRemove = proto.removeItem;
      proto.setItem = function (k, v) {
        var r = origSet.apply(this, arguments);
        try { if (this === window.localStorage && !quietWrite) touch(String(k)); } catch (e) {}
        return r;
      };
      proto.removeItem = function (k) {
        var r = origRemove.apply(this, arguments);
        try { if (this === window.localStorage) touch(String(k)); } catch (e) {}
        return r;
      };
      proto.__aptdSync = true;
    } catch (e) {}

    try {
      /* coming back to a network is the other moment the account and the phone
         have to meet: take what the account holds, give what it lacks */
      window.addEventListener("online", function () {
        if (!canSync()) return;
        if (Store.reconnect) Store.reconnect();
        onSignIn();
      });
      setInterval(function () {
        if (!canSync()) return;
        if (backingOff()) return;
        if (dirtyNames().length) flush();
      }, RETRY);
    } catch (e) {}
  }

  install();

  return {
    items: function () { return ITEMS.map(function (i) { return { name: i.name, key: i.key }; }); },
    mode: mode,
    signedIn: signedIn,
    readLocal: readLocal,
    touch: touch,
    flush: function () {
      /* a press is the moment to tell the SDK to try the network again */
      if (window.Store && Store.reconnect) Store.reconnect();
      resetBackoff();
      return flush();
    },
    onSignIn: onSignIn,
    carryResults: carryResults,
    localResults: localResults,
    status: status, isBusy: isBusy, lastFlush: function () { return lastFlush; },
    /* tests only */
    _forceMode: function (m, user) { forced = m || null; forcedUser = !!user; },
    _setRemote: function (r) { remote = r || null; },
    _reset: function () {
      forced = null; forcedUser = false; remote = null; running = false;
      try { localStorage.removeItem(STATE_KEY); localStorage.removeItem(CONFLICT_KEY); } catch (e) {}
    }
  };
})();
