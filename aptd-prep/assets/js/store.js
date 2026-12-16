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

  /* The signed-in user id, in whichever mode we are in. */
  function uid() { return mode === "firebase" ? (user && uid()) : get("session", null); }

  /* Not encryption. It only stops a password being readable at a glance in
     devtools on a shared laptop. Real accounts use Firebase Auth. */
  function hash(s) {
    var h = 5381, i;
    for (i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
    return "h" + h.toString(36) + "_" + s.length;
  }

  /* ---------------------------------------------------------------- local */
  function localUsers() { return get("users", []); }
  function localSaveUsers(u) { return set("users", u); }

  var api = {
    mode: mode,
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
    seatLimit: function () { return CFG.seats || 7; },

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
      var users = localUsers();
      if (users.length >= api.seatLimit()) throw new Error(t("auth.errFull"));
      var exists = users.some(function (u) { return u.login.toLowerCase() === login.toLowerCase(); });
      if (exists) throw new Error(t("auth.errExists"));
      var u = { id: "u" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: name, login: login, hash: hash(secret), createdAt: Date.now() };
      users.push(u); localSaveUsers(users); set("session", u.id);
      return Promise.resolve({ id: u.id, name: u.name, login: u.login });
    },

    signIn: function (login, secret) {
      if (mode === "firebase") {
        return fb.authMod.signInWithEmailAndPassword(fb.auth, login, secret).then(function (cred) {
          var uid = cred.user.uid;
          return api.getProfile(uid).then(function (p) {
            user = { id: uid, name: (p && p.name) || cred.user.displayName || login.split("@")[0], login: login };
            return user;
          });
        }).catch(function (e) { throw new Error(fbMessage(e)); });
      }
      var u = localUsers().filter(function (x) { return x.login.toLowerCase() === login.toLowerCase(); })[0];
      if (!u || u.hash !== hash(secret)) throw new Error(t("auth.errBad"));
      set("session", u.id);
      return Promise.resolve({ id: u.id, name: u.name, login: u.login });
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

    /* ---------------- results ---------------- */
    saveResult: function (result) {
      if (mode === "firebase") {
        var ref = fb.dbMod.doc(fb.db, "users", uid(), "results", result.id);
        return fb.dbMod.setDoc(ref, result);
      }
      var all = get("res." + uid(), []);
      all.unshift(result);
      set("res." + uid(), all.slice(0, 200));
      return Promise.resolve(true);
    },

    listResults: function () {
      if (mode === "firebase") {
        var col = fb.dbMod.collection(fb.db, "users", uid(), "results");
        return fb.dbMod.getDocs(col).then(function (snap) {
          var out = [];
          snap.forEach(function (d) { out.push(d.data()); });
          return out.sort(function (a, b) { return (b.finishedAt || 0) - (a.finishedAt || 0); });
        });
      }
      return Promise.resolve(get("res." + uid(), []));
    },

    clearResults: function () {
      if (mode === "firebase") {
        var col = fb.dbMod.collection(fb.db, "users", uid(), "results");
        return fb.dbMod.getDocs(col).then(function (snap) {
          var jobs = [];
          snap.forEach(function (d) { jobs.push(fb.dbMod.deleteDoc(d.ref)); });
          return Promise.all(jobs);
        });
      }
      del("res." + uid());
      return Promise.resolve(true);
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

  return api;
})();
