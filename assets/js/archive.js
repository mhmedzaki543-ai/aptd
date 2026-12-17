/* ==========================================================================
   APTD Prep — the archive of uploaded files.
   Making questions from a file needs its text. Keeping that text on the device
   is what lets a person generate again from a file they uploaded days ago
   without finding it on disk. One record per file name, replaced when the same
   file is uploaded again. IndexedDB, because book text is far too big for the
   small localStorage budget the question bank uses.
   ========================================================================== */
window.Archive = (function () {
  var DB = "aptd-archive-v1", STORE = "src", dbp = null;

  function open() {
    if (dbp) return dbp;
    dbp = new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error("no indexedDB")); return; }
      var r = indexedDB.open(DB, 1);
      r.onupgradeneeded = function () {
        var db = r.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "name" });
      };
      r.onsuccess = function () { resolve(r.result); };
      r.onerror = function () { reject(r.error || new Error("indexedDB failed")); };
    }).catch(function () { return null; });
    return dbp;
  }

  function tx(mode, fn) {
    return open().then(function (db) {
      if (!db) return null;
      return new Promise(function (resolve) {
        var t, out = null;
        try { t = db.transaction(STORE, mode); } catch (e) { resolve(null); return; }
        try { out = fn(t.objectStore(STORE)); } catch (e) { out = null; }
        t.oncomplete = function () { resolve(out && out.result !== undefined ? out.result : out); };
        t.onerror = function () { resolve(null); };
        t.onabort = function () { resolve(null); };
      });
    }).catch(function () { return null; });
  }

  function put(rec) {
    if (!rec || !rec.name || typeof rec.text !== "string") return Promise.resolve(false);
    var row = {
      name: String(rec.name).slice(0, 160), text: rec.text, label: String(rec.label || "").slice(0, 160),
      size: rec.size || 0, pages: rec.pages || null, addedAt: rec.addedAt || Date.now()
    };
    return tx("readwrite", function (store) {
      var box = {};
      var r = store.put(row);
      r.onsuccess = function () { box.result = true; };
      return box;
    });
  }

  function get(name) {
    return tx("readonly", function (store) {
      var box = {};
      var r = store.get(String(name));
      r.onsuccess = function () { box.result = r.result || null; };
      return box;
    });
  }

  function list() {
    return tx("readonly", function (store) {
      var box = { result: [] };
      store.openCursor().onsuccess = function (ev) {
        var cur = ev.target.result;
        if (!cur) return;
        var v = cur.value;
        /* records starting with __ are kept for the app itself, not shown as
           files the person uploaded */
        if (String(v.name || "").indexOf("__") !== 0) {
          box.result.push({ name: v.name, size: v.size || 0, addedAt: v.addedAt || 0, chars: (v.text || "").length });
        }
        cur.continue();
      };
      return box;
    }).then(function (l) {
      return (l || []).sort(function (a, b) { return (a.addedAt || 0) - (b.addedAt || 0); });
    });
  }

  function del(name) {
    return tx("readwrite", function (store) {
      var box = {};
      var r = store.delete(String(name));
      r.onsuccess = function () { box.result = true; };
      return box;
    });
  }

  function clearAll() {
    return tx("readwrite", function (store) { store.clear(); return true; });
  }

  return { put: put, get: get, list: list, del: del, clear: clearAll };
})();
