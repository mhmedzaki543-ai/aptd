/* ==========================================================================
   APTD Prep — exam engine (pure functions, no DOM)
   ========================================================================== */
window.Engine = (function () {

  var DOMAINS = [
    { id: "personal",       weight: 20, color: "d1", caps: ["1.1", "1.2", "1.3", "1.4", "1.5", "1.6"] },
    { id: "professional",   weight: 50, color: "d2", caps: ["2.1", "2.2", "2.3", "2.4", "2.5", "2.6", "2.7", "2.8"] },
    { id: "organizational", weight: 30, color: "d3", caps: ["3.1", "3.2", "3.3", "3.4", "3.5", "3.6", "3.7", "3.8"] }
  ];

  var CAP_DOMAIN = {};
  DOMAINS.forEach(function (d) { d.caps.forEach(function (c) { CAP_DOMAIN[c] = d.id; }); });

  var ALL_CAPS = DOMAINS.reduce(function (a, d) { return a.concat(d.caps); }, []);

  function domainOf(cap) { return CAP_DOMAIN[cap] || "professional"; }
  function domainMeta(id) {
    for (var i = 0; i < DOMAINS.length; i++) if (DOMAINS[i].id === id) return DOMAINS[i];
    return DOMAINS[0];
  }
  function capName(cap) { return t("cap." + cap); }
  function domainName(id) { return t("domain." + id); }
  function domainColor(id) { return domainMeta(id).color; }

  function fmtClock(sec) {
    sec = Math.max(0, Math.round(sec));
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    function p(n) { return n < 10 ? "0" + n : "" + n; }
    return h > 0 ? h + ":" + p(m) + ":" + p(s) : p(m) + ":" + p(s);
  }

  function shuffle(arr) {
    var a = arr.slice(), i, j, tmp;
    for (i = a.length - 1; i > 0; i--) {
      j = Math.floor(Math.random() * (i + 1));
      tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }

  /* Shuffle the four options of one question, keeping answer and rationales aligned. */
  function shuffled(q) {
    var idx = [0, 1, 2, 3];
    idx = shuffle(idx);
    var out = {
      id: q.id, pair: q.pair || q.id, lang: q.lang, domain: q.domain || domainOf(q.cap), cap: q.cap,
      stem: q.stem, ref: q.ref || "", page: q.page == null ? null : q.page, src: q.src || "sample",
      stmt: q.stmt || null,
      keys: q.keys || null,
      concept: q.concept || null,
      dco: q.dco || (window.TAXONOMY && q.stmt ? TAXONOMY.letter(q.stmt) : null),
      options: [], why: [], answer: 0
    };
    idx.forEach(function (src, pos) {
      out.options.push(q.options[src]);
      out.why.push((q.why && q.why[src]) || "");
      if (src === q.answer) out.answer = pos;
    });
    return out;
  }

  function matchesLang(q, lang) { return lang === "mixed" ? true : q.lang === lang; }

  /* Build an exam that respects the 20/50/30 blueprint over the chosen domains. */
  function buildExam(bank, opts) {
    var pool = bank.filter(function (q) {
      return q && q.options && q.options.length === 4 &&
        matchesLang(q, opts.lang) &&
        opts.domains.indexOf(q.domain || domainOf(q.cap)) > -1 &&
        opts.caps.indexOf(q.cap) > -1;
    });

    var byDomain = {};
    pool.forEach(function (q) {
      var d = q.domain || domainOf(q.cap);
      (byDomain[d] = byDomain[d] || []).push(q);
    });

    var wanted = Math.max(1, opts.count);
    var active = DOMAINS.filter(function (d) { return opts.domains.indexOf(d.id) > -1; });
    var totalW = active.reduce(function (s, d) { return s + d.weight; }, 0) || 1;

    /* proportional allocation */
    var alloc = active.map(function (d) {
      return { d: d, n: Math.floor(wanted * d.weight / totalW), pool: shuffle(byDomain[d.id] || []) };
    });

    /* give the leftover to the biggest domains first */
    var assigned = alloc.reduce(function (s, a) { return s + a.n; }, 0);
    var rest = wanted - assigned;
    alloc.sort(function (a, b) { return b.d.weight - a.d.weight; });
    for (var i = 0; rest > 0 && i < alloc.length; i++) { alloc[i].n++; rest--; }

    var picked = [];
    alloc.forEach(function (a) {
      picked = picked.concat(a.pool.slice(0, Math.min(a.n, a.pool.length)));
    });

    /* top up from anything left over if a domain ran short */
    if (picked.length < wanted) {
      var taken = {};
      picked.forEach(function (q) { taken[q.id] = 1; });
      var spare = shuffle(pool.filter(function (q) { return !taken[q.id]; }));
      picked = picked.concat(spare.slice(0, wanted - picked.length));
    }

    var questions = shuffle(picked).map(shuffled);
    return { questions: questions, available: pool.length };
  }

  function score(exam, answers) {
    var now = Date.now();
    var res = {
      id: "r" + now.toString(36) + Math.random().toString(36).slice(2, 6),
      startedAt: exam.startedAt, finishedAt: now,
      usedSec: Math.min(exam.durationSec, Math.round((now - exam.startedAt) / 1000)),
      totalSec: exam.durationSec,
      mode: exam.mode, lang: exam.lang, domains: exam.domains, caps: exam.caps, mock: !!exam.mock,
      total: exam.questions.length, correct: 0, unanswered: 0,
      byDomain: {}, byCap: {}, answers: []
    };
    DOMAINS.forEach(function (d) { res.byDomain[d.id] = { t: 0, c: 0 }; });

    exam.questions.forEach(function (q, i) {
      var chosen = (answers[i] == null) ? null : answers[i];
      var ok = chosen === q.answer;
      if (chosen == null) res.unanswered++;
      if (ok) res.correct++;
      var d = q.domain || domainOf(q.cap);
      res.byDomain[d].t++;
      if (ok) res.byDomain[d].c++;
      var c = res.byCap[q.cap] || (res.byCap[q.cap] = { t: 0, c: 0 });
      c.t++; if (ok) c.c++;
      res.answers.push({
        qid: q.id, pair: q.pair, lang: q.lang, cap: q.cap, domain: d,
        ref: q.ref, page: q.page, stmt: q.stmt || null, keys: q.keys || null, concept: q.concept || null, dco: q.dco || (window.TAXONOMY && q.stmt ? TAXONOMY.letter(q.stmt) : null),
        chosen: chosen, correct: q.answer, ok: ok,
        /* the option order this person actually saw, so the review stays accurate */
        stem: q.stem, opts: q.options, whys: q.why
      });
    });
    res.pct = res.total ? Math.round(res.correct / res.total * 100) : 0;
    res.scaled = Math.round(200 + (res.pct / 100) * 600);
    return res;
  }

  /* Aggregate every wrong answer across a person's exams into study priorities. */
  function recommendations(results) {
    var byCap = {};
    var byStmt = {};
    var overall = { t: 0, c: 0 };

    results.forEach(function (r) {
      (r.answers || []).forEach(function (a) {
        var row = byCap[a.cap] || (byCap[a.cap] = { cap: a.cap, seen: 0, wrong: 0, refs: {}, pages: {}, domains: {} });
        row.seen++;
        overall.t++;
        if (a.ok) { overall.c++; }
        else {
          row.wrong++;
          if (a.ref) row.refs[a.ref] = (row.refs[a.ref] || 0) + 1;
          if (a.page != null) row.pages[a.page] = (row.pages[a.page] || 0) + 1;
        }
        row.domains[a.domain || domainOf(a.cap)] = 1;

        if (a.stmt) {
          var st = byStmt[a.stmt] || (byStmt[a.stmt] = { code: a.stmt, seen: 0, wrong: 0, refs: {}, pages: {} });
          st.seen++;
          if (!a.ok) {
            st.wrong++;
            if (a.ref) st.refs[a.ref] = (st.refs[a.ref] || 0) + 1;
            if (a.page != null) st.pages[a.page] = (st.pages[a.page] || 0) + 1;
          }
        }
      });
    });

    var list = Object.keys(byCap).map(function (k) {
      var r = byCap[k];
      r.acc = r.seen ? Math.round((r.seen - r.wrong) / r.seen * 100) : 0;
      r.topRef = topKey(r.refs);
      r.topPage = topKey(r.pages);
      r.domain = domainOf(r.cap);
      r.sev = (r.wrong >= 2 && r.acc < 50) ? 1 : (r.wrong >= 2 ? 2 : 3);
      /* the numbered statements under this area that were missed */
      r.stmts = Object.keys(byStmt).filter(function (c) {
        return c.split(".").slice(0, 2).join(".") === r.cap && byStmt[c].wrong > 0;
      }).map(function (c) {
        var x = byStmt[c];
        x.acc = x.seen ? Math.round((x.seen - x.wrong) / x.seen * 100) : 0;
        x.topRef = topKey(x.refs);
        return x;
      }).sort(function (a, b) { return b.wrong - a.wrong; });
      return r;
    }).filter(function (r) { return r.wrong > 0; });

    /* a weakness in the 50% domain outranks one in the 20% domain */
    list.forEach(function (r) { r.weight = domainMeta(r.domain).weight; r.impact = r.wrong * r.weight; });
    list.sort(function (a, b) {
      if (b.impact !== a.impact) return b.impact - a.impact;
      if (a.acc !== b.acc) return a.acc - b.acc;
      return a.cap < b.cap ? -1 : 1;
    });

    return {
      priorities: list,
      statements: Object.keys(byStmt).map(function (k) {
        var x = byStmt[k];
        x.acc = x.seen ? Math.round((x.seen - x.wrong) / x.seen * 100) : 0;
        return x;
      }).sort(function (a, b) { return b.wrong - a.wrong; }),
      caps: Object.keys(byCap).map(function (k) {
        var r = byCap[k];
        r.acc = r.seen ? Math.round((r.seen - r.wrong) / r.seen * 100) : 0;
        r.domain = domainOf(r.cap);
        return r;
      }).sort(function (a, b) { return a.acc - b.acc || b.seen - a.seen; }),
      overall: { t: overall.t, c: overall.c, acc: overall.t ? Math.round(overall.c / overall.t * 100) : 0 }
    };
  }

  /* How much of the 44-statement outline the person has actually been tested on. */
  function coverage(results) {
    var seen = {};
    (results || []).forEach(function (r) {
      (r.answers || []).forEach(function (a) { if (a.stmt) seen[a.stmt] = true; });
    });
    var all = (window.TAXONOMY && window.TAXONOMY.statements) || [];
    var tested = all.filter(function (x) { return seen[x.code]; }).map(function (x) { return x.code; });
    var untouched = all.filter(function (x) { return !seen[x.code]; }).map(function (x) { return x.code; });
    return { tested: tested, untouched: untouched, total: all.length,
             pct: all.length ? Math.round(tested.length / all.length * 100) : 0 };
  }

  function topKey(obj) {
    var best = null, n = -1;
    Object.keys(obj).forEach(function (k) { if (obj[k] > n) { n = obj[k]; best = k; } });
    return best;
  }

  return {
    DOMAINS: DOMAINS, ALL_CAPS: ALL_CAPS,
    domainOf: domainOf, domainMeta: domainMeta, domainName: domainName, domainColor: domainColor,
    capName: capName, fmtClock: fmtClock, shuffle: shuffle, shuffled: shuffled,
    buildExam: buildExam, score: score, recommendations: recommendations, coverage: coverage
  };
})();
