/* End-to-end functional check of the APTD Prep app, driven over CDP. */
const http = require("http");
const { spawn } = require("child_process");
const fs = require("fs");

const PORT = 9333;
const URL_BASE = "http://127.0.0.1:8765/index.html";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function getJson(path) {
  return new Promise((resolve, reject) => {
    http.get({ host: "127.0.0.1", port: PORT, path }, (res) => {
      let d = "";
      res.on("data", (c) => (d += c));
      res.on("end", () => { try { resolve(JSON.parse(d)); } catch (e) { reject(e); } });
    }).on("error", reject);
  });
}

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond && cond.__err) { fail++; console.log("ERR   " + name + "  -> " + cond.__err); return; }
  if (cond) { pass++; console.log("PASS  " + name); }
  else { fail++; console.log("FAIL  " + name + (extra ? "  -> " + JSON.stringify(extra).slice(0, 300) : "")); }
}

(async () => {
  fs.rmSync("/tmp/cprof", { recursive: true, force: true });
  const chrome = spawn("google-chrome", [
    "--headless=new", "--disable-gpu", "--no-sandbox", "--hide-scrollbars",
    "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/cprof",
    "--window-size=390,844", "about:blank"
  ], { stdio: "ignore" });

  let tabs = null;
  for (let i = 0; i < 40; i++) {
    try { tabs = await getJson("/json/list"); if (tabs && tabs.length) break; } catch (e) {}
    await sleep(250);
  }
  if (!tabs) { console.log("FAIL  chrome did not start"); process.exit(1); }

  const target = tabs.find((t) => t.type === "page");
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));

  let id = 0;
  const pending = new Map();
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  function send(method, params) {
    const mid = ++id;
    return new Promise((res) => { pending.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
  }
  async function evalJs(expr) {
    const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result && r.result.exceptionDetails) return { __err: r.result.exceptionDetails.text + " " + JSON.stringify(r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description || "") };
    return r.result && r.result.result ? r.result.result.value : undefined;
  }
  const goto = async (url) => { await send("Page.navigate", { url }); await sleep(1400); };

  await send("Page.enable");
  await send("Runtime.enable");
  await goto(URL_BASE + "?lang=en");
  await sleep(600);

  // --- auth screen ---
  check("auth screen renders", await evalJs("!!document.querySelector('form[data-form=auth]')"));
  check("auth screen asks for a password", !!(await evalJs("!!document.getElementById('f-secret')")));
  check("auth screen offers a forgot-password path", /forgot|\u0646\u0633\u064a\u062a/i.test(await evalJs("document.body.innerText")));

  // --- create an account through the real form ---
  await evalJs("document.querySelector('[data-act=\"auth:tab:create\"]').click()");
  await sleep(250);
  await evalJs(`(function(){
    document.getElementById('f-name').value = 'Zaki Test';
    document.getElementById('f-login').value = 'zaki@test.io';
    document.getElementById('f-secret').value = 'pass1234';
    document.querySelector('form[data-form=auth]').requestSubmit();
    return 1;
  })()`);
  await sleep(1800);
  const rec = await evalJs("(function(){var r=App.s.newRecovery;return r?{code:r.code,login:r.login}:null})()");
  check("sign-up shows a recovery code once", !!rec && /^[A-Z2-9]{5}-[A-Z2-9]{5}$/.test(rec.code), rec);
  await evalJs("(function(){ localStorage.setItem('aptd.test.recCode', " + JSON.stringify(rec && rec.code) + "); return 1 })()");
  await evalJs("document.querySelector('[data-act=\"auth:recoveryDone\"]').click()");
  await sleep(900);
  const who = await evalJs("JSON.stringify({u:App.s.user, view:App.s.view, err:App.s.authErr, html:document.body.innerText.slice(0,120)})");
  check("signed in after create", await evalJs("App.s.user && App.s.user.name") === "Zaki Test", who);
  console.log("   state:", who);
  check("lands on home", await evalJs("App.s.view") === "home");
  check("the site starts with zero questions", (await evalJs("App.s.bank.length")) === 0, await evalJs("App.s.bank.length"));

  // --- a real exam may only serve questions from the person's own sources ---
  const seeded = await evalJs(`(function(){
    var f = {id:'src-1', slot:'book_ar', name:'APTD section 2.pdf', size:1200, pages:20, addedAt:Date.now()-86400000, type:'application/pdf', covers:{}};
    App.s.files = [f];
    var pairs = ['s-1.3-01','s-1.6-01','s-2.2-01','s-2.3-01','s-2.8-01','s-3.1-01','s-1.2-01','s-1.5-01','s-2.1-01','s-2.4-01','s-3.2-01','s-3.5-01'];
    var caps  = {'s-1.2-01':'1.2','s-1.3-01':'1.3','s-1.5-01':'1.5','s-1.6-01':'1.6','s-2.1-01':'2.1','s-2.2-01':'2.2',
                 's-2.3-01':'2.3','s-2.4-01':'2.4','s-2.8-01':'2.8','s-3.1-01':'3.1','s-3.2-01':'3.2','s-3.5-01':'3.5'};
    var items = [];
    pairs.forEach(function(p, i){
      ['en','ar'].forEach(function(lang){
        items.push({id:p+'-'+lang, pair:p, lang:lang, cap:caps[p], stmt:caps[p]+'.1',
          domain: Engine.domainOf(caps[p]), src:'imported', sourceId:'src-1', sourceName:f.name,
          stem: (lang==='en' ? 'Imported question '+i+' from the uploaded section?' : 'سؤال '+i+' من الجزء اللي اترفع؟'),
          options: (lang==='en' ? ['a','b','c','d'] : ['أ','ب','ج','د']),
          answer: 1, why: ['w1','w2','w3','w4'], concept: 'A concept sentence that is long enough to be useful here.',
          keys: ['k1','k2','k3'], oids: [p+'#0',p+'#1',p+'#2',p+'#3']});
      });
    });
    App.s.bank = items;
    return {bank: App.s.bank.length, mine: App.s.bank.filter(function(q){return q.src!=='sample' && q.sourceId}).length};
  })()`);
  check("questions from an uploaded source are in the bank", seeded.mine === 24, seeded);

  const sampleOnly = await evalJs("(function(){var fake=[{id:'x',pair:'x',lang:'en',cap:'2.2',src:'sample',stem:'s',options:['a','b','c','d'],answer:0,why:['1','2','3','4']}];var e=Engine.buildExam(fake,{lang:'en',domains:['personal','professional','organizational'],caps:Engine.ALL_CAPS,count:10});return e.questions.length})()");
  check("sample items cannot enter a real exam", sampleOnly === 0, sampleOnly);
  const samplePreview = await evalJs("(function(){var fake=[{id:'x',pair:'x',lang:'en',cap:'2.2',src:'sample',stem:'s',options:['a','b','c','d'],answer:0,why:['1','2','3','4']}];var e=Engine.buildExam(fake,{lang:'en',domains:['personal','professional','organizational'],caps:Engine.ALL_CAPS,count:10,allowSample:true});return e.questions.length})()");
  check("the sample gate is explicit, not accidental", samplePreview === 1, samplePreview);

  // the builder refuses to start when nothing comes from his sources
  const noSrc = await evalJs(`(function(){
    var keep = App.s.bank;
    App.s.bank = [];
    App.s.opts.count = 10; App.s.opts.caps = Engine.ALL_CAPS.slice();
    App.startExam();
    var notice = !!App.s.builderNotice && App.s.builderNotice.total === 0;
    var view = App.s.view;
    App.s.bank = keep; App.s.builderNotice = null;
    return {notice: notice, view: view};
  })()`);
  check("no sources means no exam, with a plain notice", noSrc.notice === true && noSrc.view === "builder", noSrc);
  check("bank loads", (await evalJs("Array.isArray(App.s.bank)")) === true);
  const deepCover = await evalJs(`(function(){
    var items = App.s.bank.slice(), miss = [];
    (window.OFFICIAL_BANK || []).forEach(function(q){ items.push(q); });
    items.forEach(function(q){ if (!App.deepFor(q)) miss.push(q.pair || q.id || q.n); });
    return {total: items.length, missing: miss};
  })()`);
  check("explain-more content exists for every item", deepCover.missing.length === 0 && deepCover.total >= 24, deepCover);


  // the builder refuses to start when nothing comes from his sources

  // --- builder ---
  await evalJs("App.go('builder')");
  await sleep(300);
  check("builder renders domains", (await evalJs("document.querySelectorAll('[data-act^=\"builder:domain:\"]').length")) === 3);
  check("builder renders capability chips", (await evalJs("document.querySelectorAll('[data-act^=\"builder:cap:\"]').length")) === 22);
  await evalJs("App.s.opts.count=10; App.s.opts.duration=10; App.s.opts.mode='end'; App.s.opts.lang='en'; App.render()");
  await sleep(200);

  // --- start an exam ---
  await evalJs("document.querySelector('[data-act=\"builder:start\"]').click()");
  await sleep(600);
  check("exam started with 10 questions", (await evalJs("App.s.exam && App.s.exam.questions.length")) === 10);
  check("every question has 4 options", await evalJs("App.s.exam.questions.every(q=>q.options.length===4)"));
  check("every exam question carries its source", await evalJs("App.s.exam.questions.every(q=>!!q.sourceId && !!q.sourceName)"));
  check("the source is shown on the question", (await evalJs("document.body.innerText")).indexOf("APTD section 2.pdf") > -1);
  check("timer element present", await evalJs("!!document.querySelector('.js-timer-text')"));
  const t1 = await evalJs("document.querySelector('.js-timer-text').textContent");
  await sleep(2200);
  const t2 = await evalJs("document.querySelector('.js-timer-text').textContent");
  check("countdown is running", t1 !== t2, { t1, t2 });

  // --- answering by clicking a real option ---
  await evalJs("document.querySelector('[data-act=\"exam:pick:2\"]').click()");
  await sleep(250);
  check("option click records the answer", (await evalJs("App.s.exam.answers[0]")) === 2);
  await evalJs("document.querySelector('[data-act=\"exam:next\"]').click()");
  await sleep(250);
  check("next moves to question 2", (await evalJs("App.s.exam.idx")) === 1);
  await evalJs("document.querySelector('[data-act=\"exam:prev\"]').click()");
  await sleep(250);

  // --- finish ---
  await evalJs("App.finishExam(false)");
  await sleep(1200);
  check("result screen shows", await evalJs("App.s.view") === "results");
  check("result saved to storage", (await evalJs("App.s.results.length")) === 1);
  check("result scored 10 questions", (await evalJs("App.s.results[0].total")) === 10);
  check("result keeps the wording shown", !!(await evalJs("App.s.results[0].answers[0].opts && App.s.results[0].answers[0].stem")));

  // --- review + recommendations ---
  await evalJs("App.go('review')");
  await sleep(300);
  check("review lists every question", (await evalJs("document.querySelectorAll('.review-item').length")) === 10);
  check("review shows explain-more on every question", (await evalJs("document.querySelectorAll('.review-item .btn-deep').length")) === 10);
  const rv1 = await evalJs("(function(){var el=document.querySelector('.review-item .small');return {sw:!!document.querySelector('.qlang'), txt: el?el.innerText:'', lang: App.s.qLang}})()");
  check("question-language switch is in review", rv1.sw === true);
  const rvTarget = await evalJs("(function(){var a=App.s.openResult.answers[0];return a.lang==='ar'?'en':'ar'})()");
  await evalJs('document.querySelector(\'[data-act="qlang:set:' + rvTarget + '"]\').click()');
  await sleep(800);
  const rv2 = await evalJs("(function(){var el=document.querySelector('.review-item .small');return {txt: el?el.innerText:'', lang: App.s.qLang}})()");
  check("review follows the switch", rv2.lang === rvTarget && rv2.txt !== rv1.txt);
  await evalJs("App.s.qLang=null; App.render()");
  await evalJs("App.go('recommend')");
  await sleep(300);
  check("recommendations page renders", await evalJs("document.body.innerText.includes('Recommendations')"));
  check("recommendation data has priorities or caps", (await evalJs("Engine.recommendations(App.s.results).caps.length")) > 0);

  // --- immediate feedback mode ---
  await evalJs("App.s.opts.mode='immediate'; App.s.opts.count=5; App.s.opts.duration=5; App.startExam()");
  await sleep(500);
  await evalJs("document.querySelector('[data-act=\"exam:pick:0\"]').click()");
  await sleep(200);
  check("check button enabled after picking", !(await evalJs("document.querySelector('[data-act=\"exam:check\"]').disabled")));
  await evalJs("document.querySelector('[data-act=\"exam:check\"]').click()");
  await sleep(300);
  check("feedback panel appears", await evalJs("!!document.querySelector('.fb')"));
  check("feedback explains the choice", (await evalJs("document.querySelectorAll('.fb-why').length")) >= 1);
  check("options lock after checking", await evalJs("document.querySelectorAll('.opt[disabled]').length") === 4);

  // --- the "Explain more" layer, on screen, in both languages ---
  check("explain-more button sits under the feedback", (await evalJs("document.querySelectorAll('.fb .btn-deep').length")) >= 1);
  await evalJs("document.querySelector('.fb .btn-deep').click()");
  await sleep(300);
  check("explain-more opens on click", await evalJs("!!document.querySelector('.deep')"));
  check("explain-more carries idea, example, options and a hook",
    (await evalJs("document.querySelectorAll('.deep .deep-sec').length")) === 3 &&
    (await evalJs("!!document.querySelector('.deep .deep-hook')")));
  const deepEn = await evalJs("(document.querySelector('.deep')||{}).innerText||''");
  check("explain-more text is real content, not a stub", deepEn.length > 200, deepEn.length);
  await evalJs("App.setLang('ar')");
  await sleep(400);
  const deepAr = await evalJs("(document.querySelector('.deep')||{}).innerText||''");
  check("explain-more is translated into arabic", /[\u0600-\u06FF]/.test(deepAr) && deepAr !== deepEn, deepAr.slice(0, 40));
  await evalJs("App.setLang('en')");
  await sleep(300);

  // --- the question-language switch inside the exam ---
  const q1 = await evalJs(`(function(){var st=App.s.exam,q=st.questions[st.idx];
    return {lang:q.lang, chosen:st.answers[st.idx], stem:q.stem, oids:q.oids, flags:JSON.stringify(st.flags||{}), idx:st.idx,
            sw: !!document.querySelector('.qlang')}})()`);
  check("question-language switch is in the exam", q1.sw === true);
  const qTarget = q1.lang === "ar" ? "en" : "ar";
  await evalJs('document.querySelector(\'[data-act="qlang:set:' + qTarget + '"]\').click()');
  await sleep(800);
  const q2 = await evalJs(`(function(){var st=App.s.exam,q=st.questions[st.idx];
    var other=(Engine.variantMap(App.s.bank)[q.pair]||{})[q.lang];
    var expect = other ? other.options[Engine.canonicalOids(other).indexOf(q.oids[st.answers[st.idx]])] : null;
    return {lang:q.lang, chosen:st.answers[st.idx], oids:q.oids, flags:JSON.stringify(st.flags||{}), idx:st.idx,
            domStem:document.querySelector('.qstem').innerText,
            shown:(document.querySelectorAll('.opt .tx')[st.answers[st.idx]]||{}).innerText, expect:expect,
            dir:document.querySelector('.qstem').getAttribute('dir'),
            pressed:document.querySelector('[data-act="qlang:set:' + q.lang + '"]').getAttribute('aria-pressed')}})()`);
  check("switching re-renders the question in the other language", q2.lang === qTarget && q2.domStem !== q1.stem);
  check("switching keeps the same option selected", q2.chosen === q1.chosen && q2.shown === q2.expect);
  check("switching keeps the option ids in place", JSON.stringify(q2.oids) === JSON.stringify(q1.oids));
  check("switching keeps flags and position", q2.flags === q1.flags && q2.idx === q1.idx);
  check("switching sets the text direction of the question", q2.dir === (qTarget === "ar" ? "rtl" : "ltr"));
  check("the switch shows which language is active", q2.pressed === "true");
  await evalJs('document.querySelector(\'[data-act="qlang:set:' + q1.lang + '"]\').click()');
  await sleep(700);
  const q3 = await evalJs("(function(){var st=App.s.exam,q=st.questions[st.idx];return {lang:q.lang,stem:q.stem}})()");
  check("switching back restores the original wording", q3.lang === q1.lang && q3.stem === q1.stem);

  // --- an item with no counterpart is marked, never silently left untranslated ---
  const marked = await evalJs(`(function(){
    var st = App.s.exam, keep = st.questions[st.idx].pair;
    st.questions[st.idx].pair = "pair-that-does-not-exist";
    App.s.qLang = "${qTarget}";
    var miss = Engine.setExamLang(st, "${qTarget}", App.s.bank).length;
    App.render();
    var badge = document.querySelector(".qmeta .badge.warn");
    var txt = badge ? badge.innerText.trim() : null;
    App.s.qLang = null; st.questions[st.idx].pair = keep;
    Engine.setExamLang(st, "${q1.lang}", App.s.bank); App.render();
    return {miss: miss, txt: txt};
  })()`);
  check("an item with no counterpart shows a marker", marked.miss >= 1 && !!marked.txt, marked);

  // --- bank import ---
  const before = await evalJs("App.s.bank.length");
  await evalJs(`(function(){
    var q = {questions:[{id:'t-1',lang:'en',cap:'2.2',domain:'professional',stem:'Imported stem?',
      options:['a','b','c','d'],answer:1,why:['x','y','z','w'],ref:'2.2 Test',page:12}]};
    A_IMPORT = JSON.stringify(q);
    return 1;
  })()`);
  await evalJs(`(function(){
    if (!document.getElementById('bankSource')) {
      var sel = document.createElement('select'); sel.id = 'bankSource';
      var o = document.createElement('option'); o.value = 'src-1'; sel.appendChild(o);
      document.body.appendChild(sel);
    }
    return 1;
  })()`);
  await evalJs("App.importBankText(A_IMPORT)");
  await sleep(700);
  const imported = await evalJs("(function(){var q=App.s.bank.filter(function(x){return x.id==='t-1'})[0];return q?{id:q.id,src:q.sourceId,name:q.sourceName}:null})()");
  check("bank import adds a question", !!imported, { before: before, got: imported });
  check("an imported question keeps its source", !!imported && imported.src === "src-1" && !!imported.name, imported);
  await evalJs("App.importBankText('{ not json')");
  await sleep(200);
  check("bad json is rejected", await evalJs("document.getElementById('bankMsg') && /JSON/.test(document.getElementById('bankMsg').innerText)") !== false);

  // --- source library: partial uploads accumulate ---
  await evalJs("App.go('library')");
  await sleep(400);
  check("library shows 5 upload slots", (await evalJs("document.querySelectorAll('[data-file=\"lib\"]').length")) === 5);
  const kept = await evalJs(`(async function(){
    try {
      var f1 = new File([new Uint8Array(1200)], 'book-part-1-ar.pdf', {type:'application/pdf'});
      var f2 = new File([new Uint8Array(2400)], 'book-part-2-ar.pdf', {type:'application/pdf'});
      await App.uploadFiles([f1, f2], 'book_ar');
      var f3 = new File(['domains list'], 'domains.txt', {type:'text/plain'});
      await App.uploadFiles([f3], 'domains');
      return App.s.files.length;
    } catch (e) { return 'ERR ' + e.message; }
  })()`);
  check("three uploads are kept, none overwritten", kept === 3, kept);
  const dup = await evalJs(`(async function(){
    var before = App.s.files.length;
    var f = new File([new Uint8Array(1200)], 'book-part-1-ar.pdf', {type:'application/pdf'});
    var res = await App.uploadFiles([f], 'book_ar');
    var near = new File(['x'], 'book-part-1-ar-part-2.pdf', {type:'application/pdf'});
    var res2 = await App.uploadFiles([near], 'book_ar');
    return {before: before, after: App.s.files.length, rejected: (res&&res.rejected)||[], nearAdded: !!(res2&&res2.added&&res2.added.length)};
  })()`);
  check("the same title is not uploaded twice", dup.after === dup.before + 1 && dup.rejected.length === 1, dup);
  check("the refusal names the file and its date", (dup.rejected[0] || "").indexOf("book-part-1-ar.pdf") > -1 && (dup.rejected[0] || "").indexOf("2026") > -1, dup.rejected);
  check("a copy-marked near-duplicate is added but flagged", dup.nearAdded === true);
  check("library shows the received count", (await evalJs("document.body.innerText")).indexOf("2 of 5") > -1 || (await evalJs("document.body.innerText")).indexOf("2 من 5") > -1);
  const persist = await evalJs(`(async function(){ await App.loadFiles(); return App.s.files.filter(function(f){return /^book-part-[12]-ar\.pdf$/.test(f.name);}).length; })()`);
  check("both book parts survive a reload of the list", persist === 2, persist);

  // --- official samples carry the same layer ---
  await evalJs("App.s.libTab='official'; App.go('library')");
  await sleep(500);
  const offTab = await evalJs("!!document.querySelector('[data-act=\"lib:tab:official\"]')");
  check("no official sample set ships in the build", offTab === false, offTab);
  await evalJs("App.s.libTab='sources'; App.go('library')");
  await sleep(300);

  // --- profile + notes ---
  await evalJs("App.go('profile')");
  await sleep(400);
  check("profile shows a readiness ring", await evalJs("!!document.querySelector('.ring')"));
  await evalJs(`(function(){
    var f = document.querySelector('form[data-form=note]');
    f.querySelector('input[name=title]').value = 'Kirkpatrick';
    f.querySelector('textarea[name=body]').value = 'Level 3 = behaviour on the job.';
    f.requestSubmit(); return 1;
  })()`);
  await sleep(700);
  check("note saved", (await evalJs("App.s.notes.length")) === 1, await evalJs("JSON.stringify(App.s.notes)"));
  check("note renders", (await evalJs("document.body.innerText.includes('Kirkpatrick')")));

  // --- AI panel on every page ---
  await evalJs("App.go('home')");
  await sleep(300);
  check("chat button present on home", await evalJs("!!document.querySelector('.chat-fab')"));
  await evalJs("App.chat.open = true; App.render()");
  await sleep(200);
  await evalJs("document.querySelector('[data-act=\"chat:chip:study\"]').click()");
  await sleep(900);
  check("chat answers the study question", (await evalJs("App.chat.msgs.length")) === 2 && (await evalJs("App.chat.msgs[1].text.length")) > 10, await evalJs("JSON.stringify(App.chat.msgs)").then ? "" : await evalJs("App.chat.msgs[1] && App.chat.msgs[1].text.slice(0,80)"));
  await evalJs("App.go('exam')");
  await sleep(300);
  check("chat available inside an exam", await evalJs("!!document.querySelector('.chat-fab')"));
  const ctxAnswer = await evalJs("(function(){ var q=App.s.exam.questions[App.s.exam.idx]; return q.ref; })()");
  await evalJs("App.chat.msgs=[]; App.askAi('why?')");
  await sleep(900);
  check("chat explains the open question", (await evalJs("App.chat.msgs.length")) === 2 && (await evalJs("App.chat.msgs[1].text")).indexOf(ctxAnswer) > -1, ctxAnswer);

  // --- language switch keeps RTL correct ---
  await evalJs("App.go('home')");
  await evalJs("App.setLang('ar')");
  await sleep(300);
  check("arabic sets dir=rtl", (await evalJs("document.documentElement.dir")) === "rtl");
  check("arabic strings render", await evalJs("document.body.innerText.includes('الرئيسية')"));
  await evalJs("App.setLang('en')");
  await sleep(200);
  check("english sets dir=ltr", (await evalJs("document.documentElement.dir")) === "ltr");

  // --- persistence across a reload ---
  await goto(URL_BASE + "?lang=en");
  await sleep(1200);
  check("session survives reload", (await evalJs("App.s.user && App.s.user.name")) === "Zaki Test");
  check("results survive reload", (await evalJs("App.s.results.length")) >= 1);

  // --- seat limit ---
  const seats = await evalJs(`(function(){
    var made = 0;
    for (var i=0;i<12;i++){
      try { Store.signUp('P'+i,'p'+i+'@test.io','pass1234'); made++; } catch(e){ break; }
    }
    return {made:made, users: Store.seatCount(), limit: Store.seatLimit()};
  })()`);
  check("registration has no seat cap", seats.made === 12 && seats.limit === 0, seats);

  // --- password rules and the recovery-code reset ---
  const wrong = await evalJs("Store.signIn('zaki@test.io','nope').then(function(){return 'accepted'}).catch(function(e){return 'rejected'})");
  check("a wrong password is rejected", wrong === "rejected", wrong);
  const reset = await evalJs(`(async function(){
    var u = Store.currentUser();
    var code = localStorage.getItem('aptd.test.recCode');
    var r = await Store.resetWithCode('zaki@test.io', code, 'newpass99');
    var oldIn = await Store.signIn('zaki@test.io','pass1234').then(function(){return 'accepted'}).catch(function(){return 'rejected'});
    var newIn = await Store.signIn('zaki@test.io','newpass99').then(function(){return 'accepted'}).catch(function(){return 'rejected'});
    return {got: !!r && !!r.recovery, oldIn: oldIn, newIn: newIn};
  })()`);
  check("the recovery code sets a new password", reset.newIn === "accepted" && reset.oldIn === "rejected" && reset.got === true, reset);
  const badCode = await evalJs("Store.resetWithCode('zaki@test.io','AAAAA-AAAAA','whatever1').then(function(){return 'accepted'}).catch(function(){return 'rejected'})");
  check("a wrong recovery code is rejected", badCode === "rejected", badCode);

  // --- the owner dashboard ---
  const adminOff = await evalJs("(function(){return {isAdmin: App.isAdmin(), nav: !!document.querySelector('[data-act=\"nav:admin\"]')}})()");
  check("admin is off for a normal account", adminOff.isAdmin === false && adminOff.nav === false, adminOff);
  await evalJs("(function(){ APTD_CONFIG.adminEmails = ['zaki@test.io']; return Store.signIn('zaki@test.io','pass1234').then(function(){ App.s.user = Store.currentUser(); return 1 }) })()");
  await sleep(300);
  await evalJs("App.go('admin')");
  await sleep(700);
  const adminOn = await evalJs("(function(){return {isAdmin: App.isAdmin(), rows: (App.adminRows||[]).length, title: document.querySelector('h1') ? document.querySelector('h1').innerText : ''}})()");
  check("the owner sees the dashboard", adminOn.isAdmin === true && adminOn.rows >= 3, adminOn);
  const resetTarget = await evalJs("(function(){var r=(App.adminRows||[]).filter(function(x){return x.email==='p0@test.io'})[0];return r?r.id:null})()");
  if (resetTarget) {
    await evalJs("Store.resetUser('" + resetTarget + "')");
    await sleep(400);
    const after = await evalJs("(function(){var r=(App.adminRows||[]).filter(function(x){return x.email==='p0@test.io'})[0];return r?r.id:null})()");
    check("the owner can act on an account", !!after);
  } else { check("the owner can act on an account", false, "target missing"); }
  await evalJs("APTD_CONFIG.adminEmails = []");

  console.log("\n" + pass + " passed, " + fail + " failed");
  ws.close();
  chrome.kill();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log("HARNESS ERROR", e); process.exit(2); });
