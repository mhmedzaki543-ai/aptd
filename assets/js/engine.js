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

  /* Stable id for each option, so the same choice can be found again after the
     language of the question changes. An item may ship its own `oids`; when it
     does not, the order in the file is the canonical order and both language
     variants must list their options in that same order. */
  function canonicalOids(q) {
    if (q && q.oids && q.oids.length === 4) return q.oids.slice();
    var base = ((q && (q.pair || q.id)) || "q") + "#";
    return [0, 1, 2, 3].map(function (i) { return base + i; });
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
      options: [], why: [], oids: [], answer: 0,
      sourceId: q.sourceId || null, sourceName: q.sourceName || null
    };
    var canon = canonicalOids(q);
    idx.forEach(function (src, pos) {
      out.options.push(q.options[src]);
      out.why.push((q.why && q.why[src]) || "");
      out.oids.push(canon[src]);
      if (src === q.answer) out.answer = pos;
    });
    return out;
  }

  /* Every variant of every item, keyed by pair id and language. */
  function variantMap(bank) {
    var m = {};
    (bank || []).forEach(function (q) {
      if (!q || !q.options) return;
      var k = q.pair || q.id;
      if (!k) return;
      var row = m[k] || (m[k] = {});
      if (q.lang) row[q.lang] = q;
      /* a language this item was translated into earlier counts as a variant,
         so flipping the whole site back and forth never pays for it twice */
      var vs = q.versions || {};
      for (var l in vs) {
        if (!vs[l] || !vs[l].stem || row[l]) continue;
        row[l] = {
          id: q.id, pair: k, lang: l, domain: q.domain, cap: q.cap, stmt: q.stmt, ref: q.ref,
          stem: vs[l].stem, options: (vs[l].options || []).slice(), why: (vs[l].why || []).slice(),
          concept: vs[l].concept, keys: vs[l].keys || null, tip: vs[l].tip,
          oids: canonicalOids(q), answer: q.answer, src: q.src
        };
      }
    });
    return m;
  }

  /* Re-label one question into another language WITHOUT touching the order the
     learner is looking at: each visible option keeps its slot and only its text
     changes, matched by option id. So the chosen answer, the flags and the
     checked state all stay valid, and ABCD never jump around. */
  function relabel(q, other) {
    var canon = canonicalOids(other);
    var slots = (q.oids && q.oids.length === 4 ? q.oids : canonicalOids(q)).map(function (oid) {
      return canon.indexOf(oid);
    });
    if (slots.some(function (i) { return i < 0; })) return null;   /* ids disagree: do not guess */
    var out = {};
    for (var k in q) if (Object.prototype.hasOwnProperty.call(q, k)) out[k] = q[k];
    out.id = other.id;
    out.lang = other.lang;
    out.stem = other.stem;
    out.options = slots.map(function (i) { return other.options[i]; });
    out.why = slots.map(function (i) { return (other.why && other.why[i]) || ""; });
    out.concept = other.concept || q.concept;
    out.keys = other.keys || null;
    out.stmt = other.stmt || q.stmt;
    out.ref = other.ref || q.ref;
    out.page = other.page == null ? null : other.page;
    out.answer = slots.indexOf(other.answer);
    if (out.answer < 0) return null;
    out.noVariant = false;
    out.wantLang = null;
    return out;
  }

  /* Switch a whole exam into one language. Returns the questions with no
     counterpart so the screen can say so instead of showing a silent fallback. */
  function setExamLang(exam, lang, bank) {
    if (!exam || !exam.questions) return [];
    var vm = variantMap(bank);
    var missing = [];
    exam.questions = exam.questions.map(function (q) {
      var other = (vm[q.pair] || {})[lang];
      if (!other) {
        var keep = {};
        for (var k in q) if (Object.prototype.hasOwnProperty.call(q, k)) keep[k] = q[k];
        keep.noVariant = true;
        keep.wantLang = lang;
        missing.push(q.pair || q.id);
        return keep;
      }
      var r = relabel(q, other);
      if (!r) {
        var keep2 = {};
        for (var k2 in q) if (Object.prototype.hasOwnProperty.call(q, k2)) keep2[k2] = q[k2];
        keep2.noVariant = true;
        keep2.wantLang = lang;
        missing.push(q.pair || q.id);
        return keep2;
      }
      return r;
    });
    exam.lang = lang;
    return missing;
  }

  function matchesLang(q, lang) { return lang === "mixed" ? true : q.lang === lang; }

  /* Build an exam that respects the 20/50/30 blueprint over the chosen domains. */
  function buildExam(bank, opts) {
    /* A real exam may only use questions that came from a source the person
       uploaded. The 48 sample items are a preview: they are only allowed when
       the caller explicitly asks for them (demo / preview mode). */
    var pool = bank.filter(function (q) {
      if (!q || !q.options || q.options.length !== 4) return false;
      if (!opts.allowSample && q.src === "sample") return false;
      return matchesLang(q, opts.lang) &&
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

  /* The plan for a whole-curriculum exam: the handbook's own domain weights
     (personal 20, professional 50, organizational 30), and inside each domain
     an even spread across its areas, because the outline gives percentages
     only at domain level. Every count is an integer and the plan sums exactly
     to the number asked for. */
  function planFor(count, coverage) {
    var wanted = Math.max(1, Math.min(1000, parseInt(count, 10) || 10));
    /* the blueprint only applies to what the material actually covers: a file
       holding one domain's parts is not asked for the other two */
    var cov = coverage || {};
    var present = cov.domains || [];
    var use = DOMAINS.filter(function (d) { return !present.length || present.indexOf(d.id) >= 0; });
    if (!use.length) use = DOMAINS.slice();
    var totalW = use.reduce(function (s, d) { return s + d.weight; }, 0) || 1;
    var plan = use.map(function (d) {
      var caps = (cov.caps && cov.caps.length)
        ? d.caps.filter(function (c) { return cov.caps.indexOf(c) >= 0; })
        : [];
      return { domain: d.id, weight: d.weight, n: Math.floor(wanted * d.weight / totalW), caps: caps.length ? caps : d.caps.slice() };
    });
    var assigned = plan.reduce(function (s, a) { return s + a.n; }, 0);
    var rest = wanted - assigned;
    plan.slice().sort(function (a, b) { return b.weight - a.weight; }).forEach(function (a) {
      if (rest <= 0) return;
      a.n++; rest--;
    });
    plan.forEach(function (a) {
      var per = Math.floor(a.n / a.caps.length), rem = a.n % a.caps.length;
      a.perCap = a.caps.map(function (c, i) { return { cap: c, n: per + (i < rem ? 1 : 0) }; });
    });
    return plan;
  }

  /* which areas and domains the uploaded text covers, read from the statement
     codes in it (2.1, 3.2.4, ...). An empty result means the whole blueprint. */
  function coverageOf(text) {
    var body = String(text || "");
    var caps = {}, m;
    var re = /\b([1-3])\.(\d{1,2})(?:\.\d{1,2})?\b/g;
    while ((m = re.exec(body))) {
      var cap = m[1] + "." + m[2];
      if (CAP_DOMAIN[cap]) caps[cap] = 1;
    }
    var found = Object.keys(caps).sort();
    var domains = DOMAINS.filter(function (d) {
      return d.caps.some(function (c) { return caps[c]; });
    }).map(function (d) { return d.id; });
    return { caps: found, domains: domains };
  }

  /* the same plan as a flat list of {cap, domain, n} targets, zeros dropped */
  function planTargets(count, coverage) {
    var out = [];
    planFor(count, coverage).forEach(function (d) {
      d.perCap.forEach(function (c) {
        if (c.n > 0) out.push({ cap: c.cap, domain: d.domain, n: c.n });
      });
    });
    return out;
  }

  function score(exam, answers) {
    var now = Date.now();
    var res = {
      id: "r" + now.toString(36) + Math.random().toString(36).slice(2, 6),
      startedAt: exam.startedAt, finishedAt: now,
      /* the time actually used: with no limit there is nothing to clamp to */
      usedSec: Math.max(0, (exam.durationSec > 0
        ? Math.min(exam.durationSec, Math.round((now - exam.startedAt) / 1000))
        : Math.round((now - exam.startedAt) / 1000))),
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
        sourceId: q.sourceId || null, sourceName: q.sourceName || null,
        file: q.file || q.sourceName || null, part: q.part || null, partTotal: q.partTotal || null,
        ref: q.ref, page: q.page, stmt: q.stmt || null, keys: q.keys || null, tip: q.tip || null, concept: q.concept || null, dco: q.dco || (window.TAXONOMY && q.stmt ? TAXONOMY.letter(q.stmt) : null),
        chosen: chosen, correct: q.answer, ok: ok,
        /* the option order this person actually saw, so the review stays accurate */
        stem: q.stem, opts: q.options, whys: q.why, oids: q.oids || null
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
    canonicalOids: canonicalOids, variantMap: variantMap, relabel: relabel, setExamLang: setExamLang,
    buildExam: buildExam, score: score, planFor: planFor, planTargets: planTargets, coverageOf: coverageOf, recommendations: recommendations, coverage: coverage
  };
})();
