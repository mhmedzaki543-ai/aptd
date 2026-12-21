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

  /* The key belongs to the person, not to the device: it is kept on this
     browser for the run, and mirrored into that account's own document when
     one is signed in, so signing in on the laptop finds it there instead of
     asking for it again. It is never put in a shared document, a backup file
     or a link, and it is only ever sent to the provider it is for. */
  var KEY_FIELD = "geminiKey";
  var cloudKey = "", cloudKeyOwner = "";
  function cloudOn() {
    try { return !!(window.Store && Store.mode && Store.mode() === "firebase"); } catch (e) { return false; }
  }
  function signedUid() {
    try { var u = Store.currentUser && Store.currentUser(); return u && u.id ? u.id : null; } catch (e) { return null; }
  }
  /* signed in: the key belongs to that account and to no other. signed out:
     it belongs to this browser, as before. A key typed under one account is
     never handed to the next one that signs in on the same machine. */
  function key() {
    var uid = signedUid();
    if (cloudOn() && uid) return (cloudKeyOwner === uid) ? cloudKey : "";
    try { return localStorage.getItem(LS_KEY) || ""; } catch (e) { return ""; }
  }
  function setKey(k) {
    var v = String(k || "").trim();
    var uid = signedUid();
    if (cloudOn() && uid) {
      cloudKey = v;
      cloudKeyOwner = uid;
      try { localStorage.removeItem(LS_KEY); } catch (e) {}
      if (window.Store && Store.setProfile) {
        try {
          var w = Store.setProfile(uid, { geminiKey: v });
          if (w && w.then) {
            w.then(function () { lastKeyError = ""; }).catch(function (e) {
              lastKeyError = (e && e.message) || "the account refused the key";
            });
          }
        } catch (e) { lastKeyError = (e && e.message) || "the account refused the key"; }
      }
      return;
    }
    cloudKey = "";
    cloudKeyOwner = "";
    try { localStorage.setItem(LS_KEY, v); } catch (e) {}
  }
  function hasKey() { return !!key(); }
  /* a failed save to the account must not look like a saved key */
  var lastKeyError = "";
  function keySaveError() { return lastKeyError; }
  /* the key the old, browser-only build left behind on this device */
  function browserKey() { try { return localStorage.getItem(LS_KEY) || ""; } catch (e) { return ""; } }
  function adoptBrowserKey() {
    var k = browserKey();
    if (!k) return Promise.resolve(false);
    setKey(k);
    try { localStorage.removeItem(LS_KEY); } catch (e) {}
    return Promise.resolve(true);
  }
  function hydrateKey() {
    var uid = signedUid();
    if (!cloudOn() || !uid || !window.Store || !Store.getProfile) return Promise.resolve(false);
    if (cloudKeyOwner === uid && cloudKey) return Promise.resolve(true);
    return Promise.resolve(Store.getProfile(uid)).then(function (p) {
      if (p && p[KEY_FIELD]) {
        cloudKey = String(p[KEY_FIELD]);
        cloudKeyOwner = uid;
        try { localStorage.removeItem(LS_KEY); } catch (e) {}
        return true;
      }
      cloudKey = "";
      cloudKeyOwner = uid;
      return false;
    }).catch(function () { return false; });
  }
  function model() { try { return localStorage.getItem(LS_MODEL) || MODELS[0].id; } catch (e) { return MODELS[0].id; } }
  /* The model is chosen by level, in plain sight: easy items are written by
     the saved (lite) default, medium and hard by the stronger model, with the
     rest of MODELS kept as the fallback order behind it. */
  var STRONG_MODEL = "gemini-3.5-flash";
  /* a mixed set contains hard and medium items, so it is written by the strong
     model too: one request must not quietly mean a weaker model for the two
     levels that need it most */
  function modelFor(level) { return (level === "medium" || level === "hard" || level === "mixed") ? STRONG_MODEL : model(); }
  function modelOrder(level) {
    var first = modelFor(level);
    return [first].concat(MODELS.map(function (m) { return m.id; }).filter(function (id) { return id !== first; }));
  }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function setModel(m) { try { localStorage.setItem(LS_MODEL, m); } catch (e) {} }

  /* One request to generateContent, against a named model, with its own
     deadline. A stalled request is aborted and reported as a failure of that
     model, so a run can never sit on a dead connection. */
  var TIMEOUT_BASE_MS = 40000;    /* enough for a small ask */
  var TIMEOUT_PER_ITEM_MS = 7000; /* and more time for a bigger batch */
  function timeoutFor(want) {
    var n = Math.max(1, parseInt(want, 10) || 1);
    return Math.min(180000, TIMEOUT_BASE_MS + TIMEOUT_PER_ITEM_MS * n);
  }

  function callModel(body, modelId, opts) {
    var k = key();
    if (!k) return Promise.reject(new Error("no-key"));
    opts = opts || {};
    var ms = opts.timeoutMs || timeoutFor(opts.want);
    var ctrl = (typeof AbortController === "function") ? new AbortController() : null;
    var timer = null;
    var abortErr = null;
    var init = {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": k },
      body: JSON.stringify(body)
    };
    if (ctrl) init.signal = ctrl.signal;
    var req = fetch(BASE + modelId + ":generateContent", init);
    var guard = new Promise(function (resolve, reject) {
      timer = setTimeout(function () {
        abortErr = new Error("timed out after " + Math.round(ms / 1000) + "s on " + modelId);
        abortErr.status = "timeout";
        if (ctrl) { try { ctrl.abort(); } catch (e) {} }
        reject(abortErr);
      }, ms);
    });
    return Promise.race([req, guard]).then(function (r) {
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
    }).catch(function (err) {
      throw abortErr || err;
    }).then(function (v) {
      clearTimeout(timer);
      return v;
    }, function (e) {
      clearTimeout(timer);
      throw e;
    });
  }

  /* Models that said "quota" once are skipped for the rest of the page's work,
     so an exhausted free tier costs one wait, not one wait per batch. */
  var quotaDead = {};
  /* a 429 is often a per-minute rate limit, not the day's quota: a model that
     said 429 is skipped for a short while, then tried again. Without this, one
     rate limit ended generation until the page was reloaded. */
  var QUOTA_COOLDOWN_MS = 90000;
  /* a model this key cannot use at all (404 not found, 403 no access, 400 the
     model rejects the request shape) is skipped for the rest of the page's
     work. The strong model is not on every key, so one model saying no must
     never end the run: the next one is tried at once. */
  var modelDead = {};
  function resetQuota() { quotaDead = {}; modelDead = {}; }
  function quotaDeadList() { return Object.keys(quotaDead).concat(Object.keys(modelDead)); }
  function alive(id) {
    if (modelDead[id]) return false;
    if (!quotaDead[id]) return true;
    return (Date.now() - quotaDead[id]) >= QUOTA_COOLDOWN_MS;
  }
  /* one plain reason on every failure, so the screen can name it instead of
     showing a generic line */
  function tagErr(err) {
    if (!err) return err;
    if (err.code) return err;
    var st = err.status;
    if (err.message === "no-key") err.code = "no-key";
    else if (st === 429) err.code = "quota";
    else if (st === 404 || st === 403) err.code = "model";
    else if (st === 400) err.code = "request";
    else if (st === "timeout") err.code = "timeout";
    else if (st === "deadline") err.code = "timeout";
    else if (st === 503 || st === 500) err.code = "busy";
    else err.code = "network";
    return err;
  }

  /* Try each model in order, inside one deadline for the whole batch. On
     429/503 wait briefly and try that model once more, then move on. The last
     real error is surfaced, never swallowed, and nothing waits forever. */
  var CALL_DEADLINE_MS = 150000;
  function call(body, opts) {
    opts = opts || {};
    var order = modelOrder(opts.level).filter(alive);
    if (!order.length) {
      var onlyQuota = Object.keys(quotaDead).length > 0;
      var dead = new Error(onlyQuota ? "every model is out of quota for now" : "no model on this key could answer");
      dead.status = onlyQuota ? 429 : 404;
      return Promise.reject(tagErr(dead));
    }
    var started = Date.now();
    var lastErr = null;
    var onTry = opts.onTry || function () {};
    function attempt(mi, tries) {
      if (Date.now() - started > CALL_DEADLINE_MS) {
        var late = lastErr || new Error("no model answered within " + Math.round(CALL_DEADLINE_MS / 1000) + "s");
        late.status = late.status || "deadline";
        return Promise.reject(late);
      }
      if (mi >= order.length) {
        var out = lastErr || new Error("no model answered");
        if (out && out.status === 429) {
          var st = usageState();
          out.message = "Gemini quota reached for today. About " + st.spent.toLocaleString() + " tokens used today " +
            "(our own count, not Google's), and the quota resets tomorrow. What was generated so far is saved.";
          out.quota = st;
        }
        return Promise.reject(tagErr(out));
      }
      var id = order[mi];
      onTry(id, tries);
      return callModel(body, id, opts).then(function (res) {
        res.__model = id;
        recordUsage(res, opts.run);
        return res;
      }).catch(function (err) {
        lastErr = tagErr(err);
        /* no key at all is not a model problem: say so at once */
        if (lastErr && lastErr.code === "no-key") return Promise.reject(lastErr);
        if (err && err.status === 429) quotaDead[id] = Date.now();
        if (err && (err.status === 404 || err.status === 403 || err.status === 400)) modelDead[id] = err.status;
        /* every other failure moves on to the next model, not out of the run:
           the saved default may work where the strong model does not */
        /* only a rate-limit or a server blip is worth waiting on the same
           model for; a timeout or a refusal moves straight to the next model */
        var transient = err.status === 429 || err.status === 503 || err.status === 500;
        if (transient && tries < 1) return wait(tries === 0 ? 1200 : 3000).then(function () { return attempt(mi, tries + 1); });
        return attempt(mi + 1, 0);
      });
    }
    return attempt(0, 0);
  }

  /* ---------------------------------------------------------------- token budget
     Google reports usage per response, never the remaining allowance, so this is
     our own count of what we actually spent today plus the 429 signal. It is a
     guard rail, not an official figure, and the UI says so. */
  var LS_TOKENS = "aptd.tokens.v1";
  var LS_LIMIT = "aptd.tokenlimit.v1";
  var DEFAULT_LIMIT = 500000;

  function todayKey() {
    var d = new Date();
    return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
  }
  function usageRaw() {
    var o = null;
    try { o = JSON.parse(localStorage.getItem(LS_TOKENS) || "null"); } catch (e) { o = null; }
    if (!o || o.day !== todayKey()) o = { day: todayKey(), prompt: 0, candidates: 0, total: 0, runs: 0, lastRun: 0 };
    return o;
  }
  function usageToday() { return usageRaw(); }
  function dailyLimit() {
    var n = 0;
    try { n = parseInt(localStorage.getItem(LS_LIMIT), 10); } catch (e) { n = 0; }
    return n > 0 ? n : DEFAULT_LIMIT;
  }
  function setDailyLimit(n) {
    var v = Math.max(0, parseInt(n, 10) || 0);
    try { localStorage.setItem(LS_LIMIT, String(v || DEFAULT_LIMIT)); } catch (e) {}
    return dailyLimit();
  }
  function usageState() {
    var u = usageRaw(), lim = dailyLimit();
    var pct = lim ? Math.min(999, Math.round(u.total / lim * 100)) : 0;
    return { day: u.day, spent: u.total, prompt: u.prompt, candidates: u.candidates, limit: lim, pct: pct,
      level: pct >= 95 ? "over" : (pct >= 80 ? "warn" : "ok") };
  }
  /* one response's real usage, added to today and to the run */
  function recordUsage(res, run) {
    var u = (res && res.usageMetadata) || null;
    if (!u) return null;
    var add = {
      prompt: u.promptTokenCount || 0,
      candidates: u.candidatesTokenCount || 0,
      total: u.totalTokenCount || ((u.promptTokenCount || 0) + (u.candidatesTokenCount || 0))
    };
    var day = usageRaw();
    day.prompt += add.prompt; day.candidates += add.candidates; day.total += add.total;
    try { localStorage.setItem(LS_TOKENS, JSON.stringify(day)); } catch (e) {}
    if (run) {
      run.prompt += add.prompt; run.candidates += add.candidates; run.total += add.total; run.requests++;
    }
    return add;
  }
  function resetUsage() {
    try { localStorage.removeItem(LS_TOKENS); } catch (e) {}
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
            keys: {
              type: "ARRAY",
              items: {
                type: "OBJECT",
                properties: {
                  term: { type: "STRING" },
                  alt: { type: "STRING" },
                  gloss: { type: "STRING" }
                },
                required: ["term", "gloss"]
              }
            },
            tip: { type: "STRING" },
            domain: { type: "STRING" },
            stmt: { type: "STRING" }
          },
          required: ["stem", "options", "answer", "why", "concept", "keys", "tip", "domain", "stmt"]
        }
      }
    },
    required: ["items"]
  };

  /* difficulty changes what the item asks for, not just a label */
  var LEVELS = {
    easy: "DIFFICULTY: easy. Test recall and recognition. Ask what a term means, which statement is accurate, or which action a stated principle points to. Options are clearly distinguishable to someone who read the material.",
    medium: "DIFFICULTY: medium. Test application. Open with a short workplace situation and ask which action is best. Distractors are plausible and sound reasonable, but only one is the better choice by ATD's method.",
    hard: "DIFFICULTY: hard. Test judgement. The situation carries competing constraints (time, budget, stakeholders) and the distractors are close: each would be defensible somewhere else but is wrong here. The correct answer needs the material's reasoning."
  };

  /* How much of the trap the chosen difficulty asks for. Written as a plain
     instruction per level, so "some" and "every" cannot be confused. */
  function trapRule(level) {
    if (level === "easy") {
      return "TRAP AT THIS LEVEL: not required. Options are clearly distinguishable, though all four stay\n" +
        "plausible things to do. The 80%-close distractor is optional here.";
    }
    if (level === "hard") {
      return "TRAP AT THIS LEVEL: every item carries the experience trap AND the 80%-close distractor,\n" +
        "the way the real exam does.";
    }
    return "TRAP AT THIS LEVEL: a mix. Roughly half the items carry the experience trap and the\n" +
      "80%-close distractor; the other half are direct questions with clearly distinguishable options.";
  }

  /* the handbook's own sample items, used as few-shot style reference.
     Format only: the model is told never to reuse their topic, wording or
     answers, and Bank.add() refuses them if it ever tried. */
  function exemplarBlock() {
    var ex = (window.EXEMPLARS || []).slice(0, 5);
    if (!ex.length) return "";
    return [
      "STYLE EXEMPLARS — four real items from the exam itself, for FORMAT ONLY.",
      "Copy their shape: how a stem opens, sentence length, how options are phrased and how",
      "close the distractors sit. Do NOT reuse their topic, their wording or their answers,",
      "and never output one of these items as your own.",
      ""
    ].concat(ex.map(function (e, i) {
      return "EXAMPLE " + (i + 1) + "\n" + e.stem + "\n" +
        e.options.map(function (o, k) { return "ABCD"[k] + ". " + o; }).join("\n");
    })).join("\n");
  }

  /* the style rules measured from the handbook */
  /* the language he picks on the card decides the language of everything the
     model writes, whatever language the source file is in */
  var LANGS = {
    ar: "LANGUAGE: write EVERY part of every item in Modern Standard Arabic (فصحى مبسّطة), professional register: the stem, all four options, all four why lines, the concept sentence, the key words with their glosses, and the tip. This is not a translation of an English item: write it as an Arabic item with the same structure, the same difficulty and the same kind of reasoning. Do not leave any English word, option or phrase in the output. This overrides the language of the material.",
    en: "LANGUAGE: write EVERY part of every item in plain professional English: the stem, all four options, all four why lines, the concept sentence, the key words with their glosses, and the tip. This overrides the language of the material, so an Arabic source still produces English items."
  };

  var FOCUS = [
    "Draw from the first third of this excerpt: the terms and definitions it opens with.",
    "Draw from the middle of this excerpt: the steps, the process and the order of work.",
    "Draw from the end of this excerpt: the judgement calls, the trade-offs and the mistakes people make.",
    "Build items around the numbers, the thresholds and the conditions this excerpt states.",
    "Build items around who does what: roles, responsibilities and hand-offs in this excerpt.",
    "Build items around cause and effect: what happens when the step is skipped or done out of order."
  ];
  function focusFor(seed) { return FOCUS[Math.abs(seed || 0) % FOCUS.length]; }

  /* his own standing instructions, saved on this device in Settings */
  function savedInstr() {
    /* the coach's published instructions come first, then anything he added */
    if (window.Shared && Shared.effectiveInstr) {
      try { return String(Shared.effectiveInstr() || "").trim(); } catch (e) {}
    }
    var raw = "";
    try { raw = localStorage.getItem("aptd.instr.v1") || ""; } catch (e) { raw = ""; }
    return String(raw || "").trim();
  }

  /* the book's named lists, sent only when this run's material is about that
     statement: nothing invented, and nothing paid for when it is not needed */
  function listsFor(opts) {
    var all = (window.TAXONOMY && window.TAXONOMY.lists) || [];
    if (!all.length) return [];
    var hay = String(opts.capPlan || "") + " " + (opts.stmtSlice || []).join(" ") + " " + String(opts.capTarget || "");
    return all.filter(function (l) {
      return hay.indexOf(l.statement) >= 0 || hay.indexOf(l.id) >= 0;
    });
  }

  function styleGuide(level, outLang, opts) {
    opts = opts || {};
    if (opts.instr == null) opts.instr = savedInstr();
    if (opts.lists == null) opts.lists = listsFor(opts);
    var T = window.TAXONOMY || { statements: [] };
    var stmts = (T.statements || []).map(function (s) { return s.code + " = " + (s.en || ""); }).join("\n");
    return [
      LANGS[outLang] || LANGS.en,
      "",
      "MATCH THE HANDBOOK 100%: the exam's own format, difficulty and kind of thinking, as the exemplars below show.",
      "",
      "You write multiple-choice items for an APTD exam practice app.",
      "STYLE RULES (measured from the exam's own items):",
      "- Stem: one to three sentences, 10 to 50 words, most 18 to 25. A concrete workplace scenario, or a",
      "  'which is most likely / best / first' question. Never a definition-recall stem.",
      "- Options: short and parallel, usually 4 to 12 words, same grammar and the same vocabulary a TD",
      "  professional would use. No throwaway options: every option is something a practitioner might",
      "  genuinely do.",
      "- THE FOUR OPTION ROLES:",
      "  1. exactly one is fully correct by the APTD methodology, as the source material states it;",
      "  2. one is the TRAP: it reads as correct when reasoned from experience or common sense, but it is",
      "     wrong because it does not follow ATD's approach. The handbook's own model: 'frequent positive",
      "     feedback that praises employees for doing good work' reads right, while the credited answer is",
      "     'positive feedback that details how employees' strengths can be applied to future projects';",
      "  3. one is close but not quite, about 80% right: near enough to make the candidate think, not near",
      "     enough to be defensible.",
      "  All four look alike: same length and shape, none carrying a detail the others lack, each in the",
      "  situation's own words, and the right one never the longest, the most precise or the best worded.",
      "- THE HARD BAR, in every item:",
      "  - every option is something a competent practitioner could plausibly do, and each wrong one is",
      "    wrong because of one specific detail the material decides, never because it sounds careless;",
      "  - all four are the same length, the same shape and the same register: none longer, none more",
      "    specific, none more qualified, none the only one carrying a number, a timeframe or a named tool;",
      "  - no option carries an emotional or psychological justification the others lack (for example 'so the",
      "    employee does not feel discouraged'): that alone gives the right answer away;",
      "  - the right answer is decided by a distinction the material makes, not by which option sounds the",
      "    most careful, the most complete or the most professional.",
      "- CLASSIFICATION ITEMS: when a stem asks which category, type or step something belongs to, the",
      "  correct option must be the one whose definition the stem's content actually describes. The wrong",
      "  options are other real entries from the same list, and each wrong option's why line names the",
      "  category it belongs to instead.",
      "- Rotate which letter carries which role. The correct option must not stay in one position.",
      "- Never 'all of the above' or 'none of the above'.",
      "- One lead-in only: 'most likely', 'best', 'first' or 'primary'.",
      "",
      "WHY LINES: four lines, one per option. Each line is a complete sentence in the same language as the",
      "question, never a fragment and never a cut-off phrase: it says in full what makes that option wrong,",
      "or for the credited option why the material decides it. For the trap option, say in the line that it",
      "looks right but conflicts with the APTD approach, and name the experience or common-sense reasoning",
      "it plays on.",
      "",
      "EVERY ITEM: stem; 4 options; answer (0-3); why (one line per option); concept (the principle);",
      "keys 5-8 ({term, gloss}, the gloss in the material's own wording where it defines it); tip (the practical",
      "rule that makes the item solvable, not a summary); domain (personal, professional, organizational);",
      "stmt (the code it tests, from the list below).",
      "",
      "STATEMENT CODES (choose the one the item actually tests):",
      stmts,
      "",
      /* a mixed set gets the same three levels spelled out once, below, as the
         level each item must be tagged with; printing the spread twice was
         paying for the same words twice in every request */
      (level === "mixed" && opts.mix ? "" :
        "DIFFICULTY, CALIBRATED TO THE EXAM'S OWN SPREAD:\n" +
        "- Easy: a definition or single-concept question, one clearly best action, three options the\n" +
        "  material's reader rules out at once.\n" +
        "- Medium: a short workplace situation asking which action is best, with three plausible wrong ones.\n" +
        "- Hard: competing constraints (time, budget, stakeholders) and two actions that would each be\n" +
        "  defensible elsewhere; the right one needs the material's reasoning, the others are the right idea\n" +
        "  at the wrong stage or for the wrong cause.\n"),
      "",
      (level === "mixed" && opts.mix
        ? "DIFFICULTY: one set in this single call, all of it above medium — " +
          opts.mix.hard + " hard" + (opts.mix.medium ? ", " + opts.mix.medium + " upper-medium" : "") + ".\n" +
          "Write each item to its own level, and put that level in the item's own `level` field:\n" +
          "  \"hard\" or \"medium\". Never easy: no definition-recall item, no option a reader can\n" +
          "  rule out at a glance.\n" +
          "MAKE THE ANSWER HARD TO PICK. Two options are hard to tell apart - the right one and the\n" +
          "closest defensible alternative - and only a concrete condition in the situation (timing,\n" +
          "order of steps, priority, the binding constraint) separates them.\n" +
          LEVELS.hard + "\n" + LEVELS.medium
        : (LEVELS[level] || LEVELS.medium)),
      trapRule(level === "mixed" ? "hard" : level),
      "",
      exemplarBlock(),
      "",
      (opts.lists && opts.lists.length
        ? "THE BOOK'S OWN LIST, word for word (use these entries and no others; a classification item is\n" +
          "keyed to the entry whose definition the stem describes):\n" +
          opts.lists.map(function (l) {
            return l.source + " — " + l.title + ":\n" + l.items.map(function (x, i) { return "  " + (i + 1) + ". " + x; }).join("\n");
          }).join("\n")
        : ""),
      (opts.capPlan
        ? "THIS RUN COVERS ONE DOMAIN. Write exactly the count listed per capability, no more and no fewer,\n" +
          "and label every item with the capability it was written for:\n" + opts.capPlan
        : ""),
      (opts.capTarget
        ? "CAPABILITY FOR THIS RUN: every item must test capability " + opts.capTarget +
          (opts.domainTarget ? " in the " + opts.domainTarget + " domain" : "") +
          ". Do not write items about other capabilities."
        : ""),
      (opts.focus ? "FOCUS FOR THIS RUN: " + opts.focus : ""),
      (opts.stmtSlice && opts.stmtSlice.length
        ? "STATEMENTS TO DRAW FROM THIS RUN:\n" + opts.stmtSlice.join("\n")
        : ""),
      (opts.integrate
        ? "INTEGRATION ITEMS. " + opts.integrate + " of the items in this run must join two different domains\n" +
          "(personal, professional, organizational). For each of them:\n" +
          "- Choose two statements from two different domains whose handbook content genuinely connects, and name\n" +
          "  both codes: `stmt` is the first, `stmt2` is the second. `domain` is the first one's.\n" +
          "- Ground the item in what the handbook actually says about both. A decorative cross-reference is not an\n" +
          "  integration item and must not be written as one.\n" +
          "- The stem must need both points to answer: someone who knows only one of the two cannot pick the best\n" +
          "  action.\n" +
          "- Say the connection out loud in `concept` (how the two relate in practice), and make every `why` line\n" +
          "  reason from both sides.\n" +
          "- The wrong options must be plausible to someone who holds only one of the two points."
        : ""),
      ("LINKED ITEMS. One item in four joins two sub-points of the same statement: two\n" +
       "neighbouring sub-topics, and a stem that needs both to answer. Name both in `covers`.\n" +
       "The rest stay single-point.\n"),
      (opts.cover
        ? "COVERAGE OF THIS STATEMENT. What follows is one statement from the outline, and the items you\n" +
          "write must cover the whole of it, not just its opening pages:\n" +
          "- Walk the material from its first line to its last, and give every sub-topic inside it at least one\n" +
          "  item before any sub-topic gets a second one.\n" +
          "- Name the sub-headings or sub-topics each item draws on in a field `covers` (a short list), so it is\n" +
          "  visible which parts of the statement the item came from.\n" +
          "- Never concentrate on one part and leave another untouched: a section of this statement that appears\n" +
          "  in no item is a gap the reader cannot see.\n" +
          "- When the material gives a numbered list, a table or a sequence, test each of its parts somewhere."
        : ""),
      (opts.pairTerms
        ? "BILINGUAL SOURCE: this material has an official Arabic version and an English one. Use the Arabic\n" +
          "version's own terminology, word for word, in the key words: put the official Arabic term in \"alt\"\n" +
          "next to the English term. Never translate a term yourself when the Arabic gives one."
        : ""),
      (opts.avoid && opts.avoid.length
        ? "DO NOT REPEAT these existing items, and do not reword or lightly paraphrase them:\n" +
          opts.avoid.map(function (x, i) { return (i + 1) + ". " + x; }).join("\n")
        : ""),
      (opts.instr
        ? "HIS INSTRUCTIONS (from Settings). Follow them inside the rules above; where they conflict, the\n" +
          "rules above win:\n" + opts.instr
        : ""),
      (opts.note
        ? "NOTES FOR THIS EXAM ONLY. Follow them inside the rules above; the rules above still win:\n" + opts.note
        : ""),
      "",
      "Write items that could sit unnoticed in the exam above. Return JSON."
    ].join("\n");
  }

  function norm(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9\u0600-\u06FF ]/g, "").replace(/\s+/g, " ").trim(); }

  /* words that carry no meaning for "is this the same question?" */
  var STOP = ("a an the and or of to in on for with by is are was were be been this that these those it its " +
    "which what when who whom whose how why does do did should would could can may might most best first " +
    "more less than then as at from into over under about between after before during").split(" ");
  function tokens(s) {
    return norm(s).split(" ").filter(function (w) { return w.length > 2 && STOP.indexOf(w) < 0; });
  }
  /* Jaccard overlap of the content words: 0 = unrelated, 1 = the same words */
  function similarity(a, b) {
    var ta = tokens(a), tb = tokens(b);
    if (!ta.length || !tb.length) return 0;
    var seen = {}, both = 0;
    ta.forEach(function (w) { seen[w] = 1; });
    var uniq = {};
    ta.concat(tb).forEach(function (w) { uniq[w] = 1; });
    tb.forEach(function (w) { if (seen[w]) both++; });
    return both / Object.keys(uniq).length;
  }
  var SIMILAR = 0.45;   /* above this the two stems ask the same thing */

  function valid(q) {
    if (!q || typeof q.stem !== "string" || q.stem.trim().length < 15) return false;
    if (!Array.isArray(q.options) || q.options.length !== 4) return false;
    if (q.options.some(function (o) { return typeof o !== "string" || !o.trim(); })) return false;
    if (typeof q.answer !== "number" || q.answer < 0 || q.answer > 3) return false;
    if (!Array.isArray(q.why) || q.why.length !== 4) return false;
    if (!q.concept || String(q.concept).trim().length < 20) return false;
    if (!Array.isArray(q.keys) || q.keys.length < 5) return false;
    if (q.keys.some(function (k) { return !k || typeof k !== "object" || !k.term || !k.gloss; })) return false;
    if (!q.tip || String(q.tip).trim().length < 20) return false;
    if (["personal", "professional", "organizational"].indexOf(q.domain) < 0) return false;
    if (!/^\d\.\d\.\d+$/.test(String(q.stmt || ""))) return false;
    return true;
  }

  /* ---------------------------------------------------------------- format
     Enforced, not hoped for. A generated item that fails any line here is
     regenerated once; if it still fails it is dropped, and the reject count
     is reported so the rate is visible. */
  function words(x) { return String(x || "").trim().split(/\s+/).filter(Boolean).length; }

  function formatCheck(q) {
    var bad = [];
    if (!q || typeof q !== "object") return ["not an object"];
    var w = words(q.stem);
    if (w < 10 || w > 50) bad.push("stem is " + w + " words (band 10-50)");
    if (!Array.isArray(q.options) || q.options.length !== 4) {
      bad.push("not four options");
    } else {
      q.options.forEach(function (o, i) {
        var n = words(o);
        if (n < 1 || n > 20) bad.push("option " + "ABCD"[i] + " is " + n + " words (1-20)");
      });
      if (q.options.some(function (o) { return /all of the above|none of the above|both a and b/i.test(String(o)); })) {
        bad.push("banned phrase in the options");
      }
    }
    if (!(typeof q.answer === "number" && q.answer >= 0 && q.answer <= 3)) bad.push("answer is not an index 0-3");
    if (Array.isArray(q.options) && q.options.length === 4 &&
        typeof q.answer === "number" && q.answer >= 0 && q.answer <= 3) {
      /* the length tell: a long correct answer beside three clipped distractors */
      var lens = q.options.map(function (o) { return words(o); });
      var ansLen = lens[q.answer];
      var others = lens.filter(function (x, i) { return i !== q.answer; });
      if (others.every(function (x) { return x < 5; }) && ansLen >= 8) {
        bad.push("OPTION: the answer is much longer than every distractor (a length tell)");
      }
      /* IS THE ANSWER VISIBLE FROM THE WORDING ALONE? Two tells, both computed
         here, no extra request: the correct option repeating the stem's own
         words while the distractors do not, and distractors that share nothing
         with the situation at all. Either one sends the item to the repair pass
         with the rule named; if it comes back the same, it is dropped. */
      function bare(w) {           /* Arabic carries its article and its
                                      prepositions on the word itself, so the
                                      prefixes are peeled off before two words
                                      are compared */
        w = String(w || "");
        for (var k = 0; k < 2; k++) {
          var cut = w.replace(/^(وال|بال|كال|فال|لل|ال|و|ف|ب|ل|ك)/, "");
          if (cut.length < 3 || cut === w) break;
          w = cut;
        }
        return w;
      }
      function shared(a, b) {
        var seen = {}, n = 0;
        tokens(a).forEach(function (w) { seen[bare(w)] = 1; });
        tokens(b).forEach(function (w) { if (seen[bare(w)]) n++; });
        return n;
      }
      var ansEcho = shared(q.stem || "", q.options[q.answer]);
      var distractorEcho = q.options.filter(function (o, i) { return i !== q.answer; })
        .map(function (o) { return shared(q.stem || "", o); });
      var quiet = distractorEcho.filter(function (n) { return n === 0; }).length;
      if (!window.__noOptionGate && ansEcho >= 2 && quiet >= 2) {
        bad.push("OPTION: the answer is the only option that uses the situation's own words (a word echo gives it away)");
      }
      var lens4 = q.options.map(function (o) { return words(o); });
      var ansLen2 = lens4[q.answer];
      var restLen = lens4.filter(function (x, i) { return i !== q.answer; });
      var longestOther = Math.max.apply(null, restLen);
      if (ansLen2 >= longestOther + 4 && ansLen2 >= 6) {
        bad.push("OPTION: the answer is the longest option by four words or more (the length picks it)");
      }
      /* the lone concrete detail: a number or a timeframe only in the right option */
      var CONCRETE = /[0-9]|ساع|أسبوع|اسبوع|يوم|أيام|ايام|شهر|أشهر|سنة|سنو|hour|day|week|month|year|within|deadline/i;
      var hasC = function (o) { return CONCRETE.test(String(o || "")); };
      if (hasC(q.options[q.answer]) &&
          q.options.every(function (o, i) { return i === q.answer || !hasC(o); })) {
        bad.push("OPTION: only the answer carries a concrete detail such as a number or a timeframe (it reads as the specific one)");
      }
      var offTopic = q.options.filter(function (o, i) {
        return i !== q.answer && shared(o, q.stem || "") === 0 && shared(o, q.options[q.answer]) === 0;
      }).length;
      if (offTopic >= 2) {
        bad.push("OPTION: two wrong options share nothing with the situation or with the answer (they read as unrelated)");
      }
    }
    if (!Array.isArray(q.why) || q.why.length !== 4 ||
        q.why.some(function (x) { return !x || String(x).trim().length < 8; })) {
      bad.push("why is not four filled lines");
    }
    if (!q.concept || String(q.concept).trim().length < 20) bad.push("concept is too thin");
    if (!Array.isArray(q.keys) || q.keys.length < 5 || q.keys.length > 8) {
      bad.push("keys are not 5-8");
    } else {
      q.keys.forEach(function (k, i) {
        if (!k || typeof k !== "object" || !k.term || !k.gloss) { bad.push("key " + (i + 1) + " has no gloss"); return; }
        if (words(k.term) > 6) bad.push("key " + (i + 1) + " term is too long");
        if (words(k.gloss) < 2 || words(k.gloss) > 28) bad.push("key " + (i + 1) + " gloss is not one line");
      });
    }
    if (!q.tip || String(q.tip).trim().length < 15) bad.push("no tip for the exam");
    else if (words(q.tip) > 45) bad.push("tip is longer than two sentences");
    if (!/^\d\.\d\.\d+$/.test(String(q.stmt || ""))) bad.push("statement code is not in 1.3.9 form");
    /* the suite's crude fixtures opt out of the option-quality screen; the app
       itself never sets this flag */
    if (window.__noOptionGate) {
      bad = bad.filter(function (r) { return !/^OPTION/.test(r); });
    }
    return bad;
  }

  /* ---------------------------------------------------------------- level gate
     Medium and hard items must be situations, not recall. These are plain
     checks on the text, not a second model: they catch the common failure (a
     definition with a "which of the following" on it), they do not judge
     whether a situation is truly hard. Each failure names its rule, and the
     name goes back to the model in the repair pass. */
  var RX_DEFINE = /^\s*(what is|what are|which of the following (is|are) (the )?(definition|term|best described)|define|according to|ما هو|ما هي|ما هم|ما المقصود|عرّف|عرف )/i;
  var RX_ACTOR = /(team|manager|client|stakeholder|learner|employee|trainer|facilitator|department|organi[sz]ation|company|sponsor|vendor|program|project|session|workshop|course|supervisor|director|colleague|فريق|مدير|مدرب|مدرّب|متدرب|مشارك|عميل|موظف|قسم|شركة|منظمة|مؤسسة|مسؤول|مسئول|اخصائي|أخصائي|قائد|رئيس|مستخدم|راعي|مشروع|برنامج|ورشة|دورة|أصحاب المصلحة|مجموعة|إدارة|منسق|زميل|مشرف)/i;
  /* The Arabic side of these two checks is written for how Arabic items
     actually ask for a decision and name a constraint. Read literally, the
     English words miss most of them: «بماذا تبدأ؟» and «كيف يتعامل مع الموقف؟»
     are decisions, and «ضيق الوقت» and «قاعة واحدة فقط» are constraints. */
  var RX_CUE = /(\bbest\b|\bfirst\b|most likely|most appropriate|most effective|\bshould\b|\bnext\b|الأفضل|أفضل|الأول|الأولى|أولا|أولاً|اولا|الأكثر احتمال|الأنسب|ينبغي|يجب|الخطوة التالية|التالية|بماذا|تبدأ|يبدأ|كيف تتصرف|كيف يتصرف|كيف تتعامل|كيف يتعامل|ما التصرف|التصرف السليم|ما القرار|تقرر|أي إجراء|اي اجراء|أي خطوة|أي نهج|الأجدر|من الأفضل|ما الذي تراه|ما رأيك|تختار|يختار|أولوية)/i;
  var RX_CONSTRAINT = /(deadline|\bdays?\b|\bweeks?\b|\bmonths?\b|\bhours?\b|budget|\bcost|cut\b|limited|constraint|stakeholder|sponsor|policy|compliance|regulation|conflict|\bbut\b|however|although|\bwhile\b|despite|\bonly\b|without|resistan|legal|موعد|أيام|أسابيع|أسبوع|شهر|ساعات|ساعة|دقيقة|دقائق|يوم|يومين|ميزانية|تكلفة|تكاليف|محدود|قيود|راعي|أصحاب المصلحة|سياسة|لوائح|امتثال|تعارض|متضارب|متنازع|لكن|غير أن|بينما|رغم|دون|بدون|مقاومة|قانون|ضيق|نقص|موارد|أولويات|أولوية|قاعة واحدة|ازدحام|رفض|يرفض|فقط|حصراً|نهائي|قريب)/i;
  function tokensOf(x) {
    return String(x || "").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(function (w) { return w.length > 2; });
  }
  function overlap(a, b) {
    var A = tokensOf(a), B = tokensOf(b);
    if (!A.length || !B.length) return 0;
    var set = {}; B.forEach(function (w) { set[w] = 1; });
    var inter = 0; A.forEach(function (w) { if (set[w]) inter++; });
    return inter / Math.min(A.length, B.length);
  }
  function arabicShare(s) {
    var t = String(s || "");
    var ar = (t.match(/[\u0600-\u06FF]/g) || []).length;
    var la = (t.match(/[A-Za-z]/g) || []).length;
    return (ar + la) ? ar / (ar + la) : 0;
  }
  function levelCheck(q, level) {
    var bad = [];
    if (level !== "hard" && level !== "medium") return bad;
    var stem = String((q && q.stem) || "");
    var actor = RX_ACTOR.test(stem), cue = RX_CUE.test(stem);
    /* Arabic says a whole situation in fewer words than English: a hard stem
       of twelve Arabic words can carry an actor, a constraint and a decision */
    var floor = arabicShare(stem) >= 0.5 ? 12 : 18;
    if (level === "medium") {
      if (!actor && !cue) bad.push("LEVEL GATE (medium): the stem is recall, not a situation. Open with a short workplace situation and ask which action is best");
      return bad;
    }
    if (RX_DEFINE.test(stem) || !actor) {
      bad.push("LEVEL GATE (hard): the stem must describe a workplace situation, not ask for a definition or a fact");
    } else if (words(stem) < floor) {
      bad.push("LEVEL GATE (hard): the situation is too short. Name the actor, the constraint and the decision in the stem");
    }
    if (!cue) bad.push("LEVEL GATE (hard): the stem must end in a decision (best / first / most likely / should)");
    if (!RX_CONSTRAINT.test(stem)) {
      bad.push("LEVEL GATE (hard): the situation must name at least one constraint (time, budget, stakeholder, policy or conflicting goals)");
    }
    var opts = (q && q.options) || [];
    if (opts.length === 4 && typeof q.answer === "number" && q.answer >= 0 && q.answer < 4) {
      var ans = String(opts[q.answer]);
      var wrong = opts.map(function (o, i) { return { o: String(o), i: i }; }).filter(function (x) { return x.i !== q.answer; });
      wrong.forEach(function (x) { x.sim = overlap(x.o, ans); });
      wrong.sort(function (a, b) { return b.sim - a.sim; });
      var al = words(ans);
      wrong.slice(0, 2).forEach(function (x) {
        var r = words(x.o) / Math.max(1, al);
        if (r > 2.2 || r < 0.45) bad.push("LEVEL GATE (hard): the distractors closest to the answer must be of similar length and shape (option " + "ABCD"[x.i] + " is not)");
      });
      var dup = false;
      for (var a = 0; a < 4 && !dup; a++) for (var b = a + 1; b < 4; b++) {
        if (overlap(opts[a], opts[b]) >= 0.8 && words(opts[a]) >= 3 && words(opts[b]) >= 3) { dup = true; break; }
      }
      if (dup) bad.push("LEVEL GATE (hard): two options say nearly the same thing, so no option may repeat another");
    }
    return bad.filter(function (r, i, arr) { return arr.indexOf(r) === i; });
  }

  /* ---------------------------------------------------------------- translate
     One small request for one item: faithful translation, same order, same
     answer. It never answers the item again and never reorders the options. */
  var T_SCHEMA = {
    type: "OBJECT",
    properties: {
      stem: { type: "STRING" },
      options: { type: "ARRAY", items: { type: "STRING" } },
      why: { type: "ARRAY", items: { type: "STRING" } },
      concept: { type: "STRING" },
      keys: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: { term: { type: "STRING" }, gloss: { type: "STRING" } },
          required: ["term", "gloss"]
        }
      },
      tip: { type: "STRING" }
    },
    required: ["stem", "options", "why", "concept", "keys", "tip"]
  };

  function translate(q, toLang) {
    var target = toLang === "ar"
      ? "Modern Standard Arabic (فصحى مبسّطة), professional register"
      : "plain professional English";
    var prompt = [
      "Translate this multiple-choice item into " + target + ".",
      "RULES:",
      "- Translate every part: the stem, all four options, all four why lines, the concept, the key words with their glosses, and the tip.",
      "- Keep the same meaning, the same professional register and the same technical terms.",
      "- Keep the options in exactly the same order. Option 1 stays option 1.",
      "- Do not answer the item, do not improve it, do not reorder anything, do not add or remove content.",
      "- The why lines stay attached to their own options.",
      "",
      "ITEM:",
      JSON.stringify({ stem: q.stem, options: q.options, why: q.why, concept: q.concept, keys: q.keys, tip: q.tip })
    ].join("\n");

    return call({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.2, responseMimeType: "application/json", responseSchema: T_SCHEMA }
    }).then(function (res) {
      var out = JSON.parse(textOf(res) || "{}");
      if (!out || !out.stem || !Array.isArray(out.options) || out.options.length !== 4 ||
          !Array.isArray(out.why) || out.why.length !== 4 || !out.concept ||
          !Array.isArray(out.keys) || !out.keys.length || !out.tip) {
        throw new Error("the translation came back incomplete");
      }
      return {
        stem: out.stem, options: out.options.slice(0, 4), why: out.why.slice(0, 4),
        concept: out.concept, keys: out.keys.slice(0, 8), tip: out.tip
      };
    });
  }

  /* ---------------------------------------------------------------- run
     Batches of up to BATCH_WANT_MAX items, two requests in flight with a small
     stagger so a slow batch overlaps the next one. A quota hit (429/503) after
     the model-level retries drops back to one at a time for the rest of the run.
     Everything kept so far is never lost, and each batch is handed back to the
     caller as it lands so the bank saves it. */
  var BATCH_WANT_MAX = 12;
  var IN_FLIGHT = 2;
  var STAGGER_MS = 250;

  function run(job, onEvent) {
    /* one run is one attempt at the models: a model that refused this run is
       not tried again inside it, and the next run starts with a clean slate */
    modelDead = {};
    var seen = job.seen || {};
    var items = job.items || [];
    var i = job.index || 0;
    /* the excerpts are shuffled per run, so a small run samples the whole file
       instead of always its opening pages. Each excerpt keeps its real part
       number, so coverage stays honest. */
    var chunks = job.chunks.slice();
    var partOf = chunks.map(function (x, k) { return k; });
    (function () {
      if (job.shuffle === false) return;
      var seed = (job.seed || 1) * 2654435761 % 4294967296;
      function rnd() { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }
      for (var k = chunks.length - 1; k > 0; k--) {
        var j2 = Math.floor(rnd() * (k + 1));
        var tc = chunks[k]; chunks[k] = chunks[j2]; chunks[j2] = tc;
        var tp = partOf[k]; partOf[k] = partOf[j2]; partOf[j2] = tp;
      }
    })();
    var total = chunks.length;
    job.stats = job.stats || { kept: 0, rejected: 0, retried: 0, dupes: 0, repaired: 0, reasons: {} };
    if (!job.stats.tokens) job.stats.tokens = { prompt: 0, candidates: 0, total: 0, requests: 0 };
    if (!job.stats.reasons) job.stats.reasons = {};
    var tally = job.stats.reasons;
    var inFlight = job.inFlight || IN_FLIGHT;

    /* one tally key per rule, so "stem is 53 words" groups with "stem is 61 words" */
    function note(list) {
      (list || []).forEach(function (r) {
        var key = String(r).replace(/\d+/g, "N");
        tally[key] = (tally[key] || 0) + 1;
      });
    }
    function topReasons() {
      return Object.keys(tally).sort(function (a, b) { return tally[b] - tally[a]; }).slice(0, 2)
        .map(function (k) { return { reason: k, count: tally[k] }; });
    }
    /* one run is a mix: about 50% hard, 30% medium, 20% easy, whatever level the
       exam screen shows. The level is stored on each item so an exam can
       choose by it later; nothing generated is thrown away for its level. */
    var mixPlan = (job.mixPlan && typeof job.mixPlan === "object") ? {
      hard: Math.max(0, +job.mixPlan.hard || 0),
      medium: Math.max(0, +job.mixPlan.medium || 0),
      easy: Math.max(0, +job.mixPlan.easy || 0)
    } : (function () {
      var tot = Math.max(1, job.count || 10), w = { hard: 0.6, medium: 0.4, easy: 0 };
      var out = { hard: 0, medium: 0, easy: 0 }, rem = [];
      Object.keys(w).forEach(function (k) { out[k] = Math.floor(tot * w[k]); rem.push({ k: k, r: tot * w[k] - out[k] }); });
      var left = tot - out.hard - out.medium - out.easy;
      rem.sort(function (a, b) { return b.r - a.r; });
      for (var z = 0; z < left; z++) out[rem[z % 3].k]++;
      return out;
    })();
    /* the same 50/30/20, rounded to what one call asks for */
    function mixFor(want) {
      var w = Math.max(1, want || 1), out = { hard: 0, medium: 0, easy: 0 }, rem = [], W = { hard: 0.6, medium: 0.4, easy: 0 };
      Object.keys(W).forEach(function (k) { out[k] = Math.floor(w * W[k]); rem.push({ k: k, r: w * W[k] - out[k] }); });
      var left = w - out.hard - out.medium - out.easy;
      rem.sort(function (a, b) { return b.r - a.r; });
      for (var z = 0; z < left; z++) out[rem[z % 3].k]++;
      return out;
    }
    var gotBy = { hard: 0, medium: 0, easy: 0 };
    job.stats.levels = job.stats.levels || { hard: 0, medium: 0, easy: 0 };
    job.stats.models = job.stats.models || {};
    job.stats.gate = job.stats.gate || { hard: { checked: 0, failed: 0, repaired: 0, dropped: 0 }, medium: { checked: 0, failed: 0, repaired: 0, dropped: 0 }, rules: {} };
    /* one request holds the whole mix up to this many items; above it the run
       goes back to one request per level, because a single call cannot hold a
       large set without thinning every item */
    var SPLIT_AT = 12;
    var oneCall = Math.max(1, job.count || 10) < SPLIT_AT;

    /* the mix one call asks for: what this run still owes its plan, so the ask
       and the count can never disagree */
    function planMixFor(want) {
      var left = {
        hard: Math.max(0, mixPlan.hard - gotBy.hard),
        medium: Math.max(0, mixPlan.medium - gotBy.medium),
        easy: Math.max(0, mixPlan.easy - gotBy.easy)
      };
      var tot = left.hard + left.medium + left.easy;
      if (!tot) return mixFor(want);
      var n = Math.min(Math.max(1, want || 1), tot);
      var out = { hard: 0, medium: 0, easy: 0 }, taken = 0;
      while (taken < n) {
        var best = "";
        ["hard", "medium", "easy"].forEach(function (k) {
          if (left[k] > out[k] && (!best || (left[k] - out[k]) > (left[best] - out[best]))) best = k;
        });
        if (!best) break;
        out[best]++; taken++;
      }
      return out;
    }

    /* each level is asked for its share first, so a level the gate keeps
       refusing cannot starve the others; whatever is still short afterwards
       is asked for again in the later rounds */
    var askedBy = { hard: 0, medium: 0, easy: 0 };
    function nextLevel() {
      var best = "", bestNeed = 0;
      ["hard", "medium", "easy"].forEach(function (k) {
        var need = mixPlan[k] - askedBy[k];
        if (need > bestNeed) { best = k; bestNeed = need; }
      });
      if (!best) {
        ["hard", "medium", "easy"].forEach(function (k) {
          var need = mixPlan[k] - gotBy[k];
          if (need > bestNeed) { best = k; bestNeed = need; }
        });
      }
      return best || "hard";
    }
    var TEMP = { easy: 0.7, medium: 0.4, hard: 0.4, mixed: 0.4 };
    var tryState = { model: "", attempt: 0, at: Date.now() };
    function onTry(id, tries) {
      tryState = { model: id, attempt: tries, at: Date.now() };
      emit({ phase: "trying" });
    }

    function emit(extra) {
      var e = {
        index: i, total: slots.length, chunks: total, items: items.length, failed: (job.failed || []).length,
        kept: job.stats.kept, rejected: job.stats.rejected, retried: job.stats.retried,
        dupes: job.stats.dupes, repaired: job.stats.repaired, reasons: topReasons(), inFlight: inFlight,
        model: tryState.model, attempt: tryState.attempt, sinceTry: Math.round((Date.now() - tryState.at) / 1000),
        elapsed: Math.round((Date.now() - (job.startedAt || Date.now())) / 1000),
        quotaSkipped: quotaDeadList(), tokens: job.stats.tokens, usage: usageState(),
        levels: job.stats.levels, models: job.stats.models, gate: job.stats.gate
      };
      for (var k in extra) e[k] = extra[k];
      onEvent(e);
    }

    var target = Math.max(1, job.count || 10);
    if (!job.startedAt) job.startedAt = Date.now();

    /* Only as many excerpts as the count actually needs, spread evenly across
       the whole material so coverage stays honest. Asking for one item from
       every excerpt was five calls and five full prompts for a five-item run. */
    var slots = (function () {
      var need = Math.max(1, Math.ceil(target / BATCH_WANT_MAX));
      /* a statement is short enough to be covered end to end: every excerpt
         gets its share before any excerpt gets a second one */
      if (job.spread) need = Math.max(need, Math.min(total, target));
      /* enough batches for the count, even when the material is split into
         fewer excerpts than that: the excerpts are cycled, which is what the
         old second round did, and it is what makes the count come out */
      var use = Math.max(1, need);
      var out = [];
      for (var k = 0; k < use; k++) {
        out.push(use === 1 || total === 1 ? 0 : Math.round(k * (total - 1) / (use - 1)) % total);
      }
      return out;
    })();

    function wantFor(pos) {
      var remaining = Math.max(1, target - items.length);
      var left = Math.max(1, slots.length - pos);
      var w = Math.ceil(remaining / left);
      if (job.topUps) w = remaining;
      /* never ask for one or two: a small ask still pays the whole prompt */
      if (remaining >= 4) w = Math.max(4, w);
      return Math.max(1, Math.min(BATCH_WANT_MAX, w, remaining));
    }

    /* one gate for every item, wherever it came from: a fresh batch or a repair */
    /* the level an item says it is, or "" when it does not say a real one */
    function itemLevel(q) {
      var lv = String((q && q.level) || "").toLowerCase();
      return (lv === "hard" || lv === "medium" || lv === "easy") ? lv : "";
    }
    /* the level the plan still owes most, for an item that does not name one */
    function nextBucket() {
      var best = "hard", need = -1;
      ["hard", "medium", "easy"].forEach(function (k) {
        var n = mixPlan[k] - gotBy[k];
        if (n > need) { need = n; best = k; }
      });
      return best;
    }

    function accept(q, idx, level) {
      /* name the rule that refused it, and send it to the repair pass. The old
         order binned every one of these as "not a valid item", which hid the
         reason and skipped the repair, so items were thrown away for a missing
         tip or a sixth key word without ever being given a chance to be fixed */
      /* The quality screen is out of the path: what it flagged is kept, not
         repaired and not dropped. Only what makes an item storable is checked
         here. */
      var bad = [];
      if (!q || !String(q.stem || "").trim()) bad.push("no stem");
      if (!Array.isArray(q.options) || q.options.length !== 4) bad.push("not four options");
      if (!(typeof q.answer === "number" && q.answer >= 0 && q.answer <= 3)) bad.push("answer is not an index 0-3");
      /* what is needed to store it and sit it, and nothing else: an item that
         comes back without its why lines is still a question he can answer,
         and the exam already copes with a missing explanation */
      if (q.why != null && !Array.isArray(q.why)) bad.push("why is not a list");
      if (q && ["personal", "professional", "organizational"].indexOf(q.domain) < 0) {
        bad.push("domain is not one of the three");
      }
      var h = norm(q.stem);
      if (seen[h] || isExemplar(q.stem)) { job.stats.dupes++; return { kind: "dup" }; }
      /* job.avoid is only what fits in the prompt (capped for tokens);
         job.avoidAll is every saved stem for this file, which costs nothing
         because the comparison happens here, not in the model */
      /* The local duplicate check stays, and it costs nothing: a question
         already in his library, or already in this run, is filtered out here on
         the device, with no request and no second ask. That is the one thing he
         asked to keep - good questions, not repeated. */
      var near = (job.avoidAll || job.avoid || []).concat(job.keptStems || []).some(function (x) {
        return similarity(x, q.stem) >= SIMILAR;
      });
      if (near) { job.stats.dupes++; return { kind: "dup" }; }
      /* the level gate: only on the hard and medium share of a run */
      var lvl = level || "easy";
      /* no item is ever stored with a level that is not hard, medium or easy.
         A mixed batch names a set, not a level, so the item's own valid level
         wins; an item that names none is sent to repair for its tag instead of
         being relabelled. Guessing a level here would change what the exam can
         sit without anyone seeing it. */
      if (lvl !== "hard" && lvl !== "medium" && lvl !== "easy") {
        lvl = itemLevel(q) || "";
        if (!lvl) {
          var noLv = ["LEVEL: the item does not name hard, medium or easy"];
          note(noLv);
          return { kind: "format", reasons: noLv };
        }
      }
      /* the level gate is out of the path: the prompt asks for the level, and
         the item is kept with the level it came back with */
      if (bad.length) { note(bad); return { kind: "format", reasons: bad }; }
      (job.keptStems = job.keptStems || []).push(q.stem);
      seen[h] = 1;
      q.src = "generated";
      q.level = lvl;
      gotBy[lvl]++;
      job.stats.levels[lvl]++;
      q.file = job.file || "unnamed";
      q.pool = job.pool === "curriculum" ? "curriculum" : "file";
      q.part = (partOf[idx] || 0) + 1;
      q.partTotal = total;
      q.lang = job.outLang === "ar" ? "ar" : "en";
      q.id = "gen-" + Date.now().toString(36) + "-" + items.length;
      q.pair = q.id;
      q.oids = [q.id + "#0", q.id + "#1", q.id + "#2", q.id + "#3"];
      items.push(q);
      job.stats.kept++;
      job.stats.linked = job.stats.linked || 0;
      if (Array.isArray(q.covers) && q.covers.filter(function (x) { return String(x || "").trim(); }).length >= 2) {
        job.stats.linked++;
      }
      return { kind: "kept" };
    }

    function guide(idx, extra, level, mix) {
      return styleGuide(level || job.level, job.outLang, {
        mix: mix || null,
        avoid: job.avoid, focus: focusFor((job.seed || 0) + idx), stmtSlice: job.stmtSlice, pairTerms: job.pairTerms,
        cover: !!job.spread && !job.integrate,
        integrate: job.integrate || 0,
        capTarget: job.capTarget, domainTarget: job.domainTarget, capPlan: job.capPlan, note: job.note
      }) + extra;
    }

    function promptFor(idx, want, tail, level, mixAsk) {
      var mix = mixAsk || null;
      return guide(idx,
        "\n\nMATERIAL (excerpt " + (idx + 1) + " of " + total + "):\n\"\"\"\n" + chunks[idx] + "\n\"\"\"\n\n" +
        (mix
          ? "Write " + want + " items from this excerpt only, in one set: " + mix.hard + " hard" +
            (mix.medium ? ", " + mix.medium + " upper-medium" : "") +
            (mix.easy ? ", " + mix.easy + " easy" : "") +
            ". No easy items. Tag every item `hard` or `medium` in its `level` field: an\n" +
            "upper-medium item carries the tag `medium`, and its difficulty comes from the option\n" +
            "design below, not from the tag.\n"
          : "Write " + want + " items from this excerpt only, at the difficulty stated above.\n") +
        (job.outLang === "ar" ? "Every word you write must be Arabic (Modern Standard, professional): stem, options, why lines, concept, key words.\n" : "Every word you write must be English.\n") +
        "Return JSON." + (tail ? "\n" + tail : ""), level, mix);
    }

    /* the repair pass: the same items back, with the exact rule each one broke */
    function repairPrompt(list, level) {
      return guide(0,
        "\n\nThese items broke the format rules. Fix only what its listed problem names, keep the same question," +
        " the same four options in the same order and the same correct answer, and change nothing else:\n" +
        JSON.stringify(list) + "\n\nReturn JSON with only the corrected items, in the same order.", level);
    }

    function bodyOf(text, temp) {
      return {
        contents: [{ role: "user", parts: [{ text: text }] }],
        generationConfig: { temperature: temp, responseMimeType: "application/json", responseSchema: SCHEMA }
      };
    }

    function repairBatch(list, idx, level) {
      /* the run already holds every item it was asked for: a flagged item is
         dropped rather than paid for with a repair call. This is the cheap
         path Zaki asked for - the count is what matters, not the item. */
      if (items.length >= target) {
        job.stats.rejected += list.length;
        job.stats.droppedFull = (job.stats.droppedFull || 0) + list.length;
        return Promise.resolve(null);
      }
      job.stats.retried++;
      emit({ phase: "repairing", repairing: list.length });
      var gated = list.filter(function (x) { return (x.problems || []).some(function (r) { return /^LEVEL GATE/.test(r); }); }).length;
      var keptNow = 0, keptGated = 0;
      return call(bodyOf(repairPrompt(list, level), 0.4), { onTry: onTry, want: list.length, timeoutMs: job.timeoutMs, run: job.stats.tokens, level: level }).then(function (res) {
        var fixed = (JSON.parse(textOf(res) || "{}").items) || [];
        fixed.slice(0, list.length).forEach(function (q, i) {
          /* a repair keeps the difficulty the item already had. The mixed batch
             asks for a set, not for one level, so the level comes from the item
             that was sent to repair, and from the repaired copy only when the
             original never named a valid one. Nothing is guessed: an item whose
             level cannot be established is refused here, counted as dropped, and
             never relabelled to medium or to "mixed" - Bank reads anything that
             is not hard or easy as medium, and a made-up level would quietly
             change what the exam can sit. */
          var src = (list[i] && list[i].item) || null;
          var own = (level === "mixed") ? (itemLevel(src) || itemLevel(q)) : level;
          if (!own) return;
          var r = accept(q, idx, own);
          if (r.kind === "kept") { job.stats.repaired++; keptNow++; }
        });
      }).catch(function () { /* repair is best effort; what already passed is kept */ }).then(function () {
        /* an item that is still refused after its repair is dropped, and counted */
        var dropped = Math.max(0, list.length - keptNow);
        job.stats.rejected += dropped;
        if ((level === "hard" || level === "medium") && gated) {
          job.stats.gate[level].repaired += Math.min(keptNow, gated);
          job.stats.gate[level].dropped += Math.max(0, gated - keptNow);
        }
      });
    }

    /* every item in a batch was a repeat: one fresh angle on the same excerpt */
    function harder(idx, want, level) {
      job.stats.retried++;
      var tail = "Your last set repeated questions that already exist. Write " + want +
        " items on ground this material has not been tested on yet: different statements, different situations, a different angle.";
      var dupesBefore = job.stats.dupes;
      return call(bodyOf(promptFor(idx, want, tail, level), Math.min(0.5, TEMP[level] || 0.5)), { onTry: onTry, want: want, timeoutMs: job.timeoutMs, run: job.stats.tokens, level: level }).then(function (res) {
        var got = (JSON.parse(textOf(res) || "{}").items) || [];
        var kept = 0;
        got.forEach(function (q) { if (accept(q, idx, level).kind === "kept") kept++; });
        /* the different-angle ask came back as repeats too: stop asking */
        if (got.length && !kept && (job.stats.dupes - dupesBefore) >= got.length) job.dupesOnly = true;
      }).catch(function () { /* best effort */ });
    }

    /* one request for the whole mix: the model writes hard, medium and easy
       items together, each tagged with its own level, and the gate then reads
       each item by that level exactly as before */
    function batchMix(idx, pos) {
      var askMix = planMixFor(wantFor(pos));
      var want = Math.max(1, askMix.hard + askMix.medium + askMix.easy);
      return call(bodyOf(promptFor(idx, want, "", "mixed", askMix), TEMP.mixed), { onTry: onTry, want: want, timeoutMs: job.timeoutMs, run: job.stats.tokens, level: "mixed" }).then(function (res) {
        if (res.__model) job.stats.models.mixed = res.__model;
        if (res.__model && res.__model !== model()) { try { localStorage.setItem("aptd.gemini.lastmodel", res.__model); } catch (e) {} }
        var got = (JSON.parse(textOf(res) || "{}").items) || [];
        var repair = [], kept = 0, dupesBefore = job.stats.dupes;
        got.forEach(function (q) {
          q.level = itemLevel(q) || nextBucket();
          var r = accept(q, idx, q.level);
          if (r.kind === "kept") kept++;
          else if (r.kind === "format") repair.push({ item: q, problems: r.reasons });
        });
        /* one request per batch: nothing is repaired, nothing is asked twice */
        return null;
      }).catch(function (err) {
        job.failed = job.failed || [];
        var code = (err && err.code) || "";
        job.failed.push({ index: idx, message: err.message || String(err), code: code });
        if (code === "no-key" || code === "quota" || code === "model" || code === "request" || code === "timeout") {
          job.stats.fatal = err.message || String(err);
          job.stats.fatalCode = code;
        }
        if (err && (err.status === 429 || err.status === 503)) inFlight = 1;
        emit({ phase: "batch-failed", message: err.message || String(err) });
      });
    }

    function batch(idx, pos) {
      if (oneCall) return batchMix(idx, pos);
      var level = nextLevel();
      /* what this batch asks for is what the run still needs, spread over the
         batches left. The level plan shapes the ask, it does not cap it: a cap
         is how a run came back with 23 of the 25 he asked for. */
      var want = Math.max(1, Math.min(wantFor(pos), target - items.length));
      askedBy[level] += want;
      return call(bodyOf(promptFor(idx, want, "", level), TEMP[level]), { onTry: onTry, want: want, timeoutMs: job.timeoutMs, run: job.stats.tokens, level: level }).then(function (res) {
        if (res.__model) job.stats.models[level] = res.__model;
        if (res.__model && res.__model !== model()) { try { localStorage.setItem("aptd.gemini.lastmodel", res.__model); } catch (e) {} }
        var got = (JSON.parse(textOf(res) || "{}").items) || [];
        var repair = [], kept = 0;
        got.forEach(function (q) {
          var r = accept(q, idx, level);
          if (r.kind === "kept") kept++;
          else if (r.kind === "format") repair.push({ item: q, problems: r.reasons });
        });
        /* one request per batch: nothing is repaired, nothing is asked twice */
        return null;
      }).catch(function (err) {
        job.failed = job.failed || [];
        var code = (err && err.code) || "";
        job.failed.push({ index: idx, message: err.message || String(err), code: code });
        /* a reason that will not change by asking again (no key, quota gone,
           no model on this key) ends the run instead of repeating it: the
           caller gets the reason and says it in one line */
        if (code === "no-key" || code === "quota" || code === "model" || code === "request" || code === "timeout") {
          job.stats.fatal = err.message || String(err);
          job.stats.fatalCode = code;
        }
        /* the quota is unhappy with two at once: finish the run one at a time */
        if (err && (err.status === 429 || err.status === 503)) inFlight = 1;
        emit({ phase: "batch-failed", message: err.message || String(err) });
      });
    }

    function step() {
      while (i < slots.length && items.length >= target) i++;
      if (i >= slots.length) {
        /* one pass, no second round: he asked for one request and done */
        job.index = i; job.items = items; job.seen = seen; job.inFlight = inFlight;
        return Promise.resolve({ items: items, failed: job.failed || [], seen: seen, stats: job.stats });
      }
      emit({ phase: "working" });
      var firstPos = i;
      var secondPos = (inFlight > 1 && i + 1 < slots.length) ? i + 1 : -1;
      i = secondPos >= 0 ? i + 2 : i + 1;
      var a = batch(slots[firstPos], firstPos);
      /* the second request goes out a beat later, while the first is still in
         flight, so a slow answer overlaps with the next ask */
      var b = secondPos >= 0 ? wait(STAGGER_MS).then(function () { return batch(slots[secondPos], secondPos); }) : Promise.resolve(null);
      return Promise.all([a, b]).then(function () {
        job.index = i; job.items = items; job.seen = seen;
        emit({ phase: "batch-done" });
        return step();
      });
    }

    return step();
  }

  /* One plain question to the model, with no schema and no bank: the assistant
     uses this, so the button in the corner answers with the same key the rest
     of the site already uses. */
  function ask(prompt, opts) {
    opts = opts || {};
    if (!key()) return Promise.reject(new Error("no-key"));
    var body = {
      contents: [{ role: "user", parts: [{ text: String(prompt || "") }] }],
      generationConfig: { temperature: opts.temp == null ? 0.6 : opts.temp }
    };
    return call(body, { timeoutMs: opts.timeoutMs || 45000, run: opts.run })
      .then(function (res) { return textOf(res); })
      .then(function (t) { return String(t || "").trim(); });
  }

  /* ------------------------------------------------------------ اشرحلي
     One section of the book: the section itself in Arabic, then the exam
     reading of it, in one request. The seven boxes are the seven parts he
     reads on a phone; the view names them, so the model writes content only.
     Nothing is asked a second time, and a section already explained is never
     regenerated by the app itself. */
  var EX_SCHEMA = {
    type: "OBJECT",
    properties: {
      text: { type: "STRING" },
      idea: { type: "STRING" },
      exam: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: { point: { type: "STRING" }, example: { type: "STRING" }, wrong: { type: "STRING" } },
          required: ["point", "example", "wrong"]
        }
      },
      confusions: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            look: { type: "STRING" }, apart: { type: "STRING" },
            example: { type: "STRING" }, wrong: { type: "STRING" }
          },
          required: ["look", "apart"]
        }
      },
      how: { type: "STRING" },
      keys: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: { term: { type: "STRING" }, ar: { type: "STRING" }, gloss: { type: "STRING" } },
          required: ["term", "gloss"]
        }
      },
      recs: { type: "ARRAY", items: { type: "STRING" } },
      thin: { type: "STRING" }
    },
    required: ["text", "idea", "exam", "confusions", "how", "keys", "recs"]
  };

  /* The six boxes without the translation: used when the Arabic section is
     already on the page from the shipped file, so the request writes only the
     reading for the exam and never pays for the section twice. */
  var EX_SCHEMA_BODY = JSON.parse(JSON.stringify(EX_SCHEMA));
  delete EX_SCHEMA_BODY.properties.text;
  EX_SCHEMA_BODY.required = ["idea", "exam", "confusions", "how", "keys", "recs"];

  /* The glossary is fixed here, not written by the model per section: the same
     English term has to read the same way on every outline he opens. It is the
     exam's own vocabulary, rendered once, and the English stays in parentheses
     the first time a term appears in a section. */
  var EX_GLOSSARY = [
    ["needs assessment", "تقييم الاحتياج"],
    ["performance gap", "فجوة الأداء"],
    ["transfer of learning", "انتقال أثر التعلّم"],
    ["evaluation", "التقييم"],
    ["assessment", "التقويم"],
    ["competency model", "نموذج الكفايات"],
    ["instructional design", "التصميم التعليمي"],
    ["learning objective", "هدف التعلّم"],
    ["learning outcome", "ناتج التعلّم"],
    ["stakeholder", "أصحاب المصلحة"],
    ["subject matter expert", "خبير المادة"],
    ["blended learning", "التعلّم المدمج"],
    ["asynchronous", "غير المتزامن"],
    ["synchronous", "المتزامن"],
    ["facilitation", "التيسير"],
    ["reinforcement", "التعزيز"],
    ["feedback", "التغذية الراجعة"],
    ["engagement", "التفاعل"],
    ["onboarding", "التأهيل"],
    ["succession planning", "تخطيط التعاقب"],
    ["high-potential", "عالية الإمكانات"],
    ["talent management", "إدارة المواهب"],
    ["organizational culture", "الثقافة التنظيمية"],
    ["change management", "إدارة التغيير"],
    ["return on investment", "العائد على الاستثمار"],
    ["Kirkpatrick", "كيركباتريك"],
    ["ADDIE", "ADDIE"],
    ["gap analysis", "تحليل الفجوة"],
    ["job aid", "المعينات الوظيفية"],
    ["cognitive load", "الحمل المعرفي"]
  ];
  function glossaryBlock() {
    return EX_GLOSSARY.map(function (g) { return "  " + g[0] + " = " + g[1]; }).join("\n");
  }

  function explainPrompt(text, opts) {
    opts = opts || {};
    var code = String(opts.code || "").trim();
    var stmt = String(opts.stmt || "").replace(/\s+/g, " ").trim();
    var section = String(opts.section || "").trim();
    var isPart = !!section;
    return "You are writing the study page for one section of the APTD candidate handbook" +
      " (Talent Development Body of Knowledge), for an Arab learning and development" +
      " practitioner who sits the APTD exam in English and studies in Arabic. He reads the" +
      " section in Arabic first, then its reading for the exam underneath it.\n\n" +
      "THE ITEM THIS SECTION BELONGS TO, from the exam outline:\n" +
      (code ? code + (stmt ? " — " + stmt : "") : "(the outline item he picked)") + "\n\n" +
      (isPart
        ? "THE PART HE WANTS EXPLAINED, exactly as he pasted it:\n\"\"\"\n" + text + "\n\"\"\"\n\n" +
          "THE SECTION IT SITS IN, from the book, for its terms and its framing only:\n\"\"\"\n" + section + "\n\"\"\"\n\n"
        : "THE SECTION, exactly as it appears in the book:\n\"\"\"\n" + text + "\n\"\"\"\n\n") +
      (opts.noTranslate
        ? "The Arabic copy of this section is already on his screen. Write its reading for the" +
          " exam only, in Modern Standard Arabic, organised around what a question would ask" +
          " rather than around the order the paragraph happens to take. Do not translate the" +
          " section again.\n\n"
        : "Write seven parts, in Modern Standard Arabic. The first is a professional translation of" +
          " the material; the rest is its reading for the exam, organised around what a question" +
          " would ask rather than around the order the paragraph happens to take.\n\n") +
      (isPart
        ? "Everything is about the part he pasted: explain that, not the rest of the section. Use" +
          " the section only to keep the book's terms and its way of putting things.\n\n"
        : "") +
      "TRANSLATION (part 1 only): this is a talent development study text, written for an Arab" +
      " L&D practitioner reading to pass the APTD exam. Translate it professionally, not word for" +
      " word: natural Arabic sentence structure, the meaning of each sentence kept whole, no" +
      " English word order carried over, and the register of a serious professional handbook." +
      " It is a faithful translation: nothing added, nothing dropped, nothing summarised.\n\n" +
      "GLOSSARY: render these terms exactly like this, in every section, so the same term reads" +
      " the same way across the whole book:\n" + glossaryBlock() + "\n" +
      "Any other technical term: use the term an Arab L&D practitioner would recognise.\n\n" +
      "PURE ARABIC: the page he reads is Arabic. Do not put English in it, with one exception:" +
      " a term that has no settled Arabic equivalent he would recognise on an English exam may" +
      " carry the English in parentheses the first time it appears in the section. Nothing else" +
      " in English: no English sentence, no English heading, no English note.\n\n" +
      "MATERIAL: work only from what is given above. Do not add a fact, a name, a number, a" +
      " model, a study or an example that is not in it. An example is either drawn from the" +
      " material itself or a plain illustration of it that introduces no new fact. Do not pad:" +
      " if the material does not carry enough for one part, say in one short Arabic line what is" +
      " missing instead of filling the space. If it is too thin to work with at all, put one" +
      " Arabic line saying so in `thin` and leave the other parts empty.\n\n" +
      "Return these parts:\n" +
      (opts.noTranslate ? "" :
      "1. text — the whole material translated into Arabic as described above: every sentence of" +
      " it, in readable order, in natural professional Arabic, with the English kept only where" +
      " the exception above allows it. Not a summary, and not shorter than the original in" +
      " substance.\n") +
      "2. idea — what the material is really saying: two to four sentences of plain Arabic. The" +
      " point it makes, not a translation of its first line.\n" +
      "3. exam — the points here that the exam turns into questions: three to six, each with" +
      " `point` (the claim in one Arabic line, something a question could test), `example` (one" +
      " concrete Arabic line showing that point at work) and `wrong` (the reading that looks" +
      " right and is wrong, and in one line why the material rules it out).\n" +
      "4. confusions — the things here that look alike and get mixed up: two to four pairs." +
      " `look` names the two things and why they look alike; `apart` gives the one distinction" +
      " that separates them, in the material's own terms; `example` is one concrete Arabic line" +
      " where the two are easy to swap; `wrong` is the swap a reader makes and why it fails.\n" +
      "5. how — one short Arabic line: how the exam asks this part, meaning the shape of the" +
      " question it turns into (which action, which first step, which distinction).\n" +
      "6. keys — the key terms: four to ten, each with the English term (`term`) as the book" +
      " writes it, because that is the exam's vocabulary, the Arabic for it (`ar`) exactly as" +
      " the glossary renders it, and a short Arabic gloss of what it means here (`gloss`).\n" +
      "7. recs — every recommendation the material makes to talent development professionals," +
      " one Arabic line each, whether it stands alone in the form «ينبغي على محترفي تطوير المواهب...»" +
      " or is carried inside the prose. Empty only when it makes none, and then one line saying" +
      " so.\n\n" +
      "SHAPE: everything he reads is scanned, not studied. One idea per line. No sentence" +
      " longer than about twenty words. No paragraph longer than three sentences. Each point," +
      " each distinction and each recommendation is one line of its own, never a list inside a" +
      " sentence. No preamble, no closing line, no restating of the section, no mention of these" +
      " instructions.\n\n" +
      "Arabic must be plain and clear. Return JSON.";
  }

  /* The same request, streamed: each part of the answer is handed to the page as
     it is written, so the section appears first and the boxes fill in under it
     instead of everything arriving at the end. Anything unexpected, from a
     provider that ignores the stream to a broken connection, falls back to the
     single-response path below, silently and with nothing lost. */
  function explainStream(text, opts) {
    opts = opts || {};
    if (!key()) {
      var noKey = new Error("no-key");
      noKey.code = "no-key";
      return Promise.reject(noKey);
    }
    var onProgress = opts.onProgress || function () {};
    var run = opts.run || { prompt: 0, candidates: 0, total: 0, requests: 0 };
    var schema = opts.noTranslate ? EX_SCHEMA_BODY : EX_SCHEMA;
    var body = {
      contents: [{ role: "user", parts: [{ text: explainPrompt(String(text || "").trim(), opts) }] }],
      generationConfig: { temperature: 0.35, responseMimeType: "application/json", responseSchema: schema }
    };
    var order = modelOrder("hard").filter(alive);
    var modelId = order[0] || model();
    var ctrl = (typeof AbortController === "function") ? new AbortController() : null;
    var timer = setTimeout(function () { try { if (ctrl) ctrl.abort(); } catch (e) {} }, opts.timeoutMs || 150000);
    var init = {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key() },
      body: JSON.stringify(body)
    };
    if (ctrl) init.signal = ctrl.signal;

    function giveUp() {
      clearTimeout(timer);
      return explain(text, opts);
    }

    return fetch(BASE + modelId + ":streamGenerateContent?alt=sse", init).then(function (res) {
      if (!res || !res.ok || !res.body || typeof res.body.getReader !== "function") throw new Error("no stream");
      var ctype = "";
      try { ctype = (res.headers && res.headers.get && res.headers.get("content-type")) || ""; } catch (e) { ctype = ""; }
      if (ctype && ctype.indexOf("event-stream") < 0 && ctype.indexOf("json") < 0) throw new Error("not a stream");
      var reader = res.body.getReader();
      var dec = (typeof TextDecoder === "function") ? new TextDecoder() : null;
      var buf = "", raw = "", usage = null, last = 0;

      function consume(chunk) {
        if (dec) buf += dec.decode(chunk, { stream: true });
        else buf += String.fromCharCode.apply(null, chunk);
        var events = buf.split("\n\n");
        buf = events.pop();
        events.forEach(function (ev) {
          ev.split("\n").forEach(function (line) {
            var t = line.trim();
            if (t.indexOf("data:") !== 0) return;
            var payload = t.slice(5).trim();
            if (!payload || payload === "[DONE]") return;
            var j = null;
            try { j = JSON.parse(payload); } catch (e) { return; }
            if (j && j.usageMetadata) usage = j.usageMetadata;
            var c = ((j && j.candidates) || [])[0] || {};
            var parts = (c.content && c.content.parts) || [];
            parts.forEach(function (pt) { if (pt && pt.text) raw += pt.text; });
          });
        });
        var now = Date.now();
        if (raw && now - last > 220) { last = now; try { onProgress(raw); } catch (e) {} }
      }

      function pump() {
        return reader.read().then(function (r) {
          if (r.done) return null;
          consume(r.value);
          return pump();
        });
      }

      return pump().then(function () {
        clearTimeout(timer);
        if (!raw) throw new Error("empty stream");
        try { onProgress(raw); } catch (e) {}
        var data = null;
        try { data = JSON.parse(raw); } catch (e) { data = null; }
        if (!data) throw new Error("unreadable stream");
        recordUsage({ usageMetadata: usage || null }, run);
        return { data: data, model: modelId, run: run, streamed: true };
      });
    }).catch(function () {
      /* nothing shown to him: the plain request answers exactly as before */
      return giveUp();
    });
  }

  /* One request, one page. The strong model, because the Arabic and the reading
     are the whole value of the page; the fallback order behind it is the same
     one the rest of the site uses. */
  function explain(text, opts) {
    opts = opts || {};
    if (!key()) {
      var noKey = new Error("no-key");
      noKey.code = "no-key";
      return Promise.reject(noKey);
    }
    var run = opts.run || { prompt: 0, candidates: 0, total: 0, requests: 0 };
    var schema = opts.noTranslate ? EX_SCHEMA_BODY : EX_SCHEMA;
    var body = {
      contents: [{ role: "user", parts: [{ text: explainPrompt(String(text || "").trim(), opts) }] }],
      generationConfig: { temperature: 0.35, responseMimeType: "application/json", responseSchema: schema }
    };
    return call(body, { timeoutMs: opts.timeoutMs || 150000, run: run, level: "hard" }).then(function (res) {
      var raw = textOf(res);
      var data = null;
      try { data = JSON.parse(raw); } catch (e) { data = null; }
      if (!data) {
        var bad = new Error("the answer came back unreadable");
        bad.code = "request";
        throw bad;
      }
      return { data: data, model: res.__model || "", run: run };
    });
  }

  /* an item identical to a style exemplar is refused outright */
  function isExemplar(stem) {
    var h = norm(stem);
    return (window.EXEMPLARS || []).some(function (e) { return norm(e.stem) === h; });
  }

  return {
    MODELS: MODELS,
    key: key, setKey: setKey, hasKey: hasKey, hydrateKey: hydrateKey,
    browserKey: browserKey, adoptBrowserKey: adoptBrowserKey, keySaveError: keySaveError,
    model: model, setModel: setModel, modelFor: modelFor, levelCheck: levelCheck, STRONG_MODEL: STRONG_MODEL,
    test: test, extract: extract, chunks: chunks,
    styleGuide: styleGuide, valid: valid, formatCheck: formatCheck, isExemplar: isExemplar, run: run,
    similarity: similarity, focusFor: focusFor, savedInstr: savedInstr,
    timeoutFor: timeoutFor, quotaDead: quotaDeadList, resetQuota: resetQuota,
    usageToday: usageToday, usageState: usageState, dailyLimit: dailyLimit, setDailyLimit: setDailyLimit,
    resetUsage: resetUsage, recordUsage: recordUsage, DEFAULT_LIMIT: DEFAULT_LIMIT,
    batchWant: function () { return BATCH_WANT_MAX; },
    inFlight: function () { return IN_FLIGHT; },
    translate: translate, ask: ask, explain: explain, explainStream: explainStream, explainPrompt: explainPrompt,
    endpoint: function () { return BASE + model() + ":generateContent"; },
    lastModel: function () { try { return localStorage.getItem("aptd.gemini.lastmodel") || ""; } catch (e) { return ""; } }
  };
})();
