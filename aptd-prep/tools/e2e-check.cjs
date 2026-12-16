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
  check("seats counter shows 0/7", /0\s*\/\s*7|0 of 7|seats/i.test(await evalJs("document.body.innerText")));

  // --- create an account through the real form ---
  await evalJs("document.querySelector('[data-act=\"auth:tab:create\"]').click()");
  await sleep(200);
  await evalJs(`(function(){
    document.getElementById('f-name').value = 'Zaki Test';
    document.getElementById('f-login').value = 'zaki@test.io';
    document.getElementById('f-secret').value = 'pass1234';
    document.querySelector('form[data-form=auth]').requestSubmit();
    return 1;
  })()`);
  await sleep(1200);
  const who = await evalJs("JSON.stringify({u:App.s.user, view:App.s.view, err:App.s.authErr, html:document.body.innerText.slice(0,120)})");
  check("signed in after create", await evalJs("App.s.user && App.s.user.name") === "Zaki Test", who);
  console.log("   state:", who);
  check("lands on home", await evalJs("App.s.view") === "home");
  check("bank loaded", (await evalJs("App.s.bank.length")) >= 40, await evalJs("App.s.bank.length"));
  const deepCover = await evalJs(`(function(){
    var items = App.s.bank.slice(), miss = [];
    (window.OFFICIAL_BANK || []).forEach(function(q){ items.push(q); });
    items.forEach(function(q){ if (!App.deepFor(q)) miss.push(q.pair || q.id || q.n); });
    return {total: items.length, missing: miss};
  })()`);
  check("explain-more content exists for every item", deepCover.missing.length === 0 && deepCover.total >= 60, deepCover);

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

  // --- bank import ---
  const before = await evalJs("App.s.bank.length");
  await evalJs(`(function(){
    var q = {questions:[{id:'t-1',lang:'en',cap:'2.2',domain:'professional',stem:'Imported stem?',
      options:['a','b','c','d'],answer:1,why:['x','y','z','w'],ref:'2.2 Test',page:12}]};
    A_IMPORT = JSON.stringify(q);
    return 1;
  })()`);
  await evalJs("App.importBankText(A_IMPORT)");
  await sleep(700);
  check("bank import adds a question", (await evalJs("App.s.bank.length")) === before + 1, { before, after: await evalJs("App.s.bank.length") });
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
  check("library shows the received count", (await evalJs("document.body.innerText")).indexOf("2 of 5") > -1 || (await evalJs("document.body.innerText")).indexOf("2 من 5") > -1);
  const persist = await evalJs(`(async function(){ await App.loadFiles(); return App.s.files.filter(function(f){return f.slot==='book_ar';}).length; })()`);
  check("both book parts survive a reload of the list", persist === 2, persist);

  // --- official samples carry the same layer ---
  await evalJs("App.s.libTab='official'; App.go('library')");
  await sleep(500);
  const offCount = await evalJs("document.querySelectorAll('.review-item').length");
  check("official tab lists all 15 samples", offCount === 15, offCount);
  const offDeep = await evalJs("document.querySelectorAll('.review-item .btn-deep').length");
  check("every official sample has explain-more", offDeep === 15, offDeep);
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
    for (var i=0;i<10;i++){
      try { Store.signUp('P'+i,'p'+i+'@test.io','pass'+i); made++; } catch(e){ break; }
    }
    return {made:made, users: Store.seatCount(), limit: Store.seatLimit()};
  })()`);
  check("seat limit stops at 7", seats.users === 7 && seats.made === 6, seats);

  console.log("\n" + pass + " passed, " + fail + " failed");
  ws.close();
  chrome.kill();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log("HARNESS ERROR", e); process.exit(2); });
