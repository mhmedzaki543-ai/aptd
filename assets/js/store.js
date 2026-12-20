/* ==========================================================================
   APTD Prep — storage and accounts
   One interface, two back-ends:
     mode "local"    -> this browser (localStorage). No setup.
     mode "firebase" -> Firebase Auth + Firestore free tier. Shared devices.
   The app only ever talks to window.Store.
   ========================================================================== */
window.Store = (function () {
  var CFG = window.APTD_CONFIG || {};
  var LS = "aptd.v1.";
  var mode = CFG.mode === "firebase" ? "firebase" : "local";
  var demo = false;                 /* demo mode keeps its own namespace */
  var fb = null;                    /* firebase handles */
  var user = null;                  /* {id, name, login} */

  function ns() { return demo ? LS + "demo." : LS; }
  function get(k, d) {
    try { var v = localStorage.getItem(ns() + k); return v == null ? d : JSON.parse(v); }
    catch (e) { return d; }
  }
  function set(k, v) {
    try { localStorage.setItem(ns() + k, JSON.stringify(v)); return true; }
    catch (e) { return false; }
  }
  function del(k) { try { localStorage.removeItem(ns() + k); } catch (e) {} }

  /* The signed-in user id, in whichever mode we are in. In cloud mode that is
     the id Firebase gave the session, taken off the user object: never the
     object itself, and never a call back into this function. */
  function uid() { return mode === "firebase" ? (user ? user.id : null) : get("session", null); }

  /* the Firestore handle and the account are only usable together, and either
     can be missing for a moment: check both before touching the network */
  function accountReady() { return !!(fb && fb.dbMod && uid()); }

  /* results live on the device under the account they belong to, so they show
     even when the account cannot be reached */
  function resKey() { return "res." + (uid() || "device"); }
  function deviceResults() { return get(resKey(), []); }
  function putDeviceResults(list) { set(resKey(), (list || []).slice(0, 200)); }

  /* Legacy hash, kept only to read accounts created before PBKDF2 landed. */
  function hash(s) {
    var h = 5381, i;
    for (i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
    return "h" + h.toString(36) + "_" + s.length;
  }

  /* ---------------------------------------------------------------- crypto
     A static site has no server to hash a password for it, so the browser does
     it: PBKDF2-SHA256, a random salt per account, 150k rounds. The stored value
     is the derived key, never the password. crypto.subtle needs https or
     localhost, which is what GitHub Pages gives us. If it is unavailable the
     app falls back to the old hash and says so in the console. */
  var ITER = 150000;
  function hasSubtle() { return !!(window.crypto && window.crypto.subtle && window.TextEncoder); }
  function randBytes(n) {
    var b = new Uint8Array(n);
    (window.crypto || {}).getRandomValues ? window.crypto.getRandomValues(b) : (function () { for (var i = 0; i < n; i++) b[i] = Math.floor(Math.random() * 256); })();
    return b;
  }
  function b64(buf) {
    var s = "", b = new Uint8Array(buf);
    for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
    return window.btoa(s);
  }
  function unb64(str) {
    var bin = window.atob(str), b = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
    return b;
  }
  function derive(secret, saltB64, iter) {
    if (!hasSubtle()) return Promise.resolve(hash(saltB64 + "|" + secret));
    var enc = new TextEncoder();
    return window.crypto.subtle.importKey("raw", enc.encode(secret), "PBKDF2", false, ["deriveBits"])
      .then(function (k) {
        return window.crypto.subtle.deriveBits(
          { name: "PBKDF2", salt: unb64(saltB64), iterations: iter || ITER, hash: "SHA-256" }, k, 256);
      })
      .then(function (bits) { return "pbkdf2$" + (iter || ITER) + "$" + b64(bits); });
  }
  function newSalt() { return b64(randBytes(16)); }

  /* A recovery code is the only way to reset a password without a server to
     send an email from. Shown once, stored only as a derived key. */
  function makeCode() {
    var A2 = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", out = "";
    var b = randBytes(10);
    for (var i = 0; i < 10; i++) out += A2.charAt(b[i] % A2.length);
    return out.slice(0, 5) + "-" + out.slice(5);
  }
  function normCode(c) { return String(c || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); }

  /* ---------------------------------------------------------------- local */
  function localUsers() { return get("users", []); }
  function localSaveUsers(u) { return set("users", u); }

  var api = {
    demo: false,
    ready: false,

    /* ---------------- init ---------------- */
    init: function () {
      if (mode !== "firebase") { api.ready = true; return Promise.resolve(); }
      return import("https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js")
        .then(function (appMod) {
          return Promise.all([
            appMod.initializeApp(CFG.firebase),
            import("https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js"),
            import("https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js")
          ]);
        })
        .then(function (mods) {
          var authMod = mods[1], dbMod = mods[2];
          fb = {
            auth: authMod.getAuth(),
            db: dbMod.getFirestore(),
            authMod: authMod,
            dbMod: dbMod
          };
          return new Promise(function (resolve) {
            fb.authMod.onAuthStateChanged(fb.auth, function (u) {
              if (u) {
                api.getProfile(u.uid).then(function (p) {
                  user = { id: u.uid, name: (p && p.name) || u.displayName || (u.email || "").split("@")[0], login: u.email || "" };
                  api.ready = true; resolve();
                  try { if (window.Sync && Sync.onSignIn) Sync.onSignIn(); } catch (e) {}
            try { if (window.Shared && Shared.onLoad) Shared.onLoad(); } catch (e) {}
                  try { if (window.Shared && Shared.onLoad) Shared.onLoad(); } catch (e) {}
                }).catch(function () {
                  user = { id: u.uid, name: u.displayName || (u.email || "").split("@")[0], login: u.email || "" };
                  api.ready = true; resolve();
                });
              } else { user = null; api.ready = true; resolve(); }
            });
          });
        })
        .catch(function (e) {
          console.error("Firebase failed to load", e);
          api.ready = true;
          api.loadError = true;
        });
    },

    mode: function () { return mode; },

    /* Tests only: stand in for a signed-in session and a Firestore so the real
       functions - uid(), saveResult, listResults, the data documents - can be
       exercised without a browser sign-in. Nothing in the app calls this. */
    _testSession: function (m, u, dbMod, db) {
      mode = m === "firebase" ? "firebase" : "local";
      user = u || null;
      if (dbMod) fb = { dbMod: dbMod, db: db || {}, authMod: null, auth: null };
      return { mode: mode, id: uid() };
    },
    setDemo: function (on) { demo = !!on; api.demo = demo; },
    isDemo: function () { return demo; },

    /* ---------------- session ---------------- */
    currentUser: function () {
      if (mode === "firebase") return user;
      var id = get("session", null);
      if (!id) return null;
      var u = localUsers().filter(function (x) { return x.id === id; })[0];
      return u ? { id: u.id, name: u.name, login: u.login } : null;
    },

    seatCount: function () {
      if (mode === "firebase") return -1; /* not counted client-side */
      return localUsers().length;
    },
    /* registration is open now: 0 means no cap */
    seatLimit: function () { return 0; },
    unlimited: true,

    listUsers: function () {
      if (mode === "firebase") return Promise.resolve([]);
      return Promise.resolve(localUsers().map(function (u) { return { id: u.id, name: u.name, login: u.login }; }));
    },

    signUp: function (name, login, secret) {
      if (mode === "firebase") {
        return fb.authMod.createUserWithEmailAndPassword(fb.auth, login, secret).then(function (cred) {
          var uid = cred.user.uid;
          return api.setProfile(uid, { name: name, email: login, createdAt: Date.now() })
            .then(function () { return fb.authMod.updateProfile(cred.user, { displayName: name }); })
            .then(function () { user = { id: uid, name: name, login: login }; return user; });
        }).catch(function (e) {
          throw new Error(fbMessage(e));
        });
      }
      if (localUsers().some(function (u) { return u.login.toLowerCase() === String(login).toLowerCase().trim(); })) {
        return Promise.reject(new Error(t("auth.errExists")));
      }
      var salt = newSalt(), code = makeCode(), codeSalt = newSalt();
      return Promise.all([derive(secret, salt), derive(normCode(code), codeSalt, 60000)]).then(function (keys) {
        var users = localUsers();
        if (users.some(function (u) { return u.login.toLowerCase() === String(login).toLowerCase().trim(); })) {
          throw new Error(t("auth.errExists"));
        }
        var u = {
          id: "u" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
          name: name, login: login, salt: salt, pass: keys[0],
          recSalt: codeSalt, rec: keys[1], createdAt: Date.now()
        };
        users.push(u); localSaveUsers(users); set("session", u.id);
        return { id: u.id, name: u.name, login: u.login, recovery: code };
      });
    },

    /* set a new password with the recovery code that was shown at sign-up */
    resetWithCode: function (login, code, secret) {
      if (mode === "firebase") {
        if (!fb || !fb.authMod || !fb.authMod.sendPasswordResetEmail) return Promise.reject(new Error("not available"));
        return fb.authMod.sendPasswordResetEmail(fb.auth, login).then(function () { return { emailSent: true }; });
      }
      var u0 = localUsers().filter(function (x) { return x.login.toLowerCase() === String(login).toLowerCase().trim(); })[0];
      if (!u0) return Promise.reject(new Error(t("auth.errBad")));
      if (!u0.rec || !u0.recSalt) return Promise.reject(new Error(t("auth.errNoRecovery")));
      return derive(normCode(code), u0.recSalt, 60000).then(function (got) {
        if (got !== u0.rec) throw new Error(t("auth.errCode"));
        var salt = newSalt(), fresh = makeCode(), codeSalt = newSalt();
        return Promise.all([derive(secret, salt), derive(normCode(fresh), codeSalt, 60000)]).then(function (keys) {
          var users = localUsers();
          var u = users.filter(function (x) { return x.id === u0.id; })[0];
          if (!u) throw new Error(t("auth.errBad"));
          u.salt = salt; u.pass = keys[0]; u.recSalt = codeSalt; u.rec = keys[1];
          localSaveUsers(users);
          return { recovery: fresh };
        });
      });
    },

    /* the last resort on a device with no server: throw the account away */
    deleteLocalAccount: function (login) {
      if (mode === "firebase") return Promise.reject(new Error("not available"));
      var users = localUsers();
      var u = users.filter(function (x) { return x.login.toLowerCase() === String(login).toLowerCase().trim(); })[0];
      if (!u) return Promise.reject(new Error(t("auth.errBad")));
      localSaveUsers(users.filter(function (x) { return x.id !== u.id; }));
      del("res." + u.id); del("notes." + u.id);
      if (get("session", null) === u.id) del("session");
      return Promise.resolve(true);
    },

    signIn: function (login, secret) {
      if (mode === "firebase") {
        return fb.authMod.signInWithEmailAndPassword(fb.auth, login, secret).then(function (cred) {
          var uid = cred.user.uid;
          return api.getProfile(uid).then(function (p) {
            user = { id: uid, name: (p && p.name) || cred.user.displayName || login.split("@")[0], login: login };
            try { if (window.Sync && Sync.onSignIn) Sync.onSignIn(); } catch (e) {}
            return user;
          });
        }).catch(function (e) { throw new Error(fbMessage(e)); });
      }
      var u = localUsers().filter(function (x) { return x.login.toLowerCase() === String(login).toLowerCase().trim(); })[0];
      if (!u) return Promise.reject(new Error(t("auth.errBad")));
      if (!u.pass) {
        /* an account from before the switch: accept it once, then upgrade it */
        if (u.hash !== hash(secret)) return Promise.reject(new Error(t("auth.errBad")));
        var salt0 = newSalt();
        return derive(secret, salt0).then(function (k) {
          u.salt = salt0; u.pass = k; delete u.hash;
          var all = localUsers(); all.forEach(function (x) { if (x.id === u.id) { x.salt = salt0; x.pass = k; delete x.hash; } });
          localSaveUsers(all); set("session", u.id);
          return { id: u.id, name: u.name, login: u.login };
        });
      }
      return derive(secret, u.salt).then(function (got) {
        if (got !== u.pass) throw new Error(t("auth.errBad"));
        set("session", u.id);
        return { id: u.id, name: u.name, login: u.login };
      });
    },

    signOut: function () {
      if (mode === "firebase") { user = null; return fb.authMod.signOut(fb.auth); }
      del("session");
      return Promise.resolve();
    },

    setDisplayName: function (name) {
      if (mode === "firebase") {
        return api.setProfile(uid(), { name: name }).then(function () { user.name = name; return true; });
      }
      var users = localUsers();
      users.forEach(function (u) { if (u.id === uid()) u.name = name; });
      localSaveUsers(users);
      return Promise.resolve(true);
    },

    changeSecret: function (oldSecret, newSecret) {
      if (mode === "firebase") {
        return Promise.reject(new Error("Change the password from the Firebase sign-in screen, or ask the admin to reset it."));
      }
      var users = localUsers();
      var u = users.filter(function (x) { return x.id === uid(); })[0];
      if (!u || u.hash !== hash(oldSecret)) throw new Error(t("auth.errBad"));
      u.hash = hash(newSecret); localSaveUsers(users);
      return Promise.resolve(true);
    },

    /* ---------------- results ----------------
       A result is kept on the device the moment it exists, then pushed to the
       account. The screen never waits on the network to show what he just
       earned, and a refused or not-yet-ready account write can no longer
       swallow it: every function here returns a promise and none of them can
       throw before one is attached. */
    saveResult: function (result) {
      if (!result || !result.id) return Promise.reject(new Error("A result needs an id."));
      putDeviceResults([result].concat(deviceResults().filter(function (x) { return x && x.id !== result.id; })));
      if (mode !== "firebase") return Promise.resolve(true);
      if (!accountReady()) return Promise.reject(new Error("notSignedIn"));
      return Promise.resolve()
        .then(function () { return fb.dbMod.setDoc(fb.dbMod.doc(fb.db, "users", uid(), "results", result.id), result); })
        .then(function () { return true; });
    },

    deleteResult: function (id) {
      putDeviceResults(deviceResults().filter(function (x) { return x && x.id !== id; }));
      if (mode !== "firebase" || !accountReady()) return Promise.resolve(true);
      return Promise.resolve()
        .then(function () { return fb.dbMod.deleteDoc(fb.dbMod.doc(fb.db, "users", uid(), "results", id)); })
        .catch(function () { return true; });
    },

    /* the account's list and the device's list, merged by id: whichever copy
       is newer to this person, nothing he earned disappears */
    listResults: function () {
      var local = deviceResults();
      if (mode !== "firebase" || !accountReady()) return Promise.resolve(local);
      return Promise.resolve()
        .then(function () { return fb.dbMod.getDocs(fb.dbMod.collection(fb.db, "users", uid(), "results")); })
        .then(function (snap) {
          var seen = {}, out = [];
          snap.forEach(function (d) {
            var v = d.data();
            if (v && v.id) { seen[v.id] = 1; out.push(v); }
          });
          local.forEach(function (x) { if (x && x.id && !seen[x.id]) out.push(x); });
          out.sort(function (a, b) { return (b.finishedAt || 0) - (a.finishedAt || 0); });
          putDeviceResults(out);
          return out;
        })
        .catch(function () { return local; });
    },

    clearResults: function () {
      putDeviceResults([]);
      if (mode !== "firebase" || !accountReady()) return Promise.resolve(true);
      return Promise.resolve()
        .then(function () { return fb.dbMod.getDocs(fb.dbMod.collection(fb.db, "users", uid(), "results")); })
        .then(function (snap) {
          var jobs = [];
          snap.forEach(function (d) { jobs.push(fb.dbMod.deleteDoc(d.ref)); });
          return Promise.all(jobs);
        })
        .then(function () { return true; })
        .catch(function () { return true; });
    },

    /* ---------------- his own data, per user ----------------
       The bank, the sources, his instructions and his settings live on the
       device as plain keys, and follow the account in firebase mode as one
       document each under users/<uid>/data/<name>. Results have their own
       collection above. Nothing here deletes a device copy. */
    saveUserData: function (name, payload) {
      if (mode === "firebase") {
        if (!user) return Promise.reject(new Error("not signed in"));
        var ref = fb.dbMod.doc(fb.db, "users", uid(), "data", String(name));
        return fb.dbMod.setDoc(ref, { name: String(name), payload: payload, updatedAt: Date.now() });
      }
      set("data." + name, { name: name, payload: payload, updatedAt: Date.now() });
      return Promise.resolve(true);
    },

    loadUserData: function (name) {
      if (mode === "firebase") {
        if (!user) return Promise.reject(new Error("not signed in"));
        var ref = fb.dbMod.doc(fb.db, "users", uid(), "data", String(name));
        return fb.dbMod.getDoc(ref).then(function (d) { return d && d.exists && d.exists() ? d.data() : null; });
      }
      return Promise.resolve(get("data." + name, null));
    },

    listUserData: function () {
      if (mode === "firebase") {
        if (!user) return Promise.reject(new Error("not signed in"));
        var col = fb.dbMod.collection(fb.db, "users", uid(), "data");
        return fb.dbMod.getDocs(col).then(function (snap) {
          var out = [];
          snap.forEach(function (d) { out.push(d.data()); });
          return out;
        });
      }
      var out = [];
      ["bank", "sources", "instr", "scope", "limit", "model", "time", "lang"].forEach(function (n) {
        var d = get("data." + n, null);
        if (d) out.push(d);
      });
      return Promise.resolve(out);
    },

    /* ---------------- disabled accounts ----------------
       The rules refuse a disabled account's writes; this makes the app say so
       instead of failing silently, and drops the session. Cached for a minute so
       a page of activity is one read. */
    _prof: null, _profAt: 0,
    assertActive: function () {
      if (mode !== "firebase" || !user) return Promise.resolve(true);
      var now = Date.now();
      if (api._prof && now - api._profAt < 60000) {
        if (api._prof.disabled === true) return Promise.reject(new Error("disabled"));
        return Promise.resolve(true);
      }
      return api.getProfile(user.id).then(function (p) {
        api._prof = p || null; api._profAt = Date.now();
        if (p && p.disabled === true) return Promise.reject(new Error("disabled"));
        return true;
      }).catch(function (e) {
        if (e && e.message === "disabled") throw e;
        return true;
      });
    },

    /* ---------------- the shared bank ----------------
       Every question any account generates lands here, one document per
       question, and everyone reads it. A member may create; only the owner may
       remove. The rules carry the same shape, so the client cannot widen it. */
    listSharedQuestions: function () {
      if (mode === "firebase") {
        if (!user) return Promise.reject(new Error("not signed in"));
        var col = fb.dbMod.collection(fb.db, "sharedBank");
        return fb.dbMod.getDocs(col).then(function (snap) {
          var out = [];
          snap.forEach(function (d) {
            var v = d.data() || {};
            out.push(v.item ? v.item : v);
          });
          return out;
        });
      }
      return Promise.resolve((get("sharedBank", []) || []).map(function (x) { return x && x.item ? x.item : x; }));
    },

    saveSharedQuestion: function (item) {
      if (!item || !item.id) return Promise.reject(new Error("a shared question needs an id"));
      if (mode === "firebase") {
        return api.assertActive().then(function () { return api._saveSharedQuestion(item); });
      }
      return api._saveSharedQuestion(item);
    },

    _saveSharedQuestion: function (item) {
      if (mode === "firebase") {
        if (!user) return Promise.reject(new Error("not signed in"));
        return fb.dbMod.setDoc(fb.dbMod.doc(fb.db, "sharedBank", String(item.id)),
                               { item: item, by: user.id, at: Date.now() });
      }
      var all = get("sharedBank", []) || [];
      if (!all.some(function (x) { return x && (x.id === item.id || (x.item && x.item.id === item.id)); })) {
        all.push({ id: item.id, item: item });
        set("sharedBank", all);
      }
      return Promise.resolve(true);
    },

    deleteSharedQuestion: function (id) {
      if (mode === "firebase") {
        if (!api.isAdmin()) return Promise.reject(new Error("only the owner can remove a shared question"));
        return fb.dbMod.deleteDoc(fb.dbMod.doc(fb.db, "sharedBank", String(id)));
      }
      if (!api.isAdmin()) return Promise.reject(new Error("only the owner can remove a shared question"));
      set("sharedBank", (get("sharedBank", []) || []).filter(function (x) { return x && (x.id !== id && (!x.item || x.item.id !== id)); }));
      return Promise.resolve(true);
    },

    /* removing a published source also removes the questions it put in the
       shared pool, so a later sync cannot bring them back */
    deleteSharedQuestionsForFile: function (file) {
      return api.listSharedQuestions().then(function (list) {
        var hit = (list || []).filter(function (q) { return q && q.file === file; });
        return Promise.all(hit.map(function (q) { return api.deleteSharedQuestion(q.id); })).then(function () {
          return hit.length;
        });
      });
    },

    /* the profile of whoever is signed in, for the role and the disabled check */
    myProfile: function () {
      if (mode === "firebase") {
        if (!user) return Promise.resolve(null);
        return api.getProfile(user.id).catch(function () { return null; });
      }
      var u = api.currentUser();
      if (!u) return Promise.resolve(null);
      return Promise.resolve({ name: u.name, email: u.login, role: api.isAdmin() ? "admin" : "member", disabled: false });
    },

    /* ---------------- the book, kept in the centre ----------------
       The whole curriculum's text, written once by the owner and read by every
       active account, so a colleague can generate from the book without ever
       uploading it. Split into chunks because Firestore caps one document at
       1 MiB; the text of a book is about 400 KB, so it is one or two. */
    saveBookText: function (text, name) {
      var t = String(text || "");
      if (!t.trim()) return Promise.reject(new Error("no text"));
      var label = String(name || "").slice(0, 160);
      if (mode === "firebase") {
        if (!user) return Promise.reject(new Error("not signed in"));
        if (!api.isAdmin()) return Promise.reject(new Error("only the owner can publish the book"));
        var size = 600000, parts = [], i;
        for (i = 0; i < t.length; i += size) parts.push(t.slice(i, i + size));
        var chain = Promise.resolve();
        parts.forEach(function (p, k) {
          chain = chain.then(function () {
            return fb.dbMod.setDoc(fb.dbMod.doc(fb.db, "book", String(k)),
              { i: k, total: parts.length, text: p, name: label, at: Date.now(), by: user.id });
          });
        });
        /* a shorter copy than last time leaves chunks behind: drop them */
        return chain.then(function () {
          return fb.dbMod.getDocs(fb.dbMod.collection(fb.db, "book"));
        }).then(function (snap) {
          var extra = [];
          snap.forEach(function (d) { if (Number(d.id) >= parts.length) extra.push(d.id); });
          return Promise.all(extra.map(function (id) { return fb.dbMod.deleteDoc(fb.dbMod.doc(fb.db, "book", id)); }));
        }).then(function () { return { chunks: parts.length, chars: t.length, name: label }; });
      }
      set("book", { text: t, name: label, at: Date.now() });
      return Promise.resolve({ chunks: 1, chars: t.length, name: label });
    },

    loadBookText: function () {
      if (mode === "firebase") {
        if (!user) return Promise.reject(new Error("not signed in"));
        return fb.dbMod.getDocs(fb.dbMod.collection(fb.db, "book")).then(function (snap) {
          var rows = [], name = "";
          snap.forEach(function (d) {
            var v = d.data() || {};
            rows.push({ i: Number(v.i || 0), text: String(v.text || "") });
            if (!name && v.name) name = String(v.name);
          });
          if (!rows.length) return null;
          rows.sort(function (a, b) { return a.i - b.i; });
          var text = rows.map(function (r) { return r.text; }).join("");
          if (!text.trim()) return null;
          return { text: text, chars: text.length, name: name };
        });
      }
      var b = get("book", null);
      if (!b || !b.text || !String(b.text).trim()) return Promise.resolve(null);
      return Promise.resolve({ text: b.text, chars: b.text.length, name: b.name || "" });
    },

    /* ---------------- the shared instructions ----------------
       One small document, written only by the owner when his "share my
       instructions" switch is on, read by every active account. */
    saveSharedInstr: function (text) {
      if (mode === "firebase") {
        if (!user) return Promise.reject(new Error("not signed in"));
        if (!api.isAdmin()) return Promise.reject(new Error("only the owner can share instructions"));
        return fb.dbMod.setDoc(fb.dbMod.doc(fb.db, "shared", "instructions"),
                               { text: String(text || ""), by: user.id, at: Date.now() });
      }
      set("sharedInstr", { text: String(text || ""), by: get("session", null) || "", at: Date.now() });
      return Promise.resolve(true);
    },

    clearSharedInstr: function () {
      if (mode === "firebase") {
        if (!user) return Promise.reject(new Error("not signed in"));
        if (!api.isAdmin()) return Promise.reject(new Error("only the owner can share instructions"));
        return fb.dbMod.deleteDoc(fb.dbMod.doc(fb.db, "shared", "instructions"));
      }
      del("sharedInstr");
      return Promise.resolve(true);
    },

    loadSharedInstr: function () {
      if (mode === "firebase") {
        if (!user) return Promise.reject(new Error("not signed in"));
        return fb.dbMod.getDoc(fb.dbMod.doc(fb.db, "shared", "instructions"))
          .then(function (d) { return d && d.exists && d.exists() ? d.data() : null; });
      }
      return Promise.resolve(get("sharedInstr", null));
    },

    /* ---------------- the coach's published setup ----------------
       One document, shared/setup: the bank and its sources, the instructions,
       the assigned-parts scope and the default settings. Readable by any active
       signed-in account, written only by the owner. No key, no results. */
    loadShared: function () {
      if (mode === "firebase") {
        if (!user) return Promise.reject(new Error("not signed in"));
        var ref = fb.dbMod.doc(fb.db, "shared", "setup");
        return fb.dbMod.getDoc(ref).then(function (d) { return d && d.exists && d.exists() ? d.data() : null; });
      }
      return Promise.resolve(get("shared", null));
    },

    publishShared: function (payload) {
      var doc = JSON.parse(JSON.stringify(payload || {}));
      doc.publishedAt = Date.now();
      doc.publishedBy = (user && user.id) || get("session", null) || "";
      doc.publishedName = (user && (user.name || user.login)) || "";
      if (mode === "firebase") {
        if (!user) return Promise.reject(new Error("not signed in"));
        if (!api.isAdmin()) return Promise.reject(new Error("only the owner can publish the setup"));
        return fb.dbMod.setDoc(fb.dbMod.doc(fb.db, "shared", "setup"), doc).then(function () { return doc; });
      }
      set("shared", doc);
      return Promise.resolve(doc);
    },

    /* ---------------- in-progress exam ---------------- */
    saveExamState: function (state) {
      if (mode === "firebase") return Promise.resolve(true); /* kept in memory only */
      set("exam." + uid(), state);
      return Promise.resolve(true);
    },
    loadExamState: function () {
      if (mode === "firebase") return Promise.resolve(null);
      return Promise.resolve(get("exam." + uid(), null));
    },
    clearExamState: function () {
      if (mode === "firebase") return Promise.resolve(true);
      del("exam." + uid());
      return Promise.resolve(true);
    },

    /* ---------------- question bank ---------------- */
    getBank: function () {
      var builtin = (window.SAMPLE_BANK || []).map(function (q) { q.src = "sample"; return q; });
      if (mode === "firebase") {
        var col = fb.dbMod.collection(fb.db, "bank");
        return fb.dbMod.getDocs(col).then(function (snap) {
          var extra = [];
          snap.forEach(function (d) { var q = d.data(); q.src = q.src || "imported"; extra.push(q); });
          return builtin.concat(extra);
        }).catch(function () { return builtin; });
      }
      return Promise.resolve(builtin.concat(get("bank", [])));
    },

    importBank: function (questions) {
      if (mode === "firebase") {
        var jobs = questions.map(function (q) {
          var id = q.id || ("q" + Math.random().toString(36).slice(2, 10));
          return fb.dbMod.setDoc(fb.dbMod.doc(fb.db, "bank", id), q);
        });
        return Promise.all(jobs);
      }
      var cur = get("bank", []);
      var byId = {};
      cur.forEach(function (q) { byId[q.id] = q; });
      questions.forEach(function (q) {
        if (!q.id) q.id = "q" + Math.random().toString(36).slice(2, 10);
        q.src = "imported";
        byId[q.id] = q;
      });
      set("bank", Object.keys(byId).map(function (k) { return byId[k]; }));
      return Promise.resolve(true);
    },

    clearImported: function () {
      if (mode === "firebase") {
        var col = fb.dbMod.collection(fb.db, "bank");
        return fb.dbMod.getDocs(col).then(function (snap) {
          var jobs = [];
          snap.forEach(function (d) { jobs.push(fb.dbMod.deleteDoc(d.ref)); });
          return Promise.all(jobs);
        });
      }
      del("bank");
      return Promise.resolve(true);
    },

    importedCount: function () {
      if (mode === "firebase") return -1;
      return get("bank", []).length;
    },

    /* ---------------- firebase profile helpers ---------------- */
    /* ------------------------------------------------------------ the line
       Is the Firebase backend reachable from this network at all? A request
       that comes back with any HTTP answer proves the path is open; a network
       error or a timeout proves it is blocked. The card needs this to tell
       "your account refused" from "this network cannot reach Firebase", which
       are two different problems with two different answers. */
    reach: function () {
      if (mode !== "firebase") return Promise.resolve(true);
      var id = (CFG && CFG.firebase && CFG.firebase.projectId) || "";
      var key = (CFG && CFG.firebase && CFG.firebase.apiKey) || "";
      if (!id || !key) return Promise.resolve(true);
      var url = "https://firestore.googleapis.com/v1/projects/" + id +
        "/databases/(default)/documents?key=" + encodeURIComponent(key) + "&pageSize=1";
      var ctrl = null, stop = null;
      try { ctrl = new AbortController(); } catch (e) { ctrl = null; }
      var opts = { method: "GET", cache: "no-store" };
      if (ctrl) { opts.signal = ctrl.signal; stop = setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, 4000); }
      var p = fetch(url, opts).then(function () { return true; }).catch(function () { return false; });
      var guard = new Promise(function (res) { setTimeout(function () { res(false); }, 4500); });
      return Promise.race([p, guard]).then(function (ok) {
        if (stop) clearTimeout(stop);
        return !!ok;
      });
    },
    /* the SDK can be told to try the network again instead of waiting for its
       own retry clock, which is what a button press should do */
    reconnect: function () {
      if (mode !== "firebase" || !fb || !fb.dbMod || !fb.dbMod.enableNetwork) return false;
      try { fb.dbMod.enableNetwork(fb.db).catch(function () {}); return true; } catch (e) { return false; }
    },

    /* ---------------------------------------------------------- questions
       One document per question, keyed by the id derived from the question's
       own text, plus a small index. A bank of a few hundred questions is far
       past what one document can hold, and a single write that size fails on a
       phone; a per-question write is small, independent and repeatable. */
    saveQuestion: function (uid, id, q) {
      if (mode !== "firebase" || !fb) return Promise.resolve(false);
      return fb.dbMod.setDoc(fb.dbMod.doc(fb.db, "users", uid, "questions", id), q);
    },
    loadQuestions: function (uid) {
      if (mode !== "firebase" || !fb) return Promise.resolve([]);
      var col = fb.dbMod.collection(fb.db, "users", uid, "questions");
      return fb.dbMod.getDocs(col).then(function (snap) {
        var out = [];
        snap.forEach(function (d) { var q = d.data(); if (q && q.stem) out.push(q); });
        return out;
      }).catch(function () { return []; });
    },
    saveBankIndex: function (uid, index) {
      if (mode !== "firebase" || !fb) return Promise.resolve(false);
      return fb.dbMod.setDoc(fb.dbMod.doc(fb.db, "users", uid, "data", "bankIndex"), index);
    },
    loadBankIndex: function (uid) {
      if (mode !== "firebase" || !fb) return Promise.resolve(null);
      return fb.dbMod.getDoc(fb.dbMod.doc(fb.db, "users", uid, "data", "bankIndex")).then(function (s) {
        return s.exists() ? s.data() : null;
      }).catch(function () { return null; });
    },

    /* ---------------------------------------------------------- اشرحلي
       One explanation per outline item, kept on the account: it follows him to
       any device and opening it again reads it back instead of asking the model
       again. One document per item under the same data collection the bank
       index uses, plus a small index of which items already have one, so the
       list can say so without reading every explanation. */
    explainId: function (code) { return "ex_" + String(code || "").replace(/[^0-9A-Za-z]/g, "_"); },
    explainGet: function (code) {
      var u = uid();
      if (mode === "firebase") {
        if (!fb || !u) return Promise.resolve(null);
        return fb.dbMod.getDoc(fb.dbMod.doc(fb.db, "users", u, "data", api.explainId(code)))
          .then(function (s) { return s.exists() ? (s.data() || null) : null; })
          .catch(function () { return null; });
      }
      var all = get("explain." + (u || "device"), {});
      return Promise.resolve(all[code] || null);
    },
    explainSave: function (code, rec) {
      var u = uid();
      if (mode === "firebase") {
        if (!fb || !u) return Promise.resolve(false);
        return fb.dbMod.setDoc(fb.dbMod.doc(fb.db, "users", u, "data", api.explainId(code)), rec)
          .then(function () { return true; })
          .catch(function () { return false; });
      }
      var key = "explain." + (u || "device");
      var all = get(key, {});
      all[code] = rec;
      return Promise.resolve(set(key, all));
    },
    explainIndex: function () {
      var u = uid();
      if (mode === "firebase") {
        if (!fb || !u) return Promise.resolve({});
        return fb.dbMod.getDoc(fb.dbMod.doc(fb.db, "users", u, "data", "exIndex"))
          .then(function (s) { return (s.exists() && (s.data() || {}).saved) || {}; })
          .catch(function () { return {}; });
      }
      return Promise.resolve(get("exIndex." + (u || "device"), {}));
    },
    explainIndexSet: function (map) {
      var u = uid();
      if (mode === "firebase") {
        if (!fb || !u) return Promise.resolve(false);
        return fb.dbMod.setDoc(fb.dbMod.doc(fb.db, "users", u, "data", "exIndex"), { saved: map || {} })
          .then(function () { return true; })
          .catch(function () { return false; });
      }
      return Promise.resolve(set("exIndex." + (u || "device"), map || {}));
    },

    getProfile: function (uid) {
      if (!fb) return Promise.resolve(null);
      return fb.dbMod.getDoc(fb.dbMod.doc(fb.db, "users", uid)).then(function (s) {
        return s.exists() ? s.data() : null;
      });
    },
    setProfile: function (uid, patch) {
      if (!fb) return Promise.resolve(true);
      return fb.dbMod.setDoc(fb.dbMod.doc(fb.db, "users", uid), patch, { merge: true });
    }
  };

  /* ============================ source files ============================
     The book arrives in parts. Files are stored in IndexedDB (not
     localStorage, which caps out around 5 MB) and are never overwritten:
     every upload is a new record with its own id. */
  var idbPromise = null;
  function idb() {
    if (idbPromise) return idbPromise;
    idbPromise = new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error("IndexedDB is not available in this browser")); return; }
      var req = indexedDB.open("aptd-files", 1);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains("files")) db.createObjectStore("files", { keyPath: "id", autoIncrement: true });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
    return idbPromise;
  }
  function tx(mode, fn) {
    return idb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var t = db.transaction("files", mode);
        var store = t.objectStore("files");
        var out = fn(store);
        t.oncomplete = function () { resolve(out && out.result !== undefined ? out.result : out); };
        t.onerror = function () { reject(t.error); };
      });
    });
  }

  api.fileAdd = function (rec) {
    rec.scope = demo ? "demo" : "real";
    rec.addedAt = Date.now();
    return tx("readwrite", function (store) {
      var r = store.add(rec);
      var box = {};
      r.onsuccess = function () { box.result = r.result; };
      return box;
    });
  };
  api.fileList = function () {
    var scope = demo ? "demo" : "real";
    return tx("readonly", function (store) {
      var box = { result: [] };
      store.openCursor().onsuccess = function (ev) {
        var cur = ev.target.result;
        if (cur) { if (cur.value.scope === scope) box.result.push(cur.value); cur.continue(); }
      };
      return box;
    }).then(function (list) {
      return (list || []).sort(function (a, b) { return a.addedAt - b.addedAt; });
    });
  };
  api.fileUpdate = function (id, patch) {
    return tx("readwrite", function (store) {
      var box = {};
      var g = store.get(id);
      g.onsuccess = function () {
        var rec = g.result;
        if (!rec) { box.result = false; return; }
        Object.keys(patch).forEach(function (k) { rec[k] = patch[k]; });
        store.put(rec);
        box.result = true;
      };
      return box;
    });
  };

  /* Coverage a person marks by hand, on top of what the uploaded files claim. */
  api.getManualCovers = function () { return Promise.resolve(get("covers." + uid(), {})); };
  api.setManualCovers = function (m) { set("covers." + uid(), m); return Promise.resolve(true); };

  api.fileDelete = function (id) {
    return tx("readwrite", function (store) {
      var r = store.delete(id); var box = {};
      r.onsuccess = function () { box.result = true; };
      return box;
    });
  };

  /* ================================ notes ================================ */
  api.listNotes = function () {
    if (mode === "firebase") {
      var col = fb.dbMod.collection(fb.db, "users", uid(), "notes");
      return fb.dbMod.getDocs(col).then(function (snap) {
        var out = []; snap.forEach(function (d) { out.push(d.data()); });
        return out.sort(function (a, b) { return b.updatedAt - a.updatedAt; });
      }).catch(function () { return []; });
    }
    return Promise.resolve(get("notes." + uid(), []));
  };
  api.saveNote = function (note) {
    note.updatedAt = Date.now();
    if (!note.id) note.id = "n" + note.updatedAt.toString(36) + Math.random().toString(36).slice(2, 5);
    if (mode === "firebase") {
      return fb.dbMod.setDoc(fb.dbMod.doc(fb.db, "users", uid(), "notes", note.id), note);
    }
    var all = get("notes." + uid(), []);
    var i = -1;
    all.forEach(function (n, k) { if (n.id === note.id) i = k; });
    if (i > -1) all[i] = note; else all.unshift(note);
    set("notes." + uid(), all);
    return Promise.resolve(note);
  };
  api.deleteNote = function (id) {
    if (mode === "firebase") return fb.dbMod.deleteDoc(fb.dbMod.doc(fb.db, "users", uid(), "notes", id));
    set("notes." + uid(), get("notes." + uid(), []).filter(function (n) { return n.id !== id; }));
    return Promise.resolve(true);
  };

  /* ------------------------------ profile ------------------------------ */
  api.getTarget = function () {
    if (mode === "firebase") return Promise.resolve(null);
    return Promise.resolve(get("target." + uid(), null));
  };
  api.setTarget = function (date) {
    if (mode === "firebase") return api.setProfile(uid(), { target: date });
    set("target." + uid(), date);
    return Promise.resolve(true);
  };

  function fbMessage(e) {
    var c = (e && e.code) || "";
    if (c.indexOf("email-already-in-use") > -1) return t("auth.errExists");
    if (c.indexOf("wrong-password") > -1 || c.indexOf("invalid-credential") > -1 || c.indexOf("user-not-found") > -1) return t("auth.errBad");
    if (c.indexOf("network") > -1) return t("auth.errNet");
    if (c.indexOf("weak-password") > -1) return t("auth.errPin");
    if (c.indexOf("invalid-email") > -1) return "Enter a valid email address.";
    return (e && e.message) || "Sign-in failed.";
  }

  /* ------------------------------------------------------------------
     Google sign-in (Firebase mode). One button, no passwords, and the
     admin is whoever's Google address is listed in config.adminEmails.
     ------------------------------------------------------------------ */
  function emailOf(u) { return ((u && (u.email || u.login)) || "").toLowerCase(); }

  api.signInGoogle = function () {
    if (mode !== "firebase") return Promise.reject(new Error("Google sign-in needs a Firebase project (see DEPLOY.md)."));
    var provider = new fb.authMod.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    return fb.authMod.signInWithPopup(fb.auth, provider).then(function (cred) {
      var u = cred.user;
      var email = emailOf(u);
      user = { id: u.uid, name: u.displayName || email.split("@")[0], login: email };
      /* first sign-in creates the profile; registration is open */
      return api.getProfile(u.uid).then(function (p) {
        if (p) return p;
        return api.setProfile(u.uid, {
          name: user.name, email: email, createdAt: Date.now(),
          approved: true, disabled: false,
          role: api.isAdminEmail(email) ? "admin" : "member"
        });
      }).then(function () {
        /* what is already on this device follows him up on the first sign-in */
        try { if (window.Sync && Sync.onSignIn) Sync.onSignIn(); } catch (e) {}
        return user;
      });
    }).catch(function (e) { throw new Error(fbMessage(e)); });
  };

  api.isAdminEmail = function (email) {
    var list = (CFG.adminEmails || []).map(function (x) { return String(x || "").toLowerCase().trim(); }).filter(Boolean);
    return list.indexOf(String(email || "").toLowerCase().trim()) > -1;
  };

  api.isAdmin = function () {
    var u = api.currentUser() || user;
    if (!u) return false;
    return api.isAdminEmail(u.login || u.email || "");
  };

  /* the admin dashboard reads every account; a normal account only sees itself */
  api.adminUsers = function () {
    if (mode !== "firebase") {
      var out = localUsers().map(function (u) {
        var res = get("res." + u.id, []);
        var bnk = get("data.bank", null);
        var qn = 0, ups = [];
        if (bnk && bnk.payload) {
          Object.keys(bnk.payload).forEach(function (f) {
            var items = (bnk.payload[f] || {}).items || [];
            qn += items.length;
            if (items.length) ups.push(f);
          });
        }
        return { id: u.id, name: u.name, email: u.login, createdAt: u.createdAt || 0,
                 disabled: !!u.disabled, exams: res.length, questions: qn, uploads: ups,
                 lastAt: res.length ? Math.max.apply(null, res.map(function (r) { return r.finishedAt || 0; })) : 0 };
      });
      return Promise.resolve(out.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); }));
    }
    if (!api.isAdmin()) return Promise.reject(new Error("not allowed"));
    var col = fb.dbMod.collection(fb.db, "users");
    return fb.dbMod.getDocs(col).then(function (snap) {
      var rows = [];
      snap.forEach(function (d) {
        var p = d.data() || {};
        rows.push({ id: d.id, name: p.name || "", email: p.email || p.login || "", createdAt: p.createdAt || 0,
                    disabled: !!p.disabled, role: p.role || "member", exams: -1, questions: null,
                    uploads: [], lastAt: 0 });
      });
      return Promise.all(rows.map(function (r) {
        var bc = fb.dbMod.doc(fb.db, "users", r.id, "data", "bank");
        fb.dbMod.getDoc(bc).then(function (d) {
          var p = d && d.exists && d.exists() ? (d.data() || {}) : {};
          var bank = p.payload || {};
          var qn = 0, ups = [];
          Object.keys(bank).forEach(function (f) {
            var items = (bank[f] || {}).items || [];
            qn += items.length;
            if (items.length) ups.push(f);
          });
          r.questions = qn; r.uploads = ups;
        }).catch(function () {});
        var rc = fb.dbMod.collection(fb.db, "users", r.id, "results");
        return fb.dbMod.getDocs(rc).then(function (rs) {
          var n = 0, last = 0;
          rs.forEach(function (x) { n++; last = Math.max(last, (x.data() || {}).finishedAt || 0); });
          r.exams = n; r.lastAt = last;
          return r;
        }).catch(function () { r.exams = 0; return r; });
      }));
    });
  };

  api.setUserDisabled = function (id, off) {
    if (mode !== "firebase") {
      var users = localUsers();
      users.forEach(function (u) { if (u.id === id) u.disabled = !!off; });
      localSaveUsers(users);
      return Promise.resolve(true);
    }
    if (!api.isAdmin()) return Promise.reject(new Error("not allowed"));
    return fb.dbMod.updateDoc(fb.dbMod.doc(fb.db, "users", id), { disabled: !!off });
  };

  api.resetUser = function (id) {
    if (mode !== "firebase") {
      set("res." + id, []);
      return Promise.resolve(true);
    }
    if (!api.isAdmin()) return Promise.reject(new Error("not allowed"));
    var col = fb.dbMod.collection(fb.db, "users", id, "results");
    return fb.dbMod.getDocs(col).then(function (snap) {
      return Promise.all(snap.docs.map(function (d) {
        return fb.dbMod.deleteDoc(fb.dbMod.doc(fb.db, "users", id, "results", d.id));
      }));
    });
  };

  return api;
})();
