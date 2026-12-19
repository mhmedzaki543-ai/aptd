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
      localStorage.setItem(it.key, it.kind === "json" ? JSON.stringify(payload) : String(payload));
      return true;
    } catch (e) { return false; }
  }

  function adapter() {
    if (remote) return remote;
    return {
      save: function (n, p) { return Store.saveUserData(n, p); },
      load: function (n) { return Store.loadUserData(n); },
      list: function () { return Store.listUserData(); },
      listResults: function () { return Store.listResults(); },
      saveResult: function (r) { return Store.saveResult(r); }
    };
  }

  function canSync() {
    return mode() === "firebase" && signedIn() && !(window.Store && Store.isDemo && Store.isDemo());
  }

  /* ---------------------------------------------------------------- pushing
     One document per item, plus the source list whenever the bank moves. */
  function pushOne(name) {
    var payload = readLocal(name);
    if (payload == null) { mark(name, "empty"); return Promise.resolve({ name: name, empty: true }); }
    mark(name, "pending");
    return adapter().save(name, payload).then(function () {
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
    return Promise.all(names.map(pushOne)).then(function (res) {
      running = false;
      var sent = res.filter(function (r) { return r && r.pushed; }).length;
      var fails = res.filter(function (r) { return r && r.failed; });
      return note({
        at: Date.now(), asked: names.length, sent: sent, failed: fails.length,
        errors: fails.map(function (r) { return r.name + ": " + (r.error || "refused"); })
      });
    }).catch(function (e) {
      running = false;
      return note({ at: Date.now(), error: (e && e.message) || String(e) });
    });
  }

  function schedule() {
    if (!canSync()) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(function () { timer = null; flush(); }, PAUSE);
  }

  /* a save landed on this device: note it, and send it when we can */
  function touch(key) {
    var it = keyOf(key);
    if (!it) return;
    if (!canSync()) { mark(it.name, mode() === "firebase" ? "pending" : "local"); return; }
    mark(it.name, "pending");
    if (it.name === "bank") mark("sources", "pending");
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
    all.unshift({ name: name, at: Date.now(), payload: remotePayload });
    try { localStorage.setItem(CONFLICT_KEY, JSON.stringify(all.slice(0, 6))); } catch (e) {}
  }

  function onSignIn() {
    if (!canSync()) return Promise.resolve({ skipped: true });
    var names = ITEMS.map(function (i) { return i.name; }).concat(["sources"]);
    return Promise.all(names.map(function (n) {
      return adapter().load(n).then(function (doc) {
        var rp = doc && doc.payload != null ? doc.payload : null;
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
          recordConflict(n, rp);
          mark(n, "pending");
          return pushOne(n).then(function (r) { return { name: n, pushed: !!r.pushed, conflict: true, failed: !!r.failed }; });
        }
        return { name: n, empty: true };
      }).catch(function (e) {
        mark(n, "failed", (e && e.message) || e);
        return { name: n, failed: true, error: (e && e.message) || String(e) };
      });
    })).then(function (res) {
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
      lastAt: lastAt,
      conflicts: conflicts.length,
      conflictNames: conflicts.map(function (c) { return c.name; }),
      busy: running,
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
        try { if (this === window.localStorage) touch(String(k)); } catch (e) {}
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
      window.addEventListener("online", function () { if (canSync()) flush(); });
      setInterval(function () {
        if (!canSync()) return;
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
    flush: flush,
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
