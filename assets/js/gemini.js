/* ==========================================================================
   APTD Prep — question generation with Gemini
   The key is typed by the user in Settings and kept in this browser only.
   It is never written to a file, never logged, never committed.
   Endpoint and models verified against the live API on 2026-12-16:
     POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent
     header x-goog-api-key, generationConfig.responseMimeType application/json
     with a responseSchema. Default model gemini-3.5-flash-lite, with the
     ordered fallbacks listed in MODELS below.
   ========================================================================== */
window.Gemini = (function () {
  var LS_KEY = "aptd.gemini.key";
  var LS_MODEL = "aptd.gemini.model";
  var BASE = "https://generativelanguage.googleapis.com/v1beta/models/";
  /* Verified against the live API with his key on 2026-12-16: a 6,000-character
     chunk returned 4 valid items. Order matters and is deliberate:
       gemini-3.5-flash-lite answered but also returned 503 UNAVAILABLE twice in
       a row, so gemini-3.1-flash-lite (4.4s, valid JSON) sits immediately
       after it. gemini-2.5-* is retired (404) and is not in this list. */
  var MODELS = [
    { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash Lite — default" },
    { id: "gemini-3.1-flash-lite", label: "Gemini 3.1 Flash Lite — fallback" },
    { id: "gemini-flash-lite-latest", label: "Gemini Flash Lite Latest — fallback" },
    { id: "gemini-3.5-flash", label: "Gemini 3.5 Flash — fallback" },
    { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash — fallback" }
  ];

  function key() { try { return localStorage.getItem(LS_KEY) || ""; } catch (e) { return ""; } }
  function setKey(k) { try { localStorage.setItem(LS_KEY, String(k || "").trim()); } catch (e) {} }
  function hasKey() { return !!key(); }
  function model() { try { return localStorage.getItem(LS_MODEL) || MODELS[0].id; } catch (e) { return MODELS[0].id; } }
  function modelOrder() {
    var first = model();
    return [first].concat(MODELS.map(function (m) { return m.id; }).filter(function (id) { return id !== first; }));
  }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function setModel(m) { try { localStorage.setItem(LS_MODEL, m); } catch (e) {} }

  /* one request to generateContent, against a named model */
  function callModel(body, modelId) {
    var k = key();
    if (!k) return Promise.reject(new Error("no-key"));
    return fetch(BASE + modelId + ":generateContent", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": k },
      body: JSON.stringify(body)
    }).then(function (r) {
      return r.text().then(function (t) {
        if (!r.ok) {
          var msg = "HTTP " + r.status;
          try { msg = (JSON.parse(t).error || {}).message || msg; } catch (e) {}
          var err = new Error(msg);
          err.status = r.status;
          throw err;
        }
        return JSON.parse(t);
      });
    });
  }

  /* Try each model in order. On 429/503 wait and try the same model again
     (free-tier quotas and demand spikes are transient), then fall through.
     The last real error is surfaced, never swallowed. */
  function call(body) {
    var order = modelOrder();
    var lastErr = null;
    function attempt(mi, tries) {
      if (mi >= order.length) return Promise.reject(lastErr || new Error("no model answered"));
      var id = order[mi];
      return callModel(body, id).then(function (res) {
        res.__model = id;
        return res;
      }).catch(function (err) {
        lastErr = err;
        var transient = err.status === 429 || err.status === 503 || err.status === 500;
        if (!transient) return Promise.reject(err);
        if (tries < 2) return wait(tries === 0 ? 1500 : 5000).then(function () { return attempt(mi, tries + 1); });
        return attempt(mi + 1, 0);
      });
    }
    return attempt(0, 0);
  }

  function textOf(res) {
    var c = (res && res.candidates && res.candidates[0]) || {};
    var parts = (c.content && c.content.parts) || [];
    return parts.map(function (p) { return p.text || ""; }).join("");
  }

  function test() {
    return call({ contents: [{ role: "user", parts: [{ text: "Reply with the single word: ready" }] }] })
      .then(function (r) { return { ok: true, text: textOf(r).trim().slice(0, 40) }; });
  }

  /* ---------------------------------------------------------------- files */
  function loadScript(src, globalName) {
    return new Promise(function (resolve, reject) {
      if (window[globalName]) return resolve(window[globalName]);
      var s = document.createElement("script");
      s.src = src;
      s.onload = function () { window[globalName] ? resolve(window[globalName]) : reject(new Error("load " + globalName)); };
      s.onerror = function () { reject(new Error("could not load " + src)); };
      document.head.appendChild(s);
    });
  }

  function pdfText(file) {
    return loadScript("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js", "pdfjsLib").then(function (lib) {
      lib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
      return file.arrayBuffer();
    }).then(function (buf) {
      return window.pdfjsLib.getDocument({ data: buf }).promise;
    }).then(function (doc) {
      var pages = [];
      var chain = Promise.resolve();
      for (var i = 1; i <= doc.numPages; i++) {
        (function (n) {
          chain = chain.then(function () { return doc.getPage(n); }).then(function (page) {
            return page.getTextContent().then(function (tc) {
              pages.push(tc.items.map(function (it) { return it.str; }).join(" "));
            });
          });
        })(i);
      }
      return chain.then(function () { return { text: pages.join("\n\n"), pages: doc.numPages }; });
    });
  }

  function docxText(file) {
    return loadScript("https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js", "mammoth").then(function (m) {
      return file.arrayBuffer().then(function (buf) { return m.extractRawText({ arrayBuffer: buf }); });
    }).then(function (r) { return { text: r.value || "", pages: null }; });
  }

  function extract(file) {
    var name = (file.name || "").toLowerCase();
    if (/\.pdf$/.test(name)) return pdfText(file);
    if (/\.docx$/.test(name)) return docxText(file);
    return file.text().then(function (t) { return { text: t, pages: null }; });
  }

  /* ---------------------------------------------------------------- chunks */
  function chunks(text, size) {
    size = size || 6000;
    var clean = String(text || "").replace(/\r/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
    var out = [], i = 0;
    while (i < clean.length) {
      var end = Math.min(clean.length, i + size);
      if (end < clean.length) {
        var cut = clean.lastIndexOf("\n", end);
        if (cut > i + size * 0.5) end = cut;
      }
      out.push(clean.slice(i, end));
      i = end;
    }
    return out;
  }

  /* ---------------------------------------------------------------- schema */
  var SCHEMA = {
    type: "OBJECT",
    properties: {
      items: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            stem: { type: "STRING" },
            options: { type: "ARRAY", items: { type: "STRING" } },
            answer: { type: "INTEGER" },
            why: { type: "ARRAY", items: { type: "STRING" } },
            concept: { type: "STRING" },
            keys: { type: "ARRAY", items: { type: "STRING" } },
            domain: { type: "STRING" },
            stmt: { type: "STRING" }
          },
          required: ["stem", "options", "answer", "why", "concept", "keys", "domain", "stmt"]
        }
      }
    },
    required: ["items"]
  };

  /* the style rules measured from the handbook, never its question text */
  function styleGuide() {
    var T = window.TAXONOMY || { statements: [] };
    var stmts = (T.statements || []).map(function (s) { return s.code + " = " + (s.en || ""); }).join("\n");
    return [
      "You write multiple-choice items for an APTD exam practice app.",
      "STYLE RULES (measured from the official exam's own items; follow them closely):",
      "- Stems are one or two sentences, 12 to 45 words, most often 18 to 25.",
      "- About 40% of stems open with a workplace situation, then ask which action is best.",
      "- Options are 1 to 16 words, usually 3 to 7, and grammatically parallel.",
      "- Exactly one option is defensible; the other three are plausible but clearly weaker.",
      "- Never use 'all of the above' or 'none of the above'.",
      "- Vary the position of the correct option; do not always put it first.",
      "- Use plain professional English. If the material is Arabic, write the item in plain Modern Standard Arabic instead.",
      "",
      "EVERY ITEM MUST HAVE: stem, exactly 4 options, answer (0-3 index of the correct option),",
      "why (4 short strings, one per option: why it is right or wrong), concept (one or two sentences naming the principle),",
      "keys (3 to 5 short key words), domain (one of: personal, professional, organizational),",
      "stmt (the statement code the item tests, from the list below).",
      "",
      "STATEMENT CODES (choose the one the item actually tests):",
      stmts
    ].join("\n");
  }

  function norm(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9\u0600-\u06FF ]/g, "").replace(/\s+/g, " ").trim(); }

  function valid(q) {
    if (!q || typeof q.stem !== "string" || q.stem.trim().length < 15) return false;
    if (!Array.isArray(q.options) || q.options.length !== 4) return false;
    if (q.options.some(function (o) { return typeof o !== "string" || !o.trim(); })) return false;
    if (typeof q.answer !== "number" || q.answer < 0 || q.answer > 3) return false;
    if (!Array.isArray(q.why) || q.why.length !== 4) return false;
    if (!q.concept || String(q.concept).trim().length < 20) return false;
    if (!Array.isArray(q.keys) || !q.keys.length) return false;
    if (["personal", "professional", "organizational"].indexOf(q.domain) < 0) return false;
    if (!/^\d\.\d\.\d+$/.test(String(q.stmt || ""))) return false;
    return true;
  }

  /* ---------------------------------------------------------------- run
     Sequential batches, one request at a time, so a free-tier quota hit
     loses at most the batch in flight. Everything generated so far is kept. */
  function run(job, onEvent) {
    var seen = job.seen || {};
    var items = job.items || [];
    var i = job.index || 0;
    var total = job.chunks.length;

    function emit(extra) {
      var e = { index: i, total: total, items: items.length, failed: (job.failed || []).length };
      for (var k in extra) e[k] = extra[k];
      onEvent(e);
    }

    if (i >= total) return Promise.resolve({ items: items, failed: job.failed || [], seen: seen });
    emit({ phase: "working" });

    var prompt = styleGuide() +
      "\n\nMATERIAL (excerpt " + (i + 1) + " of " + total + "):\n\"\"\"\n" + job.chunks[i] + "\n\"\"\"\n\n" +
      "Write 4 to 6 items from this excerpt only. Return JSON.";

    return call({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.7, responseMimeType: "application/json", responseSchema: SCHEMA }
    }).then(function (res) {
      if (res.__model && res.__model !== model()) { try { localStorage.setItem("aptd.gemini.lastmodel", res.__model); } catch (e) {} }
      var parsed = JSON.parse(textOf(res) || "{}");
      (parsed.items || []).forEach(function (q) {
        if (!valid(q)) return;
        var k = norm(q.stem);
        if (seen[k]) return;                 /* skip duplicates */
        seen[k] = 1;
        q.src = "generated";
        q.lang = /[\u0600-\u06FF]/.test(q.stem) ? "ar" : "en";
        q.id = "gen-" + Date.now().toString(36) + "-" + items.length;
        q.pair = q.id;
        q.oids = [q.id + "#0", q.id + "#1", q.id + "#2", q.id + "#3"];
        items.push(q);
      });
      job.index = i + 1;
      job.items = items; job.seen = seen;
      emit({ phase: "batch-done" });
      return run(job, onEvent);
    }).catch(function (err) {
      job.failed = job.failed || [];
      job.failed.push({ index: i, message: err.message || String(err) });
      job.index = i + 1;
      job.items = items; job.seen = seen;
      emit({ phase: "batch-failed", message: err.message || String(err) });
      return run(job, onEvent);
    });
  }

  return {
    MODELS: MODELS,
    key: key, setKey: setKey, hasKey: hasKey,
    model: model, setModel: setModel,
    test: test, extract: extract, chunks: chunks,
    styleGuide: styleGuide, valid: valid, run: run,
    endpoint: function () { return BASE + model() + ":generateContent"; },
    lastModel: function () { try { return localStorage.getItem("aptd.gemini.lastmodel") || ""; } catch (e) { return ""; } }
  };
})();
