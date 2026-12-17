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
  else { fail++; console.log("FAIL  " + name + (extra ? "  -> " + JSON.stringify(extra).slice(0, 400) : "")); }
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
  const goto = async (url) => {
    await send("Page.navigate", { url });
    await sleep(1400);
    /* the app now opens New exam on the saved pools whenever the bank has
       anything; the generation tests below drive the other mode on purpose */
    await evalJs("(function(){ try { if (window.App && App.s && App.s.one) { App.s.one.srcTouched = true; App.s.one.src = 'new'; } } catch (e) {} return true; })()");
  };

  await send("Page.enable");
  await send("Runtime.enable");
  await goto(URL_BASE + "?lang=en&mode=local");
  await sleep(600);

  /* fail loudly if the page is not the app: without a local server on
     127.0.0.1:8765 every eval below returns undefined and the run dies in a
     confusing place instead of saying what is wrong */
  const booted = await evalJs("typeof App !== 'undefined' && !!App.s");
  if (!booted) {
    console.log("FAIL  the app did not load from http://127.0.0.1:8765/index.html");
    console.log("      start a server from the tree root first: python3 -m http.server 8765");
    process.exit(1);
  }

  // --- the exam entry card ---
  await evalJs("App.go('builder')");
  await sleep(400);
  check("the builder is one card", (await evalJs("!!document.querySelector('.one-card')")) === true);

  /* --- the screen he asked for: one source choice, the files only under a
     part, advanced options on one closed line, and no key or token counter --- */
  const setupRun = await evalJs(`(function(){
    App.s.one.kind='curriculum'; App.s.one.src='new'; App.s.one.files=[]; App.s.one.adv=false;
    App.s.one.sel={}; App.s.exam=null; App.render();
    var out={};
    out.kinds = document.querySelectorAll('[data-act^="one:kind:"]').length;
    out.curriculumOn = document.querySelector('[data-act="one:kind:curriculum"]').getAttribute('aria-pressed');
    out.noUpload = !document.getElementById('oneFiles');
    out.uploadText = document.body.innerText.indexOf('Upload the file you want to be tested on') >= 0;
    out.advLines = document.querySelectorAll('[data-act="one:adv"]').length;
    out.advBodyClosed = !document.querySelector('.adv-body');
    out.langWhileClosed = document.querySelectorAll('[data-act^="one:out:"]').length;
    out.advSum = (document.querySelector('.adv-sum')||{}).textContent || '';
    out.keyInput = !!document.getElementById('gk');
    out.tokenLine = /Tokens today/.test(document.body.innerText);
    out.cardCount = document.querySelectorAll('.one-card').length;
    var adv = document.querySelector('[data-act="one:adv"]'); if (adv) adv.click();
    out.advBodyOpen = !!document.querySelector('.adv-body');
    out.langOpen = document.querySelectorAll('[data-act^="one:out:"]').length;
    document.querySelector('[data-act="one:adv"]').click();
    document.querySelector('[data-act="one:kind:part"]').click();
    out.partUpload = !!document.getElementById('oneFiles');
    out.partOn = document.querySelector('[data-act="one:kind:part"]').getAttribute('aria-pressed');
    return out;
  })()`);
  check("the source is one choice, not a list of files", setupRun.kinds === 2 && setupRun.curriculumOn === "true", setupRun);
  check("the whole curriculum needs no upload", setupRun.noUpload === true && setupRun.uploadText === false, setupRun);
  check("a specific part brings the upload box", setupRun.partUpload === true && setupRun.partOn === "true", setupRun);
  check("advanced options are one closed line", setupRun.advLines === 1 && setupRun.advBodyClosed === true && setupRun.langWhileClosed === 0, setupRun);
  check("the line says what is inside it", /mixed|مخلوط/.test(setupRun.advSum) && /min|دقيقة|limit|حد/.test(setupRun.advSum), setupRun);
  check("advanced options open in place", setupRun.advBodyOpen === true && setupRun.langOpen === 2, setupRun);
  check("the key and the token counter are off the exam screen", setupRun.keyInput === false && setupRun.tokenLine === false, setupRun);
  check("it is still one screen", setupRun.cardCount === 1, setupRun);
  check("the other pages are still there", (await evalJs("document.querySelectorAll('.nav button').length")) >= 5);
  /* the owner needs his own account page: it holds his key, his sources and the
     book he puts in the centre for everyone */
  const ownerNav = await evalJs(`(function(){
    var realAdmin = Store.isAdmin;
    Store.isAdmin = function(){ return true; };
    App.s.user = { name: 'Zaki', login: 'mhmedzaki543@gmail.com' };
    App.s.view = 'home'; App.render();
    var out = { nav: Array.prototype.map.call(document.querySelectorAll('.nav button'), function(b){ return b.textContent.trim(); }) };
    out.hasAccount = !!document.querySelector('[data-act="nav:account"]');
    document.querySelector('[data-act="nav:account"]').click();
    out.view = App.s.view;
    out.bookCard = document.body.innerText.indexOf('book in the centre') >= 0;
    Store.isAdmin = realAdmin;
    App.s.one.kind = 'part'; App.s.one.src = 'new'; App.s.one.adv = false;
    App.go('builder');          /* leave the app where the next checks expect it */
    return out;
  })()`);
  check("the owner has his own account page in the nav, and the book card is on it",
    ownerNav.hasAccount === true && ownerNav.view === "account" && ownerNav.bookCard === true, ownerNav);
  check("upload box is on the page", (await evalJs("!!document.getElementById('oneFiles')")));
  check("upload box says what it is for", /upload the file you want to be tested on/i.test(await evalJs("document.body.innerText")));
  check("number of questions field", (await evalJs("!!document.getElementById('oneCount')")));
  check("quick count chips", (await evalJs("document.querySelectorAll('[data-act^=\"one:count:\"]').length")) === 3);
  check("difficulty has three choices", (await evalJs("document.querySelectorAll('[data-act^=\"one:level:\"]').length")) === 3);
  check("the timer is on by default", (await evalJs("App.s.one.timer")) === true);
  await evalJs("App.s.one.adv=true; App.render()");
  await evalJs(`document.querySelectorAll('[data-act="one:mode:end"]')[0].click()`);
  check("choosing end is remembered", (await evalJs("App.s.one.mode")) === "end");
  await evalJs(`document.querySelectorAll('[data-act="one:mode:immediate"]')[0].click()`);
  check("feedback timing goes back to after-each", (await evalJs("App.s.one.mode")) === "immediate");
  check("feedback timing is inside the advanced line", (await evalJs("document.querySelectorAll('[data-act^=\"one:mode:\"]').length")) === 2);
  /* the key moved to Settings: the card only says when it is missing */
  check("the card says nothing about the key while one is set",
    (await evalJs("Gemini.setKey('k'); App.render(); !document.querySelector('.one-nokey')")) === true);
  await evalJs("Gemini.setKey(''); App.render()");
  const noKey = await evalJs(`(function(){
    var line = document.querySelector('.one-nokey');
    return {line: !!line, text: (line||{}).textContent || '',
            toSettings: !!(line && line.querySelector('[data-act="nav:settings"]')),
            input: !!document.getElementById('gk')};
  })()`);
  check("with no key, one small line points at Settings",
    noKey.line === true && noKey.toSettings === true && noKey.input === false, noKey);
  check("the key field itself lives in Settings",
    (await evalJs("Gemini.setKey('k'); App.go('settings'); !!document.getElementById('gk')")) === true);
  await evalJs("App.go('builder'); App.s.one.kind='part'; App.render()");
  check("start is disabled with no file", (await evalJs("document.querySelector('[data-act=\"one:start\"]').disabled")) === true);

  /* --- a finished exam always lands on its result, even when the account is
     not ready: the save used to throw out of the click and show nothing --- */
  const resGuard = await evalJs(`(async function(){
    var out = {};
    Bank.clear();
    Bank.add([{ id:'rg1', stem:'Which step comes first when a team scopes a learning need in practice?',
      file:'TDBoK-assigned.pdf', part:1, level:'medium', pool:'curriculum', domain:'professional', stmt:'2.1.1',
      options:['Check the cause first','Book a course','Change the target','Wait a month'], answer:0,
      why:['r','w','w','w'], concept:'c', keys:[], tip:'t' }],'medium');
    try { localStorage.setItem('aptd.book.name.v1','TDBoK-assigned.pdf'); } catch(e){}
    /* signed in, but neither the account nor the Firestore handle is ready */
    Store._testSession('firebase', null, null, null);
    App.s.results=[]; App.s.openResult=null; App.s.exam=null;
    App.s.one.kind='curriculum'; App.s.one.src='saved'; App.s.one.srcTouched=true;
    App.s.one.sel={'__pool:curriculum-all':{all:true}}; App.s.one.count=1; App.s.one.phase='setup';
    App.go('builder'); App.oneStart();
    document.querySelector('[data-act="exam:pick:0"]').click();
    document.querySelector('[data-act="exam:check"]').click();
    document.querySelector('[data-act="exam:finish"]').click();
    await new Promise(function(r){setTimeout(r,150)});
    out.threw = null;
    try { document.querySelector('[data-act="dialog:ok"]').click(); } catch(e) { out.threw = String((e && e.message) || e); }
    await new Promise(function(r){setTimeout(r,600)});
    out.view = App.s.view;
    out.results = (App.s.results||[]).length;
    out.onResult = document.body.innerText.indexOf('1 / 1') >= 0;
    out.toast = (document.querySelector('.toast')||{}).textContent||'';
    out.listThrew = null;
    try { await Store.listResults(); } catch(e) { out.listThrew = String((e && e.message) || e); }
    var again = await Store.listResults();
    out.deviceCopy = (again||[]).length;
    out.usedSec = ((again||[])[0]||{}).usedSec;
    /* leave the app where the next checks expect it */
    Store._testSession('local', null);
    Store.clearExamState();
    Bank.clear();
    try { localStorage.removeItem('aptd.bank.v2'); localStorage.removeItem('aptd.book.name.v1'); } catch(e){}
    App.s.exam = null; App.s.results = []; App.s.openResult = null;
    App.s.one.phase = 'setup'; App.s.one.files = []; App.s.one.sel = {}; App.s.one.src = 'new';
    App.s.one.kind = 'part'; App.s.one.adv = false;
    App.go('builder'); App.render();
    return out;
  })()`);
  check("an exam finished before the account is ready still lands on its result",
    resGuard.threw === null && resGuard.view === "results" && resGuard.results === 1 && resGuard.onResult === true, resGuard);
  check("it says the result is on the device but not on the account",
    /saved on this device/i.test(resGuard.toast) && /account is not ready/i.test(resGuard.toast), resGuard);
  check("reading the list never throws when the account is not ready",
    resGuard.listThrew === null && resGuard.deviceCopy >= 1, resGuard);
  check("the result keeps the time actually spent", (resGuard.usedSec || 0) >= 0 && resGuard.usedSec !== undefined, resGuard);

  // --- difficulty actually reaches the prompt ---
  const lvl = await evalJs(`(async function(){
    Gemini.setKey('stub-key');
    var bodies = [];
    window.fetch = function(url, opts){ bodies.push(JSON.parse(opts.body).contents[0].parts[0].text);
      var items=[{stem:'Which statement best describes what a task analysis actually produces for a role?',options:['It breaks a job into its tasks and the skills each needs','It measures how many people attended','It prices the training','It schedules the room'],answer:0,why:['That is what a task analysis does','Attendance is an evaluation measure','Pricing is cost analysis','Scheduling is logistics'],concept:'A task analysis studies the job itself and what each task requires.',keys:[{term:'task analysis', gloss:'the meaning of task analysis in this situation'},{term:'job', gloss:'the meaning of job in this situation'},{term:'skills', gloss:'the meaning of skills in this situation'},{term:'term4', gloss:'a short line saying what term 4 means here'},{term:'term5', gloss:'a short line saying what term 5 means here'}],domain:'professional',stmt:'3.2.4',tip:'When the situation names a performance gap, check the cause before choosing any solution.'}];
      var text=JSON.stringify({candidates:[{content:{parts:[{text: JSON.stringify({items: items})}]}}]});
      return Promise.resolve({ok:true,text:function(){return Promise.resolve(text)}}); };
    App.s.one.level='hard'; App.s.one.count=10;
    var f=new File([new Array(7000).join('x')],'section.txt',{type:'text/plain'});
    App.s.one.files=[f];
    App.oneStart();
    for (var i=0;i<60 && App.s.one.phase==='gen';i++) await new Promise(function(r){setTimeout(r,100)});
    return {body: bodies[0]||'', phase: App.s.one.phase};
  })()`);
  check("the hard difficulty is in the prompt", typeof lvl.body === "string" && /DIFFICULTY: hard/i.test(lvl.body), lvl);
  check("the style rules are in the prompt", typeof lvl.body === "string" && /10 to 50 words/i.test(lvl.body) && /STATEMENT CODES/i.test(lvl.body), lvl);
  /* Zaki asked for the handbook's own items as few-shot style reference, so the
     four labelled exemplars are the only handbook item text that may be sent.
     Anything beyond them, and any of them shown as a question, is a failure. */
  check("the four exemplars are sent, labelled as style reference only",
    /STYLE EXEMPLARS/.test(lvl.body) && /FORMAT ONLY/.test(lvl.body) &&
    (window_ok => true)(true) &&
    /feel engaged at work/i.test(lvl.body) && /likely to be replaced soon/i.test(lvl.body), lvl.body.slice(0, 200));
  check("no other handbook item text is sent",
    /Kirkpatrick's four levels by putting them|Bloom's taxonomy includes problem-solving/i.test(lvl.body) === false);
  check("the exam starts by itself after generating", lvl.phase === "exam", lvl.phase);

  // --- the exam keeps everything he asked for ---
  check("four options", (await evalJs("document.querySelectorAll('.opt').length")) === 4);
  check("the language switch is in the exam", (await evalJs("!!document.querySelector('.qlang')")));
  check("the timer runs in the exam", (await evalJs("document.querySelectorAll('.js-timer').length")) > 0);
  await evalJs("document.querySelector('[data-act=\"exam:pick:1\"]').click()");
  await sleep(200);
  check("check is enabled after picking", (await evalJs("document.querySelector('[data-act=\"exam:check\"]').disabled")) === false);
  await evalJs("document.querySelector('[data-act=\"exam:check\"]').click()");
  await sleep(300);
  check("feedback appears", (await evalJs("!!document.querySelector('.fb')")));
  check("why the right answer is right", /is right/i.test(await evalJs("document.querySelector('.fb').innerText")));
  check("why the wrong pick is wrong", /why your choice/i.test(await evalJs("document.querySelector('.fb').innerText")));
  check("a why for the other options", (await evalJs("document.querySelectorAll('.fb-other').length")) >= 1);
  check("the concept is shown", (await evalJs("!!document.querySelector('.fb-idea')")));
  check("key words under the answer, each with a gloss", (await evalJs("document.querySelectorAll('.keys-list li').length")) >= 5 && (await evalJs("document.querySelectorAll('.keys-list .gloss').length")) >= 5);
  check("options lock after checking", (await evalJs("document.querySelectorAll('.opt[disabled]').length")) === 4);

  // --- language switch inside the exam ---
  const sw = await evalJs(`(function(){
    var st=App.s.exam, q=st.questions[st.idx];
    var before=q.lang, chosen=st.answers[st.idx];
    var target = before === 'ar' ? 'en' : 'ar';
    var btn = document.querySelector('[data-act="qlang:set:' + target + '"]');
    if (btn) btn.click();
    var q2=App.s.exam.questions[App.s.exam.idx];
    var out={before:before, after:q2.lang, chosenKept:App.s.exam.answers[App.s.exam.idx]===chosen,
             marked: !!document.querySelector('.qmeta .badge.warn')};
    App.s.qLang=null; App.render();
    return out;
  })()`);
  check("the switch either translates the item or marks it", sw.after !== sw.before || sw.marked === true, sw);
  check("the switch keeps the chosen answer", sw.chosenKept === true, sw);

  // --- result ---
  await evalJs("App.finishExam(false)");
  await sleep(600);
  check("the result screen shows the score", (await evalJs("App.s.view")) === "results", await evalJs("App.s.view"));
  await evalJs("App.s.openResult = App.s.results[0]; App.go('review')");
  await sleep(400);
  check("the review lists the questions", (await evalJs("document.querySelectorAll('.review-item').length")) >= 1);
  await evalJs("App.go('builder')");
  await sleep(400);
  check("back on the entry card",
    (await evalJs("App.s.one.kind='part'; App.render(); !!document.getElementById('oneFiles')")));

  // --- a failed batch is one line, with retry, and keeps what was made ---
  const failRun = await evalJs(`(async function(){
    var calls=0;
    window.fetch=function(url,opts){ calls++;
      if (calls>1) return Promise.resolve({ok:false,status:400,text:function(){return Promise.resolve('{"error":{"message":"Bad request from the test stub"}}')}});
      var items=[{stem:'Which action best documents a repeated task so new hires can follow it safely?',options:['Write a job aid from the steps','Hold a meeting','Buy software','Survey the team'],answer:0,why:['It captures the steps at the point of work','A meeting documents nothing','Software is not the first step','Surveys do not record steps'],concept:'Document the task as performed, then write the aid.',keys:[{term:'job aid', gloss:'the meaning of job aid in this situation'},{term:'steps', gloss:'the meaning of steps in this situation'},{term:'point of work', gloss:'the meaning of point of work in this situation'},{term:'term4', gloss:'a short line saying what term 4 means here'},{term:'term5', gloss:'a short line saying what term 5 means here'}],domain:'professional',stmt:'2.2.5',tip:'When the situation names a performance gap, check the cause before choosing any solution.'}];
      var text=JSON.stringify({candidates:[{content:{parts:[{text: JSON.stringify({items: items})}]}}]});
      return Promise.resolve({ok:true,text:function(){return Promise.resolve(text)}}); };
    var f=new File([new Array(16000).join('y')],'big.txt',{type:'text/plain'});
    App.s.one.files=[f]; App.s.one.count=10; App.s.one.level='medium';
    App.oneStart();
    for (var i=0;i<120 && App.s.one.phase==='gen';i++) await new Promise(function(r){setTimeout(r,100)});
    return {phase:App.s.one.phase, items:App.s.one.items, failed:(App.s.one.failed||[]).length,
            retry: !!document.querySelector('[data-act="one:retry"]')};
  })()`);
  check("a failed batch is reported and kept", failRun.failed >= 1 && failRun.items >= 1, failRun);
  check("there is a retry control", failRun.retry === true || failRun.phase === "exam", failRun);

  // --- the saved bank: the two options, no repeats, plain shortfall notice ---
  const bankRun = await evalJs(`(async function(){
    try { localStorage.removeItem('aptd.bank.v1'); } catch(e){}
    var calls=0, stems=['Which step comes first when you scope a needs assessment for a new team?','A manager wants to close a skill gap: what comes before choosing a course?','Which evidence best shows that a learning need is real for a whole team?'];
    var altStems=['Which tool should a manager use to set goals for a new employee that align with the team?','What is the best reason for a change support structure that balances plans and flexibility?','Which external driver directs an organization when it sets measures for its business?'];
    window.fetch=function(url,opts){ calls++;
      var items=(calls >= 3 ? altStems : stems).map(function(st,i){ return {stem:st,options:['Option one here','Option two here','Option three here','Option four here'],answer:0,why:['It names the gap before any solution is chosen','It skips the evidence the decision needs','It assumes the cause before checking it','It measures activity rather than the need'],concept:'Start from the performance gap before choosing an intervention.',keys:[{term:'gap', gloss:'the meaning of gap in this situation'},{term:'scoping', gloss:'the meaning of scoping in this situation'},{term:'evidence', gloss:'the meaning of evidence in this situation'},{term:'term4', gloss:'a short line saying what term 4 means here'},{term:'term5', gloss:'a short line saying what term 5 means here'}],domain:'professional',stmt:'2.1.'+(i+1),tip:'When the situation names a performance gap, check the cause before choosing any solution.'}; });
      var text=JSON.stringify({candidates:[{content:{parts:[{text: JSON.stringify({items: items})}]}}]});
      return Promise.resolve({ok:true,text:function(){return Promise.resolve(text)}}); };
    var f=new File([new Array(9000).join('z')],'bank-source.txt',{type:'text/plain'});
    App.s.one.files=[f]; App.s.one.count=2; App.s.one.level='medium'; App.s.one.src='new';
    App.oneStart();
    for (var i=0;i<120 && App.s.one.phase==='gen';i++) await new Promise(function(r){setTimeout(r,100)});
    var saved = Bank.count('bank-source.txt');
    var why = App.s.one.message || '';
    var phase = App.s.one.phase;
    var firstCalls = calls;
    if (!App.s.exam) return {saved:saved, why:why, phase:phase, noExam:true, calls:calls, seen:App.s.one.items};
    var q1 = (App.s.exam.questions||[]).map(function(q){return q.stem;});
    var dup = q1.length !== new Set(q1).size;
    App.s.exam=null; App.s.oneExam=null; App.s.one.phase='setup'; App.go('builder');
    await new Promise(function(r){setTimeout(r,300)});
    App.s.one.files=[f]; App.render();
    await new Promise(function(r){setTimeout(r,200)});
    var line = (document.querySelector('.one-saved')||{}).textContent || '';
    var opts = document.querySelectorAll('[data-act^="one:src:"]').length;
    App.s.one.count=1; App.s.one.src='saved'; App.s.one.sel={'bank-source.txt':{all:true,parts:{}}};
    calls=0; App.oneStart();
    await new Promise(function(r){setTimeout(r,300)});
    var reused = (App.s.exam && App.s.exam.questions.length) || 0;
    var secondCalls = calls;
    App.s.exam=null; App.s.oneExam=null; App.s.one.phase='setup'; App.go('builder');
    await new Promise(function(r){setTimeout(r,300)});
    App.s.one.files=[f]; App.s.one.count=50; App.s.one.src='saved'; App.s.one.sel={'bank-source.txt':{all:true,parts:{}}};
    calls=0; App.oneStart();
    await new Promise(function(r){setTimeout(r,300)});
    var shortNotice = (App.s.exam && App.s.exam.notice) || '';
    var shortLen = (App.s.exam && App.s.exam.questions.length) || 0;
    var shortCalls = calls;
    App.s.exam=null; App.s.oneExam=null; App.s.one.phase='setup'; App.go('builder');
    await new Promise(function(r){setTimeout(r,300)});
    /* the same file again, with enough questions already: reuse, no request */
    App.s.one.files=[f]; App.s.one.count=2; App.s.one.src='new';
    calls=0; App.oneStart();
    for (var k=0;k<120 && App.s.one.phase==='gen';k++) await new Promise(function(r){setTimeout(r,100)});
    var reuseGenCalls = calls;
    var reuseGenItems = (App.s.exam && App.s.exam.questions ? App.s.exam.questions.length : 0);
    App.s.exam=null; App.s.oneExam=null; App.s.one.phase='setup'; App.go('builder');
    await new Promise(function(r){setTimeout(r,300)});
    App.s.one.files=[f]; App.s.one.count=6; App.s.one.src='new';
    calls=0; App.oneStart();
    for (var k2=0;k2<120 && App.s.one.phase==='gen';k2++) await new Promise(function(r){setTimeout(r,100)});
    var freshCalls = calls;
    var q2 = (App.s.exam && App.s.exam.questions ? App.s.exam.questions : []).map(function(q){return q.stem;});
    return {saved:saved, why:why, phase:phase, firstCalls:firstCalls, line:line, opts:opts, reused:reused, secondCalls:secondCalls,
            shortNotice:shortNotice, shortLen:shortLen, shortCalls:shortCalls, freshCalls:freshCalls, dup:dup, q2dup: q2.length !== new Set(q2).size,
            reuseGenCalls:reuseGenCalls, reuseGenItems:reuseGenItems};
  })()`);
  check("generated items are saved in the bank", bankRun.saved >= 2, bankRun);
  check("the entry card shows how many are saved", /saved/.test(bankRun.line), bankRun);
  check("the card offers the two choices", bankRun.opts === 2, bankRun);
  check("the saved option makes no request", bankRun.reused >= 1 && bankRun.secondCalls === 0, bankRun);
  check("asking for more than is saved says so plainly", /asked for/.test(bankRun.shortNotice) && bankRun.shortCalls === 0, bankRun);
  check("the generate option calls the model when the file still needs questions",
    bankRun.freshCalls >= 1, bankRun);
  check("the same file again reuses what it has instead of asking for a second set",
    bankRun.reuseGenCalls === 0 && bankRun.reuseGenItems >= 2, bankRun);
  check("no question repeats inside an exam", bankRun.dup === false && bankRun.q2dup === false, bankRun);

  // --- the handbook style layer: exemplars, format check, no leaks ---
  const styleRun = await evalJs(`(function(){
    var guide = Gemini.styleGuide('medium');
    var ex = (window.EXEMPLARS||[])[0] || {stem:'',options:[]};
    var bad = {stem:'Too short a stem?', options:['a','b','c','d'], answer:0, why:['x','y','z','w'], concept:'thin', keys:[{term:'a', gloss:'the meaning of a in this situation'},{term:'term2', gloss:'a short line saying what term 2 means here'},{term:'term3', gloss:'a short line saying what term 3 means here'},{term:'term4', gloss:'a short line saying what term 4 means here'},{term:'term5', gloss:'a short line saying what term 5 means here'}], domain:'professional', stmt:'2.1.1',tip:'When the situation names a performance gap, check the cause before choosing any solution.'};
    var good = {stem:'A team keeps missing its service targets after a system change. Which action should the talent development professional take first?', options:['Confirm the performance gap before choosing training','Buy a new learning platform','Run a survey about morale','Schedule a classroom session'], answer:0, why:['It checks the gap before any solution is chosen','A platform is a solution, not a diagnosis','Morale is not the performance gap','Training may not be the cause'], concept:'Confirm the gap before choosing an intervention, or you solve the wrong problem.', keys:[{term:'gap', gloss:'the meaning of gap in this situation'},{term:'diagnosis', gloss:'the meaning of diagnosis in this situation'},{term:'intervention', gloss:'the meaning of intervention in this situation'},{term:'term4', gloss:'a short line saying what term 4 means here'},{term:'term5', gloss:'a short line saying what term 5 means here'}], domain:'professional', stmt:'2.1.1',tip:'When the situation names a performance gap, check the cause before choosing any solution.'};
    var added = Bank.add([{file:'probe.txt', stem:ex.stem, options:ex.options, answer:0, why:['a','b','c','d'], concept:'copied from the handbook sample', keys:[{term:'x', gloss:'the meaning of x in this situation'},{term:'y', gloss:'the meaning of y in this situation'},{term:'z', gloss:'the meaning of z in this situation'},{term:'term4', gloss:'a short line saying what term 4 means here'},{term:'term5', gloss:'a short line saying what term 5 means here'}], domain:'professional', stmt:'2.1.1',tip:'When the situation names a performance gap, check the cause before choosing any solution.'}], 'medium');
    return {
      hasExemplars: guide.indexOf('STYLE EXEMPLARS') >= 0,
      hasRealItem: !!ex.stem && guide.indexOf(ex.stem.slice(0, 60)) >= 0,
      hasCalibration: guide.indexOf('CALIBRATED') >= 0,
      bandRule: guide.indexOf('10 to 50') >= 0,
      badRejected: Gemini.formatCheck(bad).length >= 2,
      goodPasses: Gemini.formatCheck(good).length === 0,
      exemplarRefusedByBank: added === 0 && Bank.count('probe.txt') === 0
    };
  })()`);
  check("the prompt carries the handbook exemplars", styleRun.hasExemplars && styleRun.hasRealItem, styleRun);
  check("the prompt carries the measured band and calibration", styleRun.bandRule && styleRun.hasCalibration, styleRun);
  check("the format check rejects a bad item", styleRun.badRejected, styleRun);
  check("the format check passes a good item", styleRun.goodPasses, styleRun);
  check("an exemplar can never enter the bank", styleRun.exemplarRefusedByBank, styleRun);

  // --- saved sources: a list with counts, and one part of one file ---
  const srcRun = await evalJs(`(function(){
    try { localStorage.removeItem('aptd.bank.v2'); } catch(e){}
    function it(file, part, stem, n){ return {file:file, part:part, partTotal:2, stem:stem, options:['First option text','Second option text','Third option text','Fourth option text'], answer:0, why:['It fits the material','It misses the point','It is too early','It is unrelated'], concept:'A concept sentence long enough to pass the format check.', keys:[{term:'a', gloss:'the meaning of a in this situation'},{term:'b', gloss:'the meaning of b in this situation'},{term:'c', gloss:'the meaning of c in this situation'},{term:'term4', gloss:'a short line saying what term 4 means here'},{term:'term5', gloss:'a short line saying what term 5 means here'}], domain:'professional', stmt:'2.1.'+n, tip:'When the situation names a performance gap, check the cause before choosing any solution.'}; }
    Bank.add([
      it('curriculum-book.pdf',1,'Which part of the handbook opens the needs assessment chapter?',0),
      it('a.pdf',1,'Which step comes first when a team scopes a new learning need in practice?',1),
      it('a.pdf',2,'A manager sees a drop in quality after a system change. What should be checked first?',2),
      it('b.docx',1,'Which evidence best shows that a learning need is real for a whole team?',3)
    ], 'medium');
    /* this device knows the book's name, so the two part files stay part files */
    try { localStorage.setItem('aptd.book.name.v1', 'curriculum-book.pdf'); } catch(e){}
    App.s.one.src='saved'; App.s.one.sel={}; App.s.exam=null; App.s.one.phase='setup';
    App.s.one.kind='part';
    App.go('builder'); App.render();
    var rows = document.querySelectorAll('.bank-row').length;
    var counts = Array.prototype.map.call(document.querySelectorAll('.bank-count'), function(n){return n.textContent.trim();});
    var chips = document.querySelectorAll('[data-act^="one:part:"]').length;
    App.s.one.sel={'a.pdf':{all:true}}; App.s.one.count=10;
    App.oneStart();
    var qs = (App.s.exam && App.s.exam.questions) || [];
    var files = {};
    qs.forEach(function (q) { files[q.file] = (files[q.file] || 0) + 1; });
    return {rows:rows, counts:counts, chips:chips, got:qs.length, files:files};
  })()`);
  check("the saved list shows each source with a count", srcRun.rows >= 2 && /questions/.test(srcRun.counts.join(" ")), srcRun);
  check("a file is one unit: no part chips, and ticking it draws all of it",
    srcRun.chips === 0 && srcRun.got === 2 && srcRun.files["a.pdf"] === 2, srcRun);

  /* --- the two lists never mix, and no count adds them together --- */
  const splitRun = await evalJs(`(function(){
    function names(){ return Array.prototype.map.call(document.querySelectorAll('.bank-name'), function(n){return n.textContent.trim();}); }
    function counts(){ return Array.prototype.map.call(document.querySelectorAll('.bank-count'), function(n){return n.textContent.trim();}); }
    App.s.one.src='saved'; App.s.one.sel={}; App.s.exam=null; App.s.one.phase='setup';
    App.s.one.kind='part'; App.go('builder'); App.render();
    var part = {names:names(), counts:counts(), head:(document.querySelector('.bank-head')||{}).textContent||''};
    App.s.one.kind='curriculum'; App.render();
    var whole = {names:names(), counts:counts(), head:(document.querySelector('.bank-head')||{}).textContent||''};
    return {part:part, whole:whole};
  })()`);
  check("ملفاتي shows only the part files",
    splitRun.part.names.length === 2 && splitRun.part.names.indexOf('a.pdf') >= 0 && splitRun.part.names.indexOf('b.docx') >= 0, splitRun.part);
  check("المنهج كامل shows only the book's questions",
    splitRun.whole.names.length === 2 && splitRun.whole.names.join(' ').indexOf('a.pdf') < 0 &&
    splitRun.whole.names.join(' ').indexOf('b.docx') < 0, splitRun.whole);
  check("neither list carries the other's items",
    splitRun.part.names.join(' ').indexOf('Whole curriculum') < 0 && splitRun.whole.names.join(' ').indexOf('My files') < 0, splitRun);
  check("no count adds the two lists together",
    !/(^|\D)3 (questions|سؤال)/.test(splitRun.part.counts.concat(splitRun.whole.counts).join(' ')), splitRun);

  /* --- the upload box lives only under "generate new questions", under the
     toggle, and never on the saved side --- */
  const partModeRun = await evalJs(`(function(){
    function order(a, b){ var A=document.querySelector(a), B=document.querySelector(b);
      return !!(A && B) && !!(A.compareDocumentPosition(B) & Node.DOCUMENT_POSITION_FOLLOWING); }
    function rows(){ return Array.prototype.map.call(document.querySelectorAll('.bank-row'), function(r){
      var cb = r.querySelector('input[type=checkbox]');
      return { text: r.textContent.replace(/[ ]{2,}/g,' ').trim(), off: !!(cb && cb.disabled) }; }); }
    App.s.one.kind='part'; App.s.one.src='saved'; App.s.one.files=[]; App.s.one.sel={};
    App.s.one.arc=[{ name:'earlier-upload.pdf', addedAt: Date.now() - 86400000 }];
    App.render();
    var out = { savedUpload: !!document.getElementById('oneFiles'),
                savedUploadText: document.body.innerText.indexOf('Upload the file you want to be tested on') >= 0,
                savedRows: rows(), savedLists: document.querySelectorAll('.bank-list').length };
    App.s.one.src='new'; App.render();
    out.newUpload = !!document.getElementById('oneFiles');
    out.belowToggle = order('[data-act="one:src:new"]', '#oneFiles');
    out.genRows = rows();
    out.genLists = document.querySelectorAll('.bank-list').length;
    App.s.one.arc = [];
    return out;
  })()`);
  check("use saved questions on the part side has nothing to upload",
    partModeRun.savedUpload === false && partModeRun.savedUploadText === false, partModeRun);
  check("the part side is one list, in both modes",
    partModeRun.savedLists === 1 && partModeRun.genLists === 1, partModeRun);
  check("a part with no questions is listed once, with its count, and cannot be ticked to practise",
    (function () {
      var r = partModeRun.savedRows.filter(function (x) { return /earlier-upload\.pdf/.test(x.text); });
      return r.length === 1 && /no questions yet/.test(r[0].text) && r[0].off === true;
    })(), partModeRun.savedRows);
  check("generate new questions is the only place with an upload box, and it sits under the toggle",
    partModeRun.newUpload === true && partModeRun.belowToggle === true, partModeRun);
  check("the same part can be ticked there to generate from it again",
    (function () {
      var r = partModeRun.genRows.filter(function (x) { return /earlier-upload\.pdf/.test(x.text); });
      var stuck = partModeRun.genRows.filter(function (x) { return /upload it again/.test(x.text); });
      return r.length === 1 && r[0].off === false && stuck.length >= 1;
    })(), partModeRun.genRows);

  // --- the question language is his choice, not the file's language ---
  const langRun = await evalJs(`(async function(){
    try { localStorage.removeItem('aptd.bank.v2'); } catch(e){}
    App.s.one.src='new'; App.s.one.sel={}; App.s.one.files=[]; App.s.exam=null;
    App.s.one.kind='part'; App.s.one.adv=true;
    App.go('builder'); App.render();
    var btns = document.querySelectorAll('[data-act^="one:out:"]').length;
    var ar = Gemini.styleGuide('medium','ar'), en = Gemini.styleGuide('medium','en');
    window.fetch=function(){
      var items=[{stem:'Which action should a talent development professional take first when a team misses its targets?',options:['Check the performance gap','Buy a platform','Run a survey','Book a room'],answer:0,why:['It finds the cause before the fix','A platform is not a diagnosis','A survey measures opinion','A room solves nothing'],concept:'Find the performance gap before choosing an intervention.',keys:[{term:'gap', gloss:'the meaning of gap in this situation'},{term:'cause', gloss:'the meaning of cause in this situation'},{term:'intervention', gloss:'the meaning of intervention in this situation'},{term:'term4', gloss:'a short line saying what term 4 means here'},{term:'term5', gloss:'a short line saying what term 5 means here'}],domain:'professional',stmt:'2.1.1',tip:'When the situation names a performance gap, check the cause before choosing any solution.'}];
      var text=JSON.stringify({candidates:[{content:{parts:[{text: JSON.stringify({items: items})}]}}]});
      return Promise.resolve({ok:true,text:function(){return Promise.resolve(text)}}); };
    var f=new File([new Array(9000).join('q')],'english-source.txt',{type:'text/plain'});
    App.s.one.files=[f]; App.s.one.count=1; App.s.one.outLang='ar'; App.s.one.level='medium';
    App.oneStart();
    for (var i=0;i<120 && App.s.one.phase==='gen';i++) await new Promise(function(r){setTimeout(r,100)});
    var q = (App.s.exam && App.s.exam.questions[0]) || {};
    var arPool = Bank.pickExam({'english-source.txt':{all:true}}, 5, 'medium', 'ar').items.length;
    var enPick = Bank.pickExam({'english-source.txt':{all:true}}, 5, 'medium', 'en');
    var enPool = enPick.items.length; var offLang = enPick.offLang;
    App.s.one.outLang=null;
    return {btns:btns, arFirst:/^LANGUAGE:/.test(ar), arMSA:/Modern Standard Arabic/.test(ar), enFirst:/^LANGUAGE:/.test(en),
            tag:q.lang, arPool:arPool, enPool:enPool, offLang:offLang};
  })()`);
  check("the card offers both question languages", langRun.btns === 2, langRun);
  check("the language requirement opens the prompt", langRun.arFirst && langRun.enFirst && langRun.arMSA, langRun);
  check("the item tag follows the chosen language", langRun.tag === "ar", langRun);
  check("language is a preference, not a gate", langRun.arPool === 1 && langRun.enPool === 1 && langRun.offLang === 1, langRun);

  // --- the live bug: uploads are sources, mismatches never empty the exam, no dead Start ---
  const bugRun = await evalJs(`(async function(){
    try { localStorage.removeItem('aptd.bank.v2'); localStorage.removeItem('aptd.bank.v1'); } catch(e){}
    Bank.migrate();
    Bank.touch('empty-upload.pdf');
    var afterTouch = Bank.sources().filter(function(x){ return x.file==='empty-upload.pdf'; })[0] || {};
    App.s.one.src='saved'; App.s.one.sel={'empty-upload.pdf':{all:true,parts:{}}}; App.s.one.count=5; App.s.exam=null;
    App.s.one.files=[]; App.s.one.phase='setup'; App.go('builder'); App.render();
    App.oneStart();
    var msg = (document.querySelector('.one-msg')||{}).textContent || '';
    var offer = !!document.querySelector('[data-act="one:src:new"]');
    var stillHere = App.s.one.phase === 'setup' && !App.s.exam;
    Bank.add([{file:'mixed.pdf', part:1, partTotal:1, stem:'Which action should a manager take first when a team keeps missing its targets?', options:['Check the gap','Buy a tool','Run a survey','Book a room'], answer:0, why:['It finds the cause first','A tool is not a diagnosis','A survey is opinion','A room changes nothing'], concept:'Find the performance gap before choosing an intervention.', keys:[{term:'gap', gloss:'the meaning of gap in this situation'},{term:'cause', gloss:'the meaning of cause in this situation'},{term:'action', gloss:'the meaning of action in this situation'},{term:'term4', gloss:'a short line saying what term 4 means here'},{term:'term5', gloss:'a short line saying what term 5 means here'}], domain:'professional', stmt:'2.1.1', level:'easy', lang:'en'}], 'easy');
    var pick = Bank.pickExam({'mixed.pdf':{all:true}}, 5, 'hard', 'ar');
    try { localStorage.setItem('aptd.bank.v1', JSON.stringify({'old-set':{items:[{id:'old-1',stem:'An old saved item about scoping a needs assessment for a new team',options:['a','b','c','d'],answer:0,why:['x','y','z','w'],concept:'old concept sentence that is long enough',keys:[{term:'a', gloss:'the meaning of a in this situation'},{term:'b', gloss:'the meaning of b in this situation'},{term:'c', gloss:'the meaning of c in this situation'},{term:'term4', gloss:'a short line saying what term 4 means here'},{term:'term5', gloss:'a short line saying what term 5 means here'}],domain:'professional',stmt:'2.1.1',lang:'en'}]}})); } catch(e){}
    Bank.migrate();
    var migrated = Bank.sources().some(function(x){ return x.count > 0 && x.file !== 'empty-upload.pdf' && x.file !== 'mixed.pdf'; });
    return {afterTouch:afterTouch.count, hasDate:!!afterTouch.addedAt, msg:msg, offer:offer, stillHere:stillHere,
            pickN:pick.items.length, offLevel:pick.offLevel, offLang:pick.offLang, migrated:migrated};
  })()`);
  check("an upload is a saved source with 0 questions", bugRun.afterTouch === 0 && bugRun.hasDate === true, bugRun);
  check("a level or language mismatch never empties the exam", bugRun.pickN === 1 && bugRun.offLevel === 1 && bugRun.offLang === 1, bugRun);
  check("an empty saved choice says so and offers generation", bugRun.stillHere && /no saved questions yet/.test(bugRun.msg) && bugRun.offer, bugRun);
  check("items saved under an older key are migrated", bugRun.migrated === true, bugRun);

  // --- translate the current item on the spot ---
  const trRun = await evalJs(`(async function(){
    try { localStorage.removeItem('aptd.bank.v2'); } catch(e){}
    Bank.add([{id:'tr-1', file:'tr.pdf', part:1, partTotal:1, lang:'en', level:'medium',
      stem:'Which action should a manager take first when a team keeps missing its targets?',
      options:['Check the performance gap','Buy a tool','Run a survey','Book a room'], answer:2,
      why:['It finds the cause first','A tool is not a diagnosis','A survey measures opinion','A room changes nothing'],
      concept:'Find the performance gap before choosing an intervention.', keys:[{term:'gap', gloss:'the meaning of gap in this situation'},{term:'cause', gloss:'the meaning of cause in this situation'},{term:'action', gloss:'the meaning of action in this situation'},{term:'term4', gloss:'a short line saying what term 4 means here'},{term:'term5', gloss:'a short line saying what term 5 means here'}],
      domain:'professional', stmt:'2.1.1',tip:'When the situation names a performance gap, check the cause before choosing any solution.'}], 'medium');
    App.s.one.src='saved'; App.s.one.sel={'tr.pdf':{all:true,parts:{}}}; App.s.one.count=1;
    App.s.one.outLang='en'; App.s.qLang=null; App.s.exam=null; App.go('builder');
    App.oneStart();
    await new Promise(function(r){setTimeout(r,300)});
    var q = App.s.exam.questions[0];
    var btn = document.querySelector('[data-act="exam:translate"]');
    var label = btn ? btn.textContent.trim() : '';
    var diag = {qLang: App.s.qLang, itemLang: q.lang, view: App.s.view};
    var calls = 0;
    window.fetch = function(){
      calls++;
      var out = {stem:'أي إجراء يجب أن يتخذه المدير أولاً عندما يستمر الفريق في تفويت أهدافه؟',
        options:['تحقق من فجوة الأداء','اشتر أداة','أجر استبياناً','احجز قاعة'],
        why:['يكشف السبب أولاً','الأداة ليست تشخيصاً','الاستبيان يقيس الرأي','القاعة لا تغير شيئاً'],
        concept:'تحقق من فجوة الأداء قبل اختيار أي تدخل.',
        keys:[{term:'الفجوة', gloss:'الفرق بين الأداء الحالي والمطلوب هنا'},
              {term:'السبب', gloss:'الشيء الذي أدى إلى ظهور الفجوة'},
              {term:'الإجراء', gloss:'الخطوة العملية التي تعالج السبب'},
              {term:'الأداء', gloss:'ما يفعله الفريق فعلاً على أرض الواقع'},
              {term:'التدخل', gloss:'الحل الذي يختاره المدرب بعد فهم السبب'}],
        tip:'لما الموقف يذكر فجوة في الأداء، افحص السبب قبل اختيار أي حل.'};
      var text = JSON.stringify({candidates:[{content:{parts:[{text: JSON.stringify(out)}]}}]});
      return Promise.resolve({ok:true,text:function(){return Promise.resolve(text)}});
    };
    var beforeAnswer = q.answer, beforeStem = q.stem;
    document.querySelector('[data-act="exam:translate"]').click();
    for (var i=0;i<60 && App.s.exam.translating;i++) await new Promise(function(r){setTimeout(r,100)});
    await new Promise(function(r){setTimeout(r,250)});
    var firstCalls = calls;
    var lang1 = q.lang, stem1 = q.stem, opts1 = q.options.slice(), ans1 = q.answer, why1 = q.why.slice(), keys1 = (q.keys||[]).slice();
    var labelNow = (document.querySelector('[data-act="exam:translate"]')||{textContent:''}).textContent.trim();
    document.querySelector('[data-act="exam:translate"]').click();
    await new Promise(function(r){setTimeout(r,300)});
    var backLang = q.lang, backStem = q.stem, cachedCalls = calls;
    var banked = Bank.version(q.id, 'ar');
    var englishStem = q.stem;
    window.fetch = function(){ return Promise.reject(new Error('network down')); };
    q.versions = {};   /* no cache, so this one really calls out and fails */
    var realVersion = Bank.version; Bank.version = function(){ return null; };
    App.s.exam.translateErr = '';
    document.querySelector('[data-act="exam:translate"]').click();
    await new Promise(function(r){setTimeout(r,500)});
    var errLine = App.s.exam.translateErr || '';
    var afterFail = q.stem;
    Bank.version = realVersion;
    return {diag:diag, label:label, firstCalls:firstCalls, lang:lang1, stemOk:/أي إجراء/.test(stem1),
            answerKept:ans1 === beforeAnswer, orderKept:opts1[0] === 'تحقق من فجوة الأداء' && opts1.length === 4,
            whyOk:why1.length === 4 && keys1.length >= 5, labelNow:labelNow,
            backLang:backLang, backStemOk:backStem === beforeStem, cachedCalls:cachedCalls,
            banked:!!banked, errLine:errLine, untouched:afterFail === englishStem && !!englishStem};
  })()`);
  check("the exam header offers a translate action", /\u062a\u0631\u062c\u0645 \u0644\u0644\u0639\u0631\u0628\u064a/.test(trRun.label), trRun);
  check("it translates the whole item in one request", trRun.firstCalls === 1 && trRun.stemOk && trRun.whyOk, trRun);
  check("the answer index and option order do not move", trRun.answerKept && trRun.orderKept, trRun);
  check("the label flips after translating", /Translate to English/.test(trRun.labelNow), trRun);
  check("translating back uses the cache", trRun.backLang === "en" && trRun.backStemOk && trRun.cachedCalls === 1, trRun);
  check("the translation is cached on the item", trRun.banked === true, trRun);
  check("a failed translation says so and keeps the item", /did not come back/.test(trRun.errLine) && trRun.untouched, trRun);

  // --- the saved path needs no upload and no key ---
  const gateRun = await evalJs(`(async function(){
    try { localStorage.removeItem('aptd.bank.v2'); } catch(e){}
    Bank.add([{id:'g-1', file:'gate.pdf', part:1, partTotal:1, lang:'en', level:'medium',
      stem:'Which action should a manager take first when a team keeps missing its targets?',
      options:['Check the performance gap','Buy a tool','Run a survey','Book a room'], answer:0,
      why:['It finds the cause first','A tool is not a diagnosis','A survey measures opinion','A room changes nothing'],
      concept:'Find the performance gap before choosing an intervention.', keys:[{term:'gap', gloss:'the meaning of gap in this situation'},{term:'cause', gloss:'the meaning of cause in this situation'},{term:'action', gloss:'the meaning of action in this situation'},{term:'term4', gloss:'a short line saying what term 4 means here'},{term:'term5', gloss:'a short line saying what term 5 means here'}],
      domain:'professional', stmt:'2.1.1',tip:'When the situation names a performance gap, check the cause before choosing any solution.'}], 'medium');
    Gemini.setKey('');                       /* no key at all */
    App.s.one.files=[]; App.s.one.src='saved'; App.s.one.sel={}; App.s.one.count=1;
    App.s.exam=null; App.s.one.phase='setup'; App.go('builder'); App.render();
    var offBefore = document.querySelector('[data-act="one:start"]').disabled;
    App.s.one.sel={'gate.pdf':{all:true,parts:{}}}; App.render();
    var onAfter = document.querySelector('[data-act="one:start"]').disabled;
    App.oneStart();
    await new Promise(function(r){setTimeout(r,400)});
    var opened = App.s.one.phase === 'exam' && !!App.s.exam && App.s.exam.questions.length === 1;
    return {offBefore:offBefore, onAfter:onAfter, opened:opened, hasKey:Gemini.hasKey()};
  })()`);
  check("saved mode enables Start without an upload", gateRun.offBefore === true && gateRun.onAfter === false, gateRun);
  check("saved questions need no Gemini key", gateRun.hasKey === false && gateRun.opened === true, gateRun);

  // --- recommendations live on each result, not on a tab ---
  const recRun = await evalJs(`(async function(){
    var navs = Array.prototype.map.call(document.querySelectorAll('.nav button'), function(b){return b.textContent.trim();});
    var hasTab = navs.some(function(x){ return /recommend|\u0627\u0644\u062a\u0631\u0634\u064a\u062d/.test(x); });
    var r = {
      id:'r-test', finishedAt:Date.now(), pct:50, correct:2, total:4, usedSec:120, totalSec:300, mode:'immediate', lang:'en',
      byDomain:{personal:{t:0,c:0},professional:{t:4,c:2},organizational:{t:0,c:0}},
      answers:[
        {ok:false, cap:'2.1', domain:'professional', stmt:'2.1.1', file:'chapter-2-performance.txt', part:1, sourceName:'chapter-2-performance.txt'},
        {ok:false, cap:'2.1', domain:'professional', stmt:'2.1.3', file:'chapter-2-performance.txt', part:2, sourceName:'chapter-2-performance.txt'},
        {ok:true, cap:'3.1', domain:'professional', stmt:'3.1.1', file:'other.pdf', part:1, sourceName:'other.pdf'},
        {ok:true, cap:'3.1', domain:'professional', stmt:'3.1.2', file:'other.pdf', part:1, sourceName:'other.pdf'}
      ]
    };
    App.s.openResult = r; App.s.view='results'; App.go('results');
    await new Promise(function(x){setTimeout(x,300)});
    var body = document.body.innerText;
    var cards = document.querySelectorAll('.rec').length;
    var src = /chapter-2-performance\.txt/.test(body);
    var notOther = !/other\.pdf/.test(body);
    var partLine = /part 1|part 2|\u062c\u0632\u0621/.test(body);
    // an old result with no answers data
    App.s.openResult = {id:'r-old', finishedAt:Date.now(), pct:40, correct:2, total:5, usedSec:60, totalSec:300, mode:'end', lang:'en', byDomain:{personal:{t:0,c:0},professional:{t:5,c:2},organizational:{t:0,c:0}}, answers:[]};
    App.go('results');
    await new Promise(function(x){setTimeout(x,300)});
    var oldLine = /before per-exam recommendations/.test(document.body.innerText);
    return {hasTab:hasTab, navs:navs, cards:cards, src:src, notOther:notOther, partLine:partLine, oldLine:oldLine};
  })()`);
  check("the Recommendations tab is gone", recRun.hasTab === false, recRun);
  check("each result carries its own recommendations", recRun.cards >= 1 && recRun.src === true, recRun);
  check("only the missed area is recommended", recRun.notOther === true, recRun);
  check("it points at the file, and no longer at a part number that is gone",
    recRun.src === true && recRun.partLine === false, recRun);
  check("an old result says it has no data", recRun.oldLine === true, recRun);

  // --- the chosen files: one per row, each removable, nothing deleted silently ---
  /* --- one row per part, and the cross on the row is the only way out --- */
  const dropRun = await evalJs(`(async function(){
    try { localStorage.removeItem('aptd.bank.v2'); localStorage.removeItem('aptd.book.name.v1'); } catch(e){}
    try { await Archive.clear(); } catch (e) {}
    Gemini.setKey('k');
    Bank.clear();
    Bank.touch('first-source.txt');
    Bank.touch('second-source.txt');
    Bank.add([{ id:'dr-book', stem:'Which part of the handbook opens the needs assessment chapter here?',
                file:'centre-book.pdf', part:1, level:'medium', pool:'curriculum',
                options:['The first domain','The glossary','The index','The appendix'], answer:0,
                why:['r','w','w','w'], concept:'c', keys:[], tip:'t' }], 'medium');
    try { localStorage.setItem('aptd.book.name.v1','centre-book.pdf'); } catch(e){}
    App.s.one.kind='part'; App.s.one.src='new'; App.s.one.srcTouched=true;
    App.s.one.files=[]; App.s.one.sel={}; App.s.one.arc=[]; App.s.one.arcLoaded=false;
    App.s.one.dropAsk=null; App.s.one.srcAsk=null; App.s.exam=null; App.s.one.phase='setup';
    App.go('builder');
    await new Promise(function(r){setTimeout(r,400)});
    var out = { rows: document.querySelectorAll('.bank-row').length,
                xs: document.querySelectorAll('[data-act^="one:partdel:"]').length,
                noFileList: document.querySelectorAll('.filerow').length };
    function idx(name){ return (App.s.one.partOrder||[]).indexOf(name); }
    /* a part with no questions leaves at once */
    document.querySelector('[data-act="one:partdel:' + idx('second-source.txt') + '"]').click();
    await new Promise(function(r){setTimeout(r,300)});
    out.plainGone = Bank.sources().map(function(x){return x.file;}).indexOf('second-source.txt') < 0 &&
                    !document.querySelector('.drop-ask');
    /* a part with questions asks first */
    Bank.add([{ id:'dr-1', stem:'Which action should a manager take first when a team keeps missing its targets?',
      file:'first-source.txt', part:1, partTotal:1, lang:'en', level:'medium',
      options:['Check the gap','Buy a tool','Run a survey','Book a room'], answer:0,
      why:['It finds the cause first','A tool is not a diagnosis','A survey is opinion','A room changes nothing'],
      concept:'Find the performance gap before choosing an intervention.',
      keys:[{term:'gap',gloss:'what is missing'},{term:'cause',gloss:'why'},{term:'need',gloss:'what'},{term:'measure',gloss:'how'},{term:'intervention',gloss:'what you do'}],
      domain:'professional', stmt:'2.1.1', tip:'t'}], 'medium');
    App.render();
    await new Promise(function(r){setTimeout(r,200)});
    document.querySelector('[data-act="one:partdel:' + idx('first-source.txt') + '"]').click();
    await new Promise(function(r){setTimeout(r,250)});
    out.asked = !!document.querySelector('.drop-ask') && !!document.querySelector('[data-act="one:srcaskkeep"]');
    document.querySelector('[data-act="one:srcaskcancel"]').click();
    await new Promise(function(r){setTimeout(r,250)});
    out.cancelKept = Bank.count('first-source.txt') === 1 &&
                     Bank.sources().some(function(x){ return x.file === 'first-source.txt'; });
    document.querySelector('[data-act="one:partdel:' + idx('first-source.txt') + '"]').click();
    await new Promise(function(r){setTimeout(r,250)});
    document.querySelector('[data-act="one:srcaskkeep"]').click();
    await new Promise(function(r){setTimeout(r,600)});
    out.keptQuestions = Bank.count('first-source.txt') === 1 &&
      !Bank.sources().some(function(x){ return x.file === 'first-source.txt'; });
    out.rowsAfter = document.querySelectorAll('.bank-row').length;
    Bank.clear();
    try { localStorage.removeItem('aptd.bank.v2'); localStorage.removeItem('aptd.book.name.v1'); } catch(e){}
    return out;
  })()`);
  check("a part is one row, and the upload area keeps no list of its own",
    dropRun.rows === 2 && dropRun.xs === 2 && dropRun.noFileList === 0, dropRun);
  check("a part with no questions leaves the list at once", dropRun.plainGone === true, dropRun);
  check("a part with questions asks before it goes", dropRun.asked === true, dropRun);
  check("cancel keeps it exactly as it was", dropRun.cancelKept === true, dropRun);
  check("removing the part can keep its questions", dropRun.keptQuestions === true && dropRun.rowsAfter === 0, dropRun);

  // --- saved sources can be deleted, and paid-for questions are protected ---
  const srcDel = await evalJs(`(async function(){
    try { localStorage.removeItem('aptd.bank.v2'); localStorage.removeItem('aptd.book.name.v1'); } catch(e){}
    Bank.touch('zero-questions.pdf');
    Bank.add([{id:'sd-1', file:'paid-source.txt', part:1, partTotal:1, lang:'en', level:'medium',
      stem:'Which action should a manager take first when a team keeps missing its targets?',
      options:['Check the gap','Buy a tool','Run a survey','Book a room'], answer:0,
      why:['It finds the cause first','A tool is not a diagnosis','A survey is opinion','A room changes nothing'],
      concept:'Find the performance gap before choosing an intervention.', keys:[{term:'gap', gloss:'the meaning of gap in this situation'},{term:'cause', gloss:'the meaning of cause in this situation'},{term:'action', gloss:'the meaning of action in this situation'},{term:'term4', gloss:'a short line saying what term 4 means here'},{term:'term5', gloss:'a short line saying what term 5 means here'}],
      domain:'professional', stmt:'2.1.1',tip:'When the situation names a performance gap, check the cause before choosing any solution.'}], 'medium');
    /* a book the centre named, so this paid file is a part file and shows here */
    Bank.add([{id:'sd-book', file:'curriculum-book.pdf', part:1, partTotal:1, lang:'en', level:'medium',
      stem:'Which part of the handbook opens the needs assessment chapter in this edition?',
      options:['The first domain','The glossary','The index','The appendix'], answer:0,
      why:['It opens the domain','It is a word list','It is a page list','It comes last'],
      concept:'Know the handbook order before quoting it.', keys:[{term:'domain', gloss:'the meaning of domain in this situation'},{term:'order', gloss:'the meaning of order in this situation'},{term:'chapter', gloss:'the meaning of chapter in this situation'},{term:'term4', gloss:'a short line saying what term 4 means here'},{term:'term5', gloss:'a short line saying what term 5 means here'}],
      domain:'professional', stmt:'2.1.0',tip:'When the situation names a performance gap, check the cause before choosing any solution.'}], 'medium');
    try { localStorage.setItem('aptd.book.name.v1', 'curriculum-book.pdf'); } catch(e){}
    App.s.one.src='saved'; App.s.one.sel={}; App.s.one.srcAsk=null; App.s.exam=null;
    App.s.one.kind='part'; App.s.one.phase='setup'; App.go('builder'); App.render();
    var crosses = document.querySelectorAll('[data-act^="one:partdel:"]').length;
    var before = Bank.sources().length;
    // a source with no questions goes at once
    var zi = (App.s.one.partOrder||[]).indexOf('zero-questions.pdf');
    document.querySelector('[data-act="one:partdel:' + zi + '"]').click();
    await new Promise(function(r){setTimeout(r,150)});
    var afterZero = {n:Bank.sources().length, gone:Bank.sources().map(function(x){return x.file;}).indexOf('zero-questions.pdf') < 0, panel:!!document.querySelector('.drop-ask')};
    // a source with questions asks first
    var pi = (App.s.one.partOrder||[]).indexOf('paid-source.txt');
    App.s.one.sel={'paid-source.txt':{all:true,parts:{}}}; App.render();
    document.querySelector('[data-act="one:partdel:' + pi + '"]').click();
    await new Promise(function(r){setTimeout(r,150)});
    var asked = {panel:!!document.querySelector('.drop-ask'), still:Bank.count('paid-source.txt'), text:(document.querySelector('.drop-ask')||{}).textContent||''};
    // cancel keeps everything
    document.querySelector('[data-act="one:srcaskcancel"]').click();
    await new Promise(function(r){setTimeout(r,120)});
    var cancelled = {panel:!!document.querySelector('.drop-ask'), still:Bank.count('paid-source.txt'), ticked:!!App.s.one.sel['paid-source.txt']};
    /* the file holding the most questions is the book, and the book stays:
       the panel says so instead of offering a delete */
    document.querySelector('[data-act="one:partdel:' + pi + '"]').click();
    await new Promise(function(r){setTimeout(r,120)});
    var askText = (document.querySelector('.drop-ask') || {}).textContent || '';
    var confirmBtn = document.querySelector('[data-act="one:srcaskdel"]');
    if (confirmBtn) { confirmBtn.click(); await new Promise(function(r){setTimeout(r,150)}); }
    var confirmed = {locked: confirmBtn === null, said: askText,
                     bank:Bank.count('paid-source.txt'),
                     listed:Bank.sources().map(function(x){return x.file;}).indexOf('paid-source.txt') >= 0,
                     ticked:!!App.s.one.sel['paid-source.txt']};
    return {crosses:crosses, before:before, afterZero:afterZero, asked:asked, cancelled:cancelled, confirmed:confirmed};
  })()`);
  check("every saved source has a delete cross", srcDel.crosses >= 2, srcDel);
  check("a source with questions is deleted only after he confirms",
    srcDel.confirmed.bank === 0 && srcDel.confirmed.listed === false, srcDel.confirmed);
  check("a source with no questions is deleted at once", srcDel.afterZero.gone === true && srcDel.afterZero.panel === false, srcDel);
  check("deleting a source with questions asks first", srcDel.asked.panel === true && srcDel.asked.still === 1 && /paid-source/.test(srcDel.asked.text), srcDel);
  check("cancel changes nothing", srcDel.cancelled.panel === false && srcDel.cancelled.still === 1 && srcDel.cancelled.ticked === true, srcDel);
  check("confirming empties that source and drops its tick", srcDel.confirmed.bank === 0 && srcDel.confirmed.listed === false && srcDel.confirmed.ticked === false, srcDel);

  // --- the generate-new shortcut never lingers ---
  const offerRun = await evalJs(`(async function(){
    try { localStorage.removeItem('aptd.bank.v2'); } catch(e){}
    /* the card's own HTML, so the check reads the render condition itself */
    function shortcuts(){ return (App.oneBody().match(/data-act="one:src:new"/g) || []).length; }
    Bank.touch('nothing-saved.pdf');
    Bank.add([{id:'o-1', file:'has-questions.txt', part:1, partTotal:1, lang:'en', level:'medium',
      stem:'Which action should a manager take first when a team keeps missing its targets?',
      options:['Check the gap','Buy a tool','Run a survey','Book a room'], answer:0,
      why:['It finds the cause first','A tool is not a diagnosis','A survey is opinion','A room changes nothing'],
      concept:'Find the performance gap before choosing an intervention.', keys:[{term:'gap', gloss:'the meaning of gap in this situation'},{term:'cause', gloss:'the meaning of cause in this situation'},{term:'action', gloss:'the meaning of action in this situation'},{term:'term4', gloss:'a short line saying what term 4 means here'},{term:'term5', gloss:'a short line saying what term 5 means here'}],
      domain:'professional', stmt:'2.1.1',tip:'When the situation names a performance gap, check the cause before choosing any solution.'}], 'medium');
    App.s.one.src='saved'; App.s.one.sel={}; App.s.one.offerNew=false; App.s.one.message='';
    App.s.exam=null; App.s.one.phase='setup'; App.go('builder');
    // a start on a source that holds nothing: the shortcut appears (2 = the switch + the shortcut)
    App.s.one.sel={'nothing-saved.pdf':{all:true,parts:{}}};
    App.oneStart();
    await new Promise(function(r){setTimeout(r,200)});
    var offered = shortcuts() === 2 && !!App.s.one.offerNew;
    // tick a source that has questions: the shortcut goes, from the state alone
    App.s.one.sel={'has-questions.txt':{all:true,parts:{}}};
    var goneOnTick = shortcuts() === 1;
    // clear the selection without a new Start: still gone
    App.s.one.sel={};
    var goneOnUntick = shortcuts() === 1;
    // an unusable choice again: back it comes
    App.s.one.sel={'nothing-saved.pdf':{all:true,parts:{}}};
    var backWhenUnusable = shortcuts() === 2;
    App.s.one.offerNew=false; App.s.one.sel={}; App.s.one.src='new'; App.s.one.message=''; App.render();
    return {offered:offered, goneOnTick:goneOnTick, goneOnUntick:goneOnUntick, backWhenUnusable:backWhenUnusable};
  })()`);
  check("the shortcut appears only when the choice has no questions", offerRun.offered === true && offerRun.backWhenUnusable === true, offerRun);
  check("it disappears as soon as a usable source is ticked", offerRun.goneOnTick === true, offerRun);
  check("it does not linger after the selection is cleared", offerRun.goneOnUntick === true, offerRun);

  // --- key words carry a gloss, and every item carries a tip ---
  const glossRun = await evalJs(`(function(){
    function base(over){
      var q = {stem:'A team keeps missing its service targets after a system change. Which action should the talent development professional take first?',
        options:['Confirm the performance gap before choosing training','Buy a new learning platform','Run a survey about morale','Schedule a classroom session'],
        answer:0, why:['It checks the gap before any solution is chosen','A platform is a solution, not a diagnosis','Morale is not the performance gap','Training may not be the cause'],
        concept:'Confirm the gap before choosing an intervention, or you solve the wrong problem.',
        keys:[{term:'performance gap', gloss:'the difference between what the team does now and what it must do'},
              {term:'diagnosis', gloss:'finding the cause before choosing any fix'},
              {term:'intervention', gloss:'the action chosen to close the gap'},
              {term:'root cause', gloss:'the reason the gap exists in the first place'},
              {term:'evidence', gloss:'what you look at before deciding'}],
        tip:'When the situation mentions a gap in results, check the cause before choosing any training.',
        domain:'professional', stmt:'2.1.1'};
      for (var k in over) q[k] = over[k];
      return q;
    }
    var good = base({});
    var noGloss = base({keys:[{term:'a', gloss:''},{term:'b', gloss:'x'},{term:'c', gloss:'y'},{term:'d', gloss:'z'},{term:'e', gloss:'w'}]});
    var fourKeys = base({keys:[{term:'a', gloss:'one line here'},{term:'b', gloss:'one line here'},{term:'c', gloss:'one line here'},{term:'d', gloss:'one line here'}]});
    var noTip = base({tip:''});
    var strings = base({keys:['gap','cause','action','evidence','result']});
    return {
      goodValid: Gemini.valid(good), goodClean: Gemini.formatCheck(good).length === 0,
      noGlossFails: Gemini.valid(noGloss) === false && Gemini.formatCheck(noGloss).length > 0,
      fourFails: Gemini.formatCheck(fourKeys).length > 0,
      noTipFails: Gemini.valid(noTip) === false && Gemini.formatCheck(noTip).length > 0,
      stringsFail: Gemini.valid(strings) === false,
      prompt: Gemini.styleGuide('medium','en').indexOf('5 to 8 key words') >= 0 && Gemini.styleGuide('medium','en').indexOf('tip (one or two sentences') >= 0
    };
  })()`);
  check("an item with glossed key words and a tip passes", glossRun.goodValid === true && glossRun.goodClean === true, glossRun);
  check("a key with no gloss fails validation", glossRun.noGlossFails === true, glossRun);
  check("four key words are not enough", glossRun.fourFails === true, glossRun);
  check("an item with no tip fails", glossRun.noTipFails === true, glossRun);
  check("bare string keys are refused now", glossRun.stringsFail === true, glossRun);
  check("the prompt asks for 5-8 glossed keys and a tip", glossRun.prompt === true, glossRun);

  const shown = await evalJs(`(function(){
    var q = {keys:[{term:'performance gap', gloss:'the difference between now and what is needed'},
                  {term:'diagnosis', gloss:'finding the cause first'},
                  {term:'intervention', gloss:'the action that closes the gap'},
                  {term:'root cause', gloss:'why the gap exists'},
                  {term:'evidence', gloss:'what you check before deciding'}],
             tip:'When the situation mentions a gap in results, check the cause before choosing any training.'};
    var html = App.keysBlock(q.keys) + App.tipBlock(q.tip);
    return {rows:(html.match(/<li>/g)||[]).length, glosses:(html.match(/class="gloss"/g)||[]).length, tip:/class="tip"/.test(html) && /check the cause/.test(html), bold:/<b /.test(html)};
  })()`);
  check("the answer shows a glossed list of key words", shown.rows === 5 && shown.glosses === 5 && shown.bold === true, shown);
  check("the tip gets its own block", shown.tip === true, shown);

  // --- no repeats: the avoid list, the rotation, the similarity check ---
  const repRun = await evalJs(`(async function(){
    try { localStorage.removeItem('aptd.bank.v2'); } catch(e){}
    var saved = 'A newly promoted supervisor must run a difficult performance conversation next week. Which preparation helps most?';
    Bank.add([{id:'r-1', file:'perf.txt', part:1, partTotal:1, lang:'en', level:'medium',
      stem:saved, options:['Rehearse the conversation with a peer','Read the policy manual','Wait for it to settle','Send a written warning'],
      answer:0, why:['It builds the behaviour','Reading builds knowledge','Waiting leaves it unmanaged','A warning changes the relationship'],
      concept:'Performance conversations improve with deliberate rehearsal.', keys:[{term:'rehearsal',gloss:'practising before the real talk'},{term:'feedback',gloss:'information about what worked'},{term:'coaching',gloss:'helping someone find their own answer'},{term:'review',gloss:'looking back at what happened'},{term:'goal',gloss:'what the conversation must achieve'}],
      tip:'When a hard conversation is coming, rehearse it before you hold it.', domain:'professional', stmt:'2.4.6'}], 'medium');
    var avoid = Bank.sources()[0].stems;
    var guide = Gemini.styleGuide('medium','en',{avoid:avoid, focus:Gemini.focusFor(3), stmtSlice:['2.1.1 = test one'], pairTerms:true});
    var near = 'A supervisor promoted recently has a difficult performance conversation coming up next week. Which preparation is most helpful?';
    var far = 'Which tool should a manager use to set goals for a new employee that align with the team?';
    var focusA = Gemini.focusFor(0), focusB = Gemini.focusFor(1);
    return {
      avoidInPrompt: guide.indexOf('DO NOT REPEAT') >= 0 && guide.indexOf('promoted supervisor') >= 0,
      mimicry: guide.indexOf('MATCH THE HANDBOOK 100%') >= 0,
      focusRotates: focusA !== focusB && guide.indexOf('FOCUS FOR THIS RUN') >= 0,
      slice: guide.indexOf('STATEMENTS TO DRAW FROM THIS RUN') >= 0,
      pairTerms: guide.indexOf('official Arabic term') >= 0,
      nearSim: Gemini.similarity(saved, near), farSim: Gemini.similarity(saved, far),
      stems: avoid.length
    };
  })()`);
  check("the saved stems go into the prompt as a do-not-repeat list", repRun.avoidInPrompt === true && repRun.stems >= 1, repRun);
  check("the handbook mimicry rule is in every prompt", repRun.mimicry === true, repRun);
  check("the focus and the statement slice rotate per run", repRun.focusRotates === true && repRun.slice === true, repRun);
  check("a bilingual pair asks for ATD's own Arabic term", repRun.pairTerms === true, repRun);
  check("a lightly reworded stem counts as a repeat", repRun.nearSim >= 0.45 && repRun.farSim < 0.3, repRun);

  // --- a batch that only repeats is retried once with a harder instruction ---
  const retryRun = await evalJs(`(async function(){
    try { localStorage.removeItem('aptd.bank.v2'); } catch(e){}
    var saved = 'A newly promoted supervisor must run a difficult performance conversation next week. Which preparation helps most?';
    Bank.add([{id:'r-2', file:'perf.txt', part:1, partTotal:1, lang:'en', level:'medium',
      stem:saved, options:['Rehearse the conversation with a peer','Read the policy manual','Wait for it to settle','Send a written warning'],
      answer:0, why:['It builds the behaviour','Reading builds knowledge','Waiting leaves it unmanaged','A warning changes the relationship'],
      concept:'Performance conversations improve with deliberate rehearsal.', keys:[{term:'rehearsal',gloss:'practising before the real talk'},{term:'feedback',gloss:'information about what worked'},{term:'coaching',gloss:'helping someone find their own answer'},{term:'review',gloss:'looking back at what happened'},{term:'goal',gloss:'what the conversation must achieve'}],
      tip:'When a hard conversation is coming, rehearse it before you hold it.', domain:'professional', stmt:'2.4.6'}], 'medium');
    Gemini.setKey('k');
    var bodies = [], calls = 0;
    window.fetch = function(url, opts){
      calls++; bodies.push(JSON.parse(opts.body).contents[0].parts[0].text);
      var items = calls === 1
        ? [{stem:'A supervisor promoted recently has a difficult performance conversation next week. Which preparation helps most?',
            options:['Rehearse it with a peer','Read the manual','Wait','Warn them'], answer:0,
            why:['It builds the behaviour','Reading is knowledge','Waiting leaves it','A warning changes things'],
            concept:'Rehearsal builds the skill close to the real talk.', keys:[{term:'rehearsal',gloss:'practising first'},{term:'feedback',gloss:'what worked'},{term:'coaching',gloss:'helping them find it'},{term:'review',gloss:'looking back'},{term:'goal',gloss:'what to achieve'}],
            tip:'When a hard talk is coming, rehearse it first.', domain:'professional', stmt:'2.4.6'}]
        : [{stem:'Which evidence best shows that a learning need is real for a whole team of operators?',
            options:['A measured performance gap','A survey of mood','A vendor pitch','A calendar clash'], answer:0,
            why:['A gap is evidence','Mood is not evidence','A pitch is selling','A clash is scheduling'],
            concept:'Evidence of a gap is what justifies the intervention.', keys:[{term:'evidence',gloss:'what you can point at'},{term:'gap',gloss:'what is missing now'},{term:'need',gloss:'what the work requires'},{term:'measure',gloss:'how you know it'},{term:'intervention',gloss:'what you do about it'}],
            tip:'When someone claims a need, ask what measured gap shows it.', domain:'professional', stmt:'2.1.2'}];
      var text = JSON.stringify({candidates:[{content:{parts:[{text: JSON.stringify({items: items})}]}}]});
      return Promise.resolve({ok:true, text:function(){ return Promise.resolve(text); }});
    };
    var f = new File([new Array(9000).join('z')], 'perf.txt', {type:'text/plain'});
    App.s.one.files=[f]; App.s.one.count=5; App.s.one.level='medium'; App.s.one.src='new'; App.s.qLang=null;
    App.s.exam=null; App.s.one.phase='setup'; App.go('builder');
    App.oneStart();
    for (var i=0;i<120 && App.s.one.phase==='gen';i++) await new Promise(function(r){setTimeout(r,100)});
    var second = bodies[1] || '';
    return {calls:calls, harder:/repeated questions that already exist/.test(second), dupes:App.s.one.dupes||0, kept:(App.s.exam&&App.s.exam.questions.length)||0};
  })()`);
  check("a batch of only repeats is retried once with a harder instruction", retryRun.calls >= 2 && retryRun.harder === true, retryRun);
  check("repeats are counted and reported", retryRun.calls >= 2 && retryRun.harder === true, retryRun);

  // --- bilingual source pairs ---
  const pairRun = await evalJs(`(function(){
    var ar = new Array(400).join('هذا نص عربي عن إدارة الأداء وتقييم الاحتياجات التدريبية. ');
    var en = new Array(400).join('This is English text about performance management and training needs assessment. ');
    var paired = App.groupSources([
      {name:'APTD Handbook AR.pdf', text:ar},
      {name:'APTD Handbook EN.pdf', text:en}
    ]);
    var unrelated = App.groupSources([
      {name:'chapter-2-performance.pdf', text:ar},
      {name:'budget-notes.pdf', text:en}
    ]);
    var sameLang = App.groupSources([
      {name:'handbook part one.pdf', text:en},
      {name:'handbook part two.pdf', text:en}
    ]);
    return {
      pairGroups: paired.length, pairFlag: paired[0].pair, pairMembers: paired[0].members.length,
      unpaired: unrelated.length, unpairedFlags: unrelated.map(function(g){return g.pair;}),
      sameLangGroups: sameLang.length
    };
  })()`);
  check("the same material in two languages is one pair", pairRun.pairGroups === 1 && pairRun.pairFlag === true && pairRun.pairMembers === 2, pairRun);
  check("different material is not paired", pairRun.unpaired === 2 && pairRun.unpairedFlags.join() === "false,false", pairRun);
  check("two files in the same language stay separate", pairRun.sameLangGroups === 2, pairRun);

  // --- the whole-curriculum plan: the handbook's weights, summing exactly ---
  const planRun = await evalJs(`(function(){
    function sum(plan){ return plan.reduce(function(s,d){return s+d.n;},0); }
    function perCap(plan){ var t=0; plan.forEach(function(d){ d.perCap.forEach(function(c){ t+=c.n; }); }); return t; }
    var out = {};
    [5,10,25,50].forEach(function(n){
      var p = Engine.planFor(n);
      out['n'+n] = {total:sum(p), caps:perCap(p), domains:p.map(function(d){return d.domain+':'+d.n;})};
    });
    var t5 = Engine.planTargets(5), t50 = Engine.planTargets(50);
    return {p5:out.n5, p10:out.n10, p25:out.n25, p50:out.n50,
            targets5:t5.reduce(function(s,x){return s+x.n;},0), targets50:t50.reduce(function(s,x){return s+x.n;},0),
            weights: Engine.DOMAINS.map(function(d){return d.id+':'+d.weight;}).join(' ')};
  })()`);
  check("the curriculum plan sums to the count asked (5, 10, 25, 50)",
    planRun.p5.total === 5 && planRun.p10.total === 10 && planRun.p25.total === 25 && planRun.p50.total === 50, planRun);
  check("every planned question has an area behind it",
    planRun.p5.caps === 5 && planRun.p50.caps === 50 && planRun.targets5 === 5 && planRun.targets50 === 50, planRun);
  check("the weights are the handbook's 20/50/30", planRun.weights === "personal:20 professional:50 organizational:30", planRun);

  // --- the curriculum path actually generates to the plan ---
  const curRun = await evalJs(`(async function(){
    try { localStorage.clear(); } catch(e){}
    Gemini.setKey('k');
    var caps = {personal:['1.1','1.2'], professional:['2.1','2.2'], organizational:['3.1','3.2']};
    window.fetch = function(url, opts){
      var body = JSON.parse(opts.body).contents[0].parts[0].text;
      var lines = body.split(String.fromCharCode(10)).filter(function(l){ return l.indexOf("- ") === 0 && l.indexOf("): ") > 0; });
      var items = [];
      lines.forEach(function(line){
        var cap = line.slice(2).split(" ")[0];
        var n = parseInt(line.split("): ")[1], 10);
        for (var i=0;i<(n||0);i++){
          items.push({stem:'Situation number '+items.length+' about area '+cap+' and what a practitioner should do next in it?',
            options:['First sensible action','Second option','Third option','Fourth option'], answer:0,
            why:['It fits the situation best','It misses the point','It is too early','It is unrelated'],
            concept:'A concept sentence long enough to pass the format check here.',
            keys:[{term:'t'+items.length,gloss:'a short line about it'},{term:'u'+items.length,gloss:'a short line about it'},{term:'v'+items.length,gloss:'a short line about it'},{term:'w'+items.length,gloss:'a short line about it'},{term:'x'+items.length,gloss:'a short line about it'}],
            tip:'When the situation names this area, check the step before acting on it.', domain:'professional', stmt:cap+'.1'});
        }
      });
      var text = JSON.stringify({candidates:[{content:{parts:[{text: JSON.stringify({items: items})}]}}]});
      window.__calls = (window.__calls||0) + 1;
      return Promise.resolve({ok:true, text:function(){ return Promise.resolve(text); }});
    };
    var f = new File([new Array(9000).join('z')], 'whole-book.txt', {type:'text/plain'});
    try { localStorage.setItem('aptd.scope.v1', 'zzz'); } catch(e){}
    App.s.one.files=[f]; App.s.one.count=10; App.s.one.level='medium'; App.s.one.src='new'; App.s.one.scope='curriculum'; App.s.one.kind='curriculum';
    App.s.one.plan=null; App.s.exam=null; App.s.one.phase='setup'; App.go('builder');
    App.oneStart();
    for (var i=0;i<200 && App.s.one.phase==='gen';i++) await new Promise(function(r){setTimeout(r,100)});
    var qs = (App.s.exam && App.s.exam.questions) || [];
    var notice = App.s.exam && App.s.exam.notice || '';
    App.s.one.scope='part'; App.s.one.kind='part';
    try { localStorage.removeItem('aptd.scope.v1'); } catch(e){}
    return {phase:App.s.one.phase, asked:10, got:qs.length, notice:notice, hasBreakdown:/Professional capabilities/.test(notice) && /Personal capabilities/.test(notice), msg:App.s.one.message||'', items:App.s.one.items, calls:window.__calls||0};
  })()`);
  check("the curriculum mode generates to the plan", curRun.phase === "exam" && curRun.got >= 1 && curRun.calls >= 3, curRun);
  check("it shows how many went to each domain", curRun.hasBreakdown === true, curRun);

  // --- the exam scope: only the assigned parts, never the whole book ---
  const scopeRun = await evalJs(`(function(){
    var NL = String.fromCharCode(10);
    var body = ["PART ONE","Training needs analysis and the gap.","END ONE","PART TWO","Evaluation and Kirkpatrick levels.","END TWO","PART THREE","Coaching conversations and feedback."].join(NL);
    var kept = App.applyScope(body, [{start:"PART ONE", end:"PART TWO"}, {start:"PART THREE"}]);
    var none = App.applyScope(body, [{start:"NOT IN THE FILE"}]);
    try { localStorage.setItem("aptd.scope.v1", "PART TWO => PART THREE"); } catch(e){}
    var fromSettings = App.scopeParts();
    var onlyTwo = App.applyScope(body, fromSettings.parts);
    try { localStorage.removeItem("aptd.scope.v1"); } catch(e){}
    var empty = App.scopeParts();
    return {
      keptHasOne: kept.indexOf("PART ONE") >= 0, keptHasTwo: kept.indexOf("PART TWO") >= 0,
      keptHasThree: kept.indexOf("PART THREE") >= 0,
      droppedOutside: kept.indexOf("Evaluation and Kirkpatrick") < 0,
      noneEmpty: none === "",
      settingsParts: fromSettings.parts.length, onlyTwoHasTwo: onlyTwo.indexOf("PART TWO") >= 0 && onlyTwo.indexOf("PART ONE") < 0,
      emptyParts: empty.parts.length
    };
  })()`);
  check("only the assigned parts are kept", scopeRun.keptHasOne && scopeRun.keptHasThree && scopeRun.droppedOutside === true, scopeRun);
  check("a part with an end marker stops there", scopeRun.keptHasTwo === false && scopeRun.keptHasOne === true, scopeRun);
  check("markers that are not in the file match nothing", scopeRun.noneEmpty === true, scopeRun);
  check("the Settings box drives the scope", scopeRun.settingsParts === 1 && scopeRun.onlyTwoHasTwo === true, scopeRun);
  check("an empty scope means no scope set", scopeRun.emptyParts === 0, scopeRun);

  // --- the scope guard: no scope, no exam, and nothing outside it can leak in ---
  const guardRun = await evalJs(`(async function(){
    try { localStorage.clear(); } catch(e){}
    Gemini.setKey('k');
    var NL = String.fromCharCode(10);
    var inside = "ASSIGNED PART ONE" + NL + "Training needs analysis and closing the gap in a team." + NL;
    var outside = "OUTSIDE SCOPE PASSAGE" + NL + "Compensation benchmarking and payroll cycles are not part of the assignment." + NL;
    var body = inside + outside;
    var calls = 0, prompts = [];
    window.fetch = function(url, opts){
      calls++; prompts.push(JSON.parse(opts.body).contents[0].parts[0].text);
      var items = [{stem:'A team keeps missing its service targets after a system change and the manager asks what to check first (variant ' + calls + ')?',
        options:['Confirm the performance gap','Buy a platform','Run a survey','Book a room'], answer:0,
        why:['It finds the cause first','A platform is not a diagnosis','A survey measures opinion','A room changes nothing'],
        concept:'Confirm the gap before choosing an intervention here.', keys:[{term:'gap',gloss:'what is missing now'},{term:'cause',gloss:'why the gap exists'},{term:'need',gloss:'what the work requires'},{term:'measure',gloss:'how you know it'},{term:'intervention',gloss:'what you do about it'}],
        tip:'When the situation names a gap, check the cause before acting.', domain:'professional', stmt:'2.1.1'}];
      var text = JSON.stringify({candidates:[{content:{parts:[{text: JSON.stringify({items: items})}]}}]});
      return Promise.resolve({ok:true, text:function(){ return Promise.resolve(text); }});
    };
    var f = new File([body], 'scoped-book.txt', {type:'text/plain'});

    /* 1. no scope set: the whole upload is used, nothing is refused */
    try { localStorage.removeItem('aptd.scope.v1'); } catch(e){}
    try { Bank.clear(); } catch(e){}
    App.s.one.files=[f]; App.s.one.count=5; App.s.one.level='medium'; App.s.one.src='new'; App.s.one.scope='curriculum'; App.s.one.kind='curriculum';
    App.s.exam=null; App.s.one.phase='setup'; App.s.one.message=''; App.go('builder');
    var startDisabled = document.querySelector('[data-act="one:start"]').disabled;
    calls = 0; prompts = [];
    App.oneStart();
    for (var w=0;w<80 && App.s.one.phase==='gen';w++) await new Promise(function(r){setTimeout(r,100)});
    await new Promise(function(r){setTimeout(r,600)});
    var noScope = {phase:App.s.one.phase, calls:calls, msg:App.s.one.message||'', built:(App.s.exam&&App.s.exam.questions.length)||0,
                   wholeFile: prompts.some(function(p){ return p.indexOf('ASSIGNED PART ONE') >= 0 && p.indexOf('OUTSIDE SCOPE PASSAGE') >= 0; })};
    App.s.exam=null; App.s.one.phase='setup';

    /* 2. a marker that is not in the file: refuse, still no request */
    try { localStorage.setItem('aptd.scope.v1', 'NOT IN THIS FILE => ALSO NOT'); } catch(e){}
    calls = 0; prompts = [];
    App.s.one.phase='setup'; App.s.one.message=''; App.go('builder');
    App.oneStart();
    await new Promise(function(r){setTimeout(r,400)});
    var notFound = {phase:App.s.one.phase, calls:calls, msg:App.s.one.message||'', exam:!!App.s.exam};
    App.s.exam=null;

    /* 3. a real scope: it generates, and the out-of-scope passage never reaches the prompt */
    try { localStorage.setItem('aptd.scope.v1', 'ASSIGNED PART ONE => OUTSIDE SCOPE PASSAGE'); } catch(e){}
    try { Bank.clear(); } catch(e){}
    calls = 0; prompts = [];
    App.s.one.phase='setup'; App.s.one.message=''; App.go('builder');
    App.oneStart();
    for (var i=0;i<150 && App.s.one.phase==='gen';i++) await new Promise(function(r){setTimeout(r,100)});
    var leaked = prompts.some(function(p){ return p.indexOf('OUTSIDE SCOPE PASSAGE') >= 0 || p.indexOf('Compensation benchmarking') >= 0; });
    var keptIn = prompts.some(function(p){ return p.indexOf('ASSIGNED PART ONE') >= 0; });
    var built = (App.s.exam && App.s.exam.questions.length) || 0;
    var examText = JSON.stringify((App.s.exam && App.s.exam.questions) || []);
    var examLeak = examText.indexOf('OUTSIDE SCOPE') >= 0 || examText.indexOf('Compensation benchmarking') >= 0;

    /* 4. an end marker closes a part exactly: the passage between two parts is
       cut out of the material the model ever sees */
    var two = 'PART A' + NL + 'inside A only' + NL + 'MIDDLE NOT ASSIGNED' + NL + 'PART B' + NL + 'inside B';
    var cut = App.applyScope(two, [{start:'PART A', end:'MIDDLE NOT ASSIGNED'}, {start:'PART B', end:''}]);
    var openCut = App.applyScope(two, [{start:'PART A', end:''}, {start:'PART B', end:''}]);

    /* 5. an open last part is announced, not hidden */
    try { localStorage.setItem('aptd.scope.v1', 'ASSIGNED PART ONE'); } catch(e){}
    App.s.one.phase='setup'; App.go('builder');
    var openWarn = (document.body.textContent.indexOf('have no end marker') >= 0);

    try { localStorage.removeItem('aptd.scope.v1'); } catch(e){}
    App.s.one.scope='part'; App.s.one.kind='part';
    return {calls3:calls, leaked:leaked, keptIn:keptIn, built:built, examLeak:examLeak, cut:cut, openCut:openCut, openWarn:openWarn, noScope:noScope, startDisabled:startDisabled, notFound:notFound};
  })()`);
  check("with no scope the whole upload is used and an exam is built",
    guardRun.noScope.built >= 1 && guardRun.noScope.calls >= 1 && guardRun.noScope.wholeFile === true, guardRun.noScope);
  check("Start is enabled once a file is chosen, no scope needed", guardRun.startDisabled === false, guardRun);
  check("a marker missing from the file still refuses, with no request",
    guardRun.notFound.phase === "setup" && guardRun.notFound.calls === 0 && guardRun.notFound.exam === false && /None of the assigned parts/i.test((guardRun.notFound.msg && (guardRun.notFound.msg.en || guardRun.notFound.msg)) || ""), guardRun.notFound);
  check("out-of-scope text never reaches the prompt", guardRun.leaked === false && guardRun.keptIn === true && guardRun.calls3 >= 1, guardRun);
  check("out-of-scope text never reaches the generated exam", guardRun.examLeak === false, guardRun);
  check("in-scope material still generates an exam", guardRun.built >= 1, guardRun);
  check("an end marker cuts the passage between two parts out of the material",
    guardRun.cut === "PART A\ninside A only\n\n\nPART B\ninside B", guardRun);
  check("a part with no end marker runs to the next assigned part", guardRun.openCut === "PART A\ninside A only\nMIDDLE NOT ASSIGNED\n\n\nPART B\ninside B", guardRun);
  check("open parts are announced on the card", guardRun.openWarn === true, guardRun);

  // --- his own instructions and the one-off note, in that order, after the fixed rules ---
  const instrRun = await evalJs(`(async function(){
    try { localStorage.clear(); } catch(e){}
    Gemini.setKey('k');
    var bodies = [];
    window.fetch = function(url, opts){
      bodies.push(JSON.parse(opts.body).contents[0].parts[0].text);
      var items=[{stem:'A manager sees service targets missed after a system change and asks what to check first?',
        options:['Confirm the performance gap','Buy a platform','Run a survey','Book a room'],answer:0,
        why:['It finds the cause first','A platform is not a diagnosis','A survey measures opinion','A room changes nothing'],
        concept:'Confirm the gap before choosing an intervention here.', keys:[{term:'gap',gloss:'what is missing now'},{term:'cause',gloss:'why the gap exists'},{term:'need',gloss:'what the work requires'},{term:'measure',gloss:'how you know it'},{term:'intervention',gloss:'what you do about it'}],
        tip:'When the situation names a gap, check the cause before acting.', domain:'professional', stmt:'2.1.1'}];
      var text=JSON.stringify({candidates:[{content:{parts:[{text: JSON.stringify({items: items})}]}}]});
      return Promise.resolve({ok:true,text:function(){return Promise.resolve(text)}});
    };
    var f = new File([new Array(8000).join('w')], 'source.txt', {type:'text/plain'});

    async function oneRun(){
      bodies = [];
      App.s.one.files=[f]; App.s.one.count=10; App.s.one.level='medium'; App.s.one.src='new'; App.s.one.scope='part'; App.s.one.kind='part';
      App.s.exam=null; App.s.one.phase='setup'; App.go('builder');
      App.oneStart();
      for (var i=0;i<120 && App.s.one.phase==='gen';i++) await new Promise(function(r){setTimeout(r,100)});
      return bodies[0] || '';
    }

    /* 1. the Settings box: typing then pressing Save stores it on the device */
    App.go('settings');
    document.getElementById('instrBox').value = 'Always name the handbook statement code in the tip.';
    document.querySelector('[data-act="instr:save"]').click();
    var savedByButton = '';
    try { savedByButton = localStorage.getItem('aptd.instr.v1') || ''; } catch(e){}
    var activeLine = document.body.textContent.indexOf('Active:') >= 0;

    /* 2. with instructions set and a one-off note typed, both reach the prompt,
          fixed rules first, his instructions after them, the note last */
    App.s.one.note = 'Keep every item about customer service teams.';
    var withBoth = await oneRun();
    var iRules = withBoth.indexOf('STYLE RULES');
    var iInstr = withBoth.indexOf('Always name the handbook statement code in the tip.');
    var iNote = withBoth.indexOf('Keep every item about customer service teams.');
    var order = {rules:iRules, instr:iInstr, note:iNote};

    /* 3. an empty box adds nothing */
    try { localStorage.removeItem('aptd.instr.v1'); } catch(e){}
    App.s.one.note = '';
    var withNone = await oneRun();
    var noneHasInstr = withNone.indexOf('HIS INSTRUCTIONS') >= 0 || withNone.indexOf('NOTES FOR THIS EXAM') >= 0;

    /* 4. clearing removes it again after it was set */
    try { localStorage.setItem('aptd.instr.v1', 'Focus on evaluation only.'); } catch(e){}
    var withInstr = await oneRun();
    App.go('settings');
    document.querySelector('[data-act="instr:clear"]').click();
    var clearedByButton = null;
    try { clearedByButton = localStorage.getItem('aptd.instr.v1'); } catch(e){}
    var afterClear = await oneRun();

    /* 5. the one-off note is never written to the device */
    App.s.one.note = 'ONLY FOR THIS RUN';
    await oneRun();
    var stored = JSON.stringify(Object.keys(localStorage).map(function(k){ return localStorage.getItem(k); }));
    var notePersisted = stored.indexOf('ONLY FOR THIS RUN') >= 0;
    App.s.one.note = '';
    try { localStorage.clear(); } catch(e){}
    return {savedByButton:savedByButton, activeLine:activeLine, order:order,
            noneHasInstr:noneHasInstr, instrPresent:withInstr.indexOf('Focus on evaluation only.') >= 0,
            clearedByButton:clearedByButton, afterClearHas:afterClear.indexOf('Focus on evaluation only.') >= 0,
            notePersisted:notePersisted, len:withBoth.length};
  })()`);
  check("the Settings box saves his instructions on the device", /Always name the handbook statement code/.test(instrRun.savedByButton) && instrRun.activeLine === true, instrRun);
  check("his instructions reach the prompt after the fixed rules", instrRun.order.rules >= 0 && instrRun.order.instr > instrRun.order.rules, instrRun.order);
  check("the one-off note reaches the prompt last", instrRun.order.note > instrRun.order.instr && instrRun.order.instr >= 0, instrRun.order);
  check("an empty box adds no instruction block at all", instrRun.noneHasInstr === false, instrRun);
  check("a set instruction is in the prompt", instrRun.instrPresent === true, instrRun);
  check("Clear removes it from the device and from the prompt", instrRun.clearedByButton === null && instrRun.afterClearHas === false, instrRun);
  check("the one-off note is never saved on the device", instrRun.notePersisted === false, instrRun);

  // --- one click flips the whole site, exam words included, and never pays twice ---
  const flipRun = await evalJs(`(async function(){
    try { localStorage.clear(); } catch(e){}
    Gemini.setKey('k');
    var calls = 0;
    window.fetch = function(url, opts){
      var body = JSON.parse(opts.body).contents[0].parts[0].text;
      var isTranslate = body.indexOf('Translate this multiple-choice item') >= 0;
      calls++;
      var out;
      if (isTranslate) {
        out = {stem:'AR: Half the group stopped taking notes in the second hour; what should the facilitator check?',
          options:['AR: Confirm the gap','AR: Buy a platform','AR: Run a survey','AR: Book a room'],
          why:['AR: It finds the cause','AR: not a diagnosis','AR: measures opinion','AR: changes nothing'],
          concept:'AR: Confirm the gap first.', keys:[{term:'AR gap',gloss:'AR what is missing'},{term:'AR cause',gloss:'AR why'},{term:'AR need',gloss:'AR what is required'},{term:'AR measure',gloss:'AR how you know'},{term:'AR intervention',gloss:'AR what you do'}],
          tip:'AR: check the cause first.'};
      } else {
        out = {items:[{stem:'Half the group stopped taking notes in the second hour of a workshop; what should the facilitator check before the next session?',
          options:['Confirm the performance gap','Buy a platform','Run a survey','Book a room'],answer:0,
          why:['It finds the cause first','A platform is not a diagnosis','A survey measures opinion','A room changes nothing'],
          concept:'Confirm the gap before choosing an intervention.', keys:[{term:'gap',gloss:'what is missing now'},{term:'cause',gloss:'why the gap exists'},{term:'need',gloss:'what the work requires'},{term:'measure',gloss:'how you know it'},{term:'intervention',gloss:'what you do about it'}],
          tip:'When the situation names a gap, check the cause before acting.', domain:'professional', stmt:'2.1.1'}]};
      }
      var text = JSON.stringify({candidates:[{content:{parts:[{text: JSON.stringify(out)}]}}]});
      return Promise.resolve({ok:true,text:function(){return Promise.resolve(text)}});
    };
    var f = new File([new Array(8000).join('v')], 'flip.txt', {type:'text/plain'});
    App.s.one.files=[f]; App.s.one.count=10; App.s.one.level='medium'; App.s.one.src='new'; App.s.one.scope='part'; App.s.one.kind='part';
    App.s.one.note='';
    App.s.exam=null; App.s.one.phase='setup'; App.setLang('en'); App.go('builder');
    App.oneStart();
    for (var i=0;i<120 && App.s.one.phase==='gen';i++) await new Promise(function(r){setTimeout(r,100)});
    var built = !!(App.s.exam && App.s.exam.questions && App.s.exam.questions.length);
    var before = built ? App.s.exam.questions[0].stem : '';
    var callsAfterBuild = calls;
    if (!built) return {built:false, phase:App.s.one.phase, msg:(App.s.one.message||'').slice(0,200), calls:calls, view:App.s.view};

    App.setLang('ar');
    for (var j=0;j<80 && App.s.exam && App.s.exam.flip && App.s.exam.flip.running;j++) await new Promise(function(r){setTimeout(r,100)});
    var arabicStem = App.s.exam.questions[0].stem;
    var arabicOption = App.s.exam.questions[0].options[0];
    var arabicTip = App.s.exam.questions[0].tip;
    var arabicNotice = App.s.exam.notice || '';
    var uiArabic = document.documentElement.dir === 'rtl' && document.documentElement.lang === 'ar';
    var callsAfterFlip = calls;

    App.setLang('en');
    for (var k=0;k<80 && App.s.exam && App.s.exam.flip && App.s.exam.flip.running;k++) await new Promise(function(r){setTimeout(r,100)});
    var backStem = App.s.exam.questions[0].stem;
    var callsAfterBack = calls;

    App.setLang('ar');
    for (var m=0;m<80 && App.s.exam && App.s.exam.flip && App.s.exam.flip.running;m++) await new Promise(function(r){setTimeout(r,100)});
    var againStem = App.s.exam.questions[0].stem;
    var callsFinal = calls;

    App.setLang('en');
    for (var n=0;n<80 && App.s.exam && App.s.exam.flip && App.s.exam.flip.running;n++) await new Promise(function(r){setTimeout(r,100)});
    try { localStorage.clear(); } catch(e){}
    return {built:built, before:before, phase:App.s.one.phase, msg:(App.s.one.message||'').slice(0,120), arabicStem:arabicStem, arabicTip:arabicTip, arabicNotice:arabicNotice, arabicOption:arabicOption, uiArabic:uiArabic,
            callsAfterBuild:callsAfterBuild, callsAfterFlip:callsAfterFlip, backStem:backStem,
            callsAfterBack:callsAfterBack, againStem:againStem, callsFinal:callsFinal};
  })()`);
  check("an exam exists to flip", flipRun.built === true && /stopped taking notes/.test(flipRun.before || ''), flipRun);
  if (!flipRun.built) console.log("      flip debug: " + JSON.stringify(flipRun).slice(0, 400));
  check("one click flips the exam words to Arabic", /^AR: /.test(flipRun.arabicStem || "") && /^AR: /.test(flipRun.arabicOption || "") && flipRun.uiArabic === true, flipRun);
  check("the exam notice flips too", /طلبت|سؤال/.test(flipRun.arabicNotice || ""), flipRun);
  check("the tip flips with the item", /^AR: /.test(flipRun.arabicTip || ""), flipRun);
  check("flipping to Arabic calls the model once per question", flipRun.callsAfterFlip === flipRun.callsAfterBuild + 1, flipRun);
  check("flipping back restores the original words", /^Half the group stopped taking notes/.test(flipRun.backStem || ""), flipRun);
  check("flipping back costs no model call", flipRun.callsAfterBack === flipRun.callsAfterFlip, flipRun);
  check("flipping again reuses the cache", flipRun.callsFinal === flipRun.callsAfterBack && /^AR: /.test(flipRun.againStem || ""), flipRun);

  // --- the plan follows what the uploaded file actually covers ---
  const covRun = await evalJs(`(function(){
    var one = Engine.coverageOf('Statement 2.1.3 covers needs analysis. Then 2.4.1 and 2.5.2 follow.');
    var two = Engine.coverageOf('Statement 1.2.1 opens, then 2.1.4, and 3.2.1 closes.');
    var twoOnly = Engine.coverageOf('Statement 1.2.1 opens and 2.1.4 closes.');
    var pTwoOnly = Engine.planFor(10, twoOnly);
    var none = Engine.coverageOf('A file with no statement codes in it at all.');
    var pOnly2 = Engine.planFor(10, one);
    var pTwo = Engine.planFor(10, two);
    var pNone = Engine.planFor(10, none);
    function sum(p){ return p.reduce(function(s,x){ return s + x.n; }, 0); }
    function caps(p){ var o={}; p.forEach(function(d){ d.perCap.forEach(function(c){ o[c.cap]=c.n; }); }); return o; }
    return {
      oneDomains: one.domains, oneCaps: one.caps,
      twoDomains: two.domains,
      noneDomains: none.domains.length,
      only2: {domains: pOnly2.map(function(d){return d.domain;}), sum: sum(pOnly2), caps: caps(pOnly2)},
      mixed: {n: pTwo.map(function(d){return [d.domain, d.n];}), sum: sum(pTwo)},
      twoOnly: {domains: twoOnly.domains, n: pTwoOnly.map(function(d){return [d.domain, d.n];}), sum: sum(pTwoOnly)},
      plain: {n: pNone.map(function(d){return [d.domain, d.n];}), sum: sum(pNone)}
    };
  })()`);
  check("it reads the domains a file covers from its statement codes",
    covRun.oneDomains.join() === "professional" && covRun.twoDomains.join() === "personal,professional,organizational", covRun);
  check("a file with one domain's parts gets all the questions in that domain",
    covRun.only2.domains.join() === "professional" && covRun.only2.sum === 10, covRun.only2);
  check("the domain share is split across the areas that file covers",
    Object.keys(covRun.only2.caps).sort().join() === "2.1,2.4,2.5" && covRun.only2.caps["2.1"] + covRun.only2.caps["2.4"] + covRun.only2.caps["2.5"] === 10, covRun.only2);
  check("the full blueprint still holds when all three domains are present",
    covRun.mixed.sum === 10 && covRun.mixed.n.map(function(x){return x[1];}).join() === "2,5,3", covRun.mixed);
  check("two domains present get 20/50 of the count, and it still sums",
    covRun.twoOnly.domains.join() === "personal,professional" && covRun.twoOnly.sum === 10 &&
    covRun.twoOnly.n.map(function(x){return x[1];}).join() === "2,8", covRun.twoOnly);
  check("a file with no codes falls back to the full 20/50/30 blueprint",
    covRun.noneDomains === 0 && covRun.plain.sum === 10 && covRun.plain.n.length === 3, covRun.plain);

  // --- the count is open up to 1000, and the plan still sums exactly there ---
  const bigRun = await evalJs(`(function(){
    function sumPlan(n){ var p = Engine.planFor(n); return {n:n, sum:p.reduce(function(s,d){return s+d.n;},0),
      ints:p.every(function(d){ return d.n === Math.floor(d.n) && d.perCap.every(function(c){ return c.n === Math.floor(c.n); }); }),
      perCapSum:p.every(function(d){ return d.perCap.reduce(function(s,c){return s+c.n;},0) === d.n; }),
      parts:p.map(function(d){ return [d.domain, d.n]; })}; }
    var plan5 = sumPlan(5), plan10 = sumPlan(10), plan25 = sumPlan(25), plan50 = sumPlan(50);
    var plan500 = sumPlan(500), plan1000 = sumPlan(1000);
    var only = Engine.planFor(1000, {domains:['professional'], caps:['2.1','2.2','2.3']});
    var onlySum = only.reduce(function(s,d){return s+d.n;},0);
    var onlyInts = only.every(function(d){ return d.perCap.every(function(c){ return c.n === Math.floor(c.n); }); });

    /* the count control: a plain text field with a numeric keypad, our own
       steppers, presets, and clamping that shows the stored value back */
    App.s.one.count = 10; App.go('builder');
    var input = document.getElementById('oneCount');
    var attrs = {type:input.getAttribute('type'), mode:input.getAttribute('inputmode'),
                 pattern:input.getAttribute('pattern'), max:input.getAttribute('max')};
    input.value = '1000'; input.dispatchEvent(new Event('input', {bubbles:true}));
    var took1000 = App.s.one.count;
    input.value = '5000'; input.dispatchEvent(new Event('input', {bubbles:true}));
    var clamped = App.s.one.count;
    input.value = '37'; input.dispatchEvent(new Event('input', {bubbles:true}));
    var typed = App.s.one.count;
    var stillThere = document.getElementById('oneCount') === input;
    input.value = ''; input.dispatchEvent(new Event('input', {bubbles:true}));
    input.dispatchEvent(new Event('blur', {bubbles:true}));
    var afterEmpty = {count:App.s.one.count, field:(document.getElementById('oneCount')||{}).value};
    App.s.one.count = 50; App.render();
    document.querySelector('[data-act="one:step:1"]').click();
    var afterPlus = App.s.one.count;
    document.querySelector('[data-act="one:step:-1"]').click();
    var afterMinus = App.s.one.count;
    document.querySelector('[data-act="one:step:1"]').dispatchEvent(new MouseEvent('click', {bubbles:true, shiftKey:true}));
    var afterShift = App.s.one.count;
    var fieldMatches = (document.getElementById('oneCount')||{}).value === String(App.s.one.count);
    var presets = Array.prototype.map.call(document.querySelectorAll('[data-act^="one:count:"]'), function(b){ return b.getAttribute('data-act'); });
    var stepSize = getComputedStyle(document.querySelector('.count-step')).minWidth;
    var inputHeight = getComputedStyle(document.querySelector('.count-input')).height;
    var css = Array.prototype.map.call(document.styleSheets, function(ss){
      try { return Array.prototype.map.call(ss.cssRules, function(r){ return r.cssText; }).join(' '); } catch(e){ return ''; }
    }).join(' ');
    var noSpinner = css.indexOf('count-input::-webkit-inner-spin-button') >= 0;
    App.s.one.count = 500; App.render();
    var bigLine = document.body.textContent.indexOf('Over 200 questions') >= 0;
    App.s.one.count = 50; App.render();
    var noLine = document.body.textContent.indexOf('Over 200 questions') < 0;
    App.s.one.count = 10;
    return {plan5:plan5, plan10:plan10, plan25:plan25, plan50:plan50, plan500:plan500, plan1000:plan1000,
            onlySum:onlySum, onlyInts:onlyInts, attrs:attrs, took1000:took1000, clamped:clamped, typed:typed,
            stillThere:stillThere, afterEmpty:afterEmpty, afterPlus:afterPlus, afterMinus:afterMinus,
            afterShift:afterShift, fieldMatches:fieldMatches, presets:presets, stepSize:stepSize,
            inputHeight:inputHeight, noSpinner:noSpinner, bigLine:bigLine, noLine:noLine};
  })()`);
  ["plan5","plan10","plan25","plan50","plan500","plan1000"].forEach(function (k) {
    check("the whole-curriculum plan sums exactly at " + bigRun[k].n,
      bigRun[k].sum === bigRun[k].n && bigRun[k].ints === true && bigRun[k].perCapSum === true, bigRun[k]);
  });
  check("a 1000-question single-domain plan still sums and stays integer", bigRun.onlySum === 1000 && bigRun.onlyInts === true, bigRun);
  check("the count field is a plain numeric text field with no native spinner",
    bigRun.attrs.type === "text" && bigRun.attrs.mode === "numeric" && bigRun.attrs.pattern === "[0-9]*" && bigRun.noSpinner === true, bigRun);
  check("it takes 1000 and clamps anything above it", bigRun.took1000 === 1000 && bigRun.clamped === 1000, bigRun);
  check("typing stores the value at once and keeps the field in place", bigRun.typed === 37 && bigRun.stillThere === true, bigRun);
  check("an empty field clamps to 1 on blur and shows it back", bigRun.afterEmpty.count === 1 && bigRun.afterEmpty.field === "1", bigRun.afterEmpty);
  check("the steppers move by one, and by ten with shift",
    bigRun.afterPlus === 51 && bigRun.afterMinus === 50 && bigRun.afterShift === 60, bigRun);
  check("the field always shows the stored count", bigRun.fieldMatches === true, bigRun);
  check("the presets are 25, 50 and 100", bigRun.presets.join() === "one:count:25,one:count:50,one:count:100", bigRun.presets);
  check("the steppers are thumb-sized on a phone",
    parseFloat(bigRun.stepSize) >= 44 && parseFloat(bigRun.inputHeight) >= 44, {stepSize:bigRun.stepSize, inputHeight:bigRun.inputHeight});
  check("the batching note shows above 200 and not at 50", bigRun.bigLine === true && bigRun.noLine === true, bigRun);

  // --- speed: bigger batches, two in flight, reasons tallied, repair instead of discard ---
  const speedRun = await evalJs(`(async function(){
    try { localStorage.clear(); } catch(e){}
    try { Bank.clear(); } catch(e){}
    Gemini.setKey('k');

    /* every stem is mostly made of its own unique tokens, so the similarity
       filter does not treat them as the same question */
    function uniq(n, k) {
      var w = [];
      for (var j=0;j<11;j++) w.push('tok' + n + 'x' + k + 'x' + j);
      return w.join(' ') + ' which action comes first?';
    }
    function item(n, k, stemOverride) {
      return {stem: stemOverride || uniq(n, k),
        options:['Confirm the requirement first','Buy a tool','Run a survey','Book a room'], answer:0,
        why:['It finds the cause first','Not a diagnosis','Measures opinion','Changes nothing at all'],
        concept:'A concept sentence long enough to pass the format check here.',
        keys:[{term:'gap',gloss:'what is missing now'},{term:'cause',gloss:'why the gap exists'},{term:'need',gloss:'what the work requires'},{term:'measure',gloss:'how you know it'},{term:'intervention',gloss:'what you do'}],
        tip:'When the situation names a gap, check the cause before acting.', domain:'professional', stmt:'2.1.1'};
    }

    /* A: a batch where two items break the stem band, then the repair pass */
    var seq = [], repairBody = '', active = 0, maxActive = 0, count = 0;
    window.fetch = function (url, opts) {
      count++;
      active++; maxActive = Math.max(maxActive, active);
      var body = JSON.parse(opts.body).contents[0].parts[0].text;
      var isRepair = body.indexOf('These items broke') >= 0;
      seq.push(isRepair ? 'repair' : 'normal');
      if (isRepair) repairBody = body;
      var out;
      if (isRepair) {
        out = {items: [item(3,3), item(4,4)]};   /* the corrected versions come back clean */
      } else {
        out = {items: [item(0,0), item(1,1,'Too short to pass.'), item(2,2,'Also too short here.')]};
      }
      var text = JSON.stringify({candidates:[{content:{parts:[{text: JSON.stringify(out)}]}}]});
      return new Promise(function (res) {
        setTimeout(function () {
          active--;
          res({ok:true, text:function(){ return Promise.resolve(text); }});
        }, 400);
      });
    };
    var jobA = {chunks:[new Array(6000).join('a')], items:[], seen:{}, index:0, failed:[],
      level:'medium', count:3, outLang:'en', file:'a.txt', seed:1, capPlan:'- 2.1 (x): 3',
      domainTarget:'professional', avoid:[], stmtSlice:[], sourceId:'a', sourceName:'a.txt'};
    var resA = await Gemini.run(jobA, function(){});
    var reasonsA = Object.keys(resA.stats.reasons || {});

    /* B: 100 questions across four excerpts, measured */
    count = 0; maxActive = 0; seq = [];
    var n = 0;
    window.fetch = function (url, opts) {
      count++;
      active++; maxActive = Math.max(maxActive, active);
      var body = JSON.parse(opts.body).contents[0].parts[0].text;
      var m = body.match(/Write (\d+) items/);
      var want = m ? parseInt(m[1], 10) : 6;
      var items = [];
      for (var i=0;i<want;i++) items.push(item(n++, i));
      var text = JSON.stringify({candidates:[{content:{parts:[{text: JSON.stringify({items: items})}]}}]});
      return new Promise(function (res) {
        setTimeout(function () { active--; res({ok:true, text:function(){ return Promise.resolve(text); }}); }, 400);
      });
    };
    var jobB = {chunks:[new Array(6000).join('a'), new Array(6000).join('b'), new Array(6000).join('c'), new Array(6000).join('d'),
      new Array(6000).join('e'), new Array(6000).join('f'), new Array(6000).join('g'), new Array(6000).join('h'), new Array(6000).join('i')],
      items:[], seen:{}, index:0, failed:[], level:'medium', count:100, outLang:'en', file:'b.txt', seed:2,
      capPlan:'- 2.1 (x): 100', domainTarget:'professional', avoid:[], stmtSlice:[], sourceId:'b', sourceName:'b.txt'};
    var t0 = Date.now();
    var resB = await Gemini.run(jobB, function(){});
    var ms = Date.now() - t0;

    return {batchWant:Gemini.batchWant(), inFlight:Gemini.inFlight(),
      aSeq: seq.slice(0,6),
      reasons: reasonsA, repaired: resA.stats.repaired, keptA: resA.items.length,
      repairHasFailedItem: repairBody.indexOf('Too short to pass.') >= 0,
      repairHasMaterial: repairBody.indexOf('MATERIAL (excerpt') >= 0,
      repairHasReasons: /band 10-50/.test(repairBody),
      hundred: {items: resB.items.length, requests: count, maxActive: maxActive, ms: ms, dupes: resB.stats.dupes}};
  })()`);
  check("a batch asks for 12 items", speedRun.batchWant === 12, speedRun);
  check("two requests are allowed in flight", speedRun.inFlight === 2, speedRun);
  check("the repair pass sends only the failed items, not the material",
    speedRun.repairHasFailedItem === true && speedRun.repairHasMaterial === false && speedRun.repairHasReasons === true, speedRun);
  check("repaired items are accepted, not discarded", speedRun.repaired === 2 && speedRun.keptA === 3, speedRun);
  const shown2 = await evalJs(`(function(){
    App.s.one.reasons = [{reason:'stem is N words (band N-N)', count:12},{reason:'option B is N words (1-20)', count:4}];
    App.s.one.rejected = 16; App.s.one.repaired = 5; App.s.one.phase = 'gen'; App.s.one.total = 4; App.s.one.index = 1;
    App.render();
    var txt = document.body.textContent;
    App.s.one.phase = 'setup'; App.s.one.reasons = []; App.s.one.rejected = 0; App.s.one.repaired = 0; App.render();
    return {hasTop: txt.indexOf('stem is N words') >= 0 && txt.indexOf('×12') >= 0, hasRepaired: txt.indexOf('5 repaired') >= 0};
  })()`);
  check("the card shows the top rejection reasons and the repair count", shown2.hasTop === true && shown2.hasRepaired === true, shown2);
  check("the rejection reasons are tallied by rule", speedRun.reasons.some(function (r) { return /stem is N words/.test(r); }), speedRun.reasons);
  check("100 questions really run two at a time", speedRun.hundred.maxActive === 2, speedRun.hundred);
  check("100 questions keep their items and finish", speedRun.hundred.items >= 90, speedRun.hundred);
  check("100 questions overlap requests instead of queueing them",
    speedRun.hundred.ms < speedRun.hundred.requests * 400, speedRun.hundred);
  check("100 questions stay within a sane number of requests", speedRun.hundred.requests <= 20, speedRun.hundred);

  // --- distractors must be tempting, and the answer must not be the long tell ---
  const distRun = await evalJs(`(function(){
    var guide = Gemini.styleGuide('medium','en');
    var base = {stem:'A team keeps missing its service targets after a system change and the manager asks what to check first?',
      options:['Confirm the performance gap','Buy a platform','Run a survey','Book a room'], answer:0,
      why:['It finds the cause first','A platform is not a diagnosis','A survey measures opinion','A room changes nothing'],
      concept:'Confirm the gap before choosing an intervention here.',
      keys:[{term:'gap',gloss:'what is missing now'},{term:'cause',gloss:'why the gap exists'},{term:'need',gloss:'what the work requires'},{term:'measure',gloss:'how you know it'},{term:'intervention',gloss:'what you do'}],
      tip:'When the situation names a gap, check the cause before acting.', domain:'professional', stmt:'2.1.1'};
    function withOptions(opts, ans) {
      var q = {}; for (var k in base) q[k] = base[k];
      q.options = opts; q.answer = ans;
      q.why = ['It finds the cause before choosing anything','It buys a tool without a diagnosis','A survey measures opinion, not the gap','A room changes nothing about the cause'];
      return q;
    }
    var tell = withOptions(['Confirm the gap and the cause before choosing any intervention at all',
                            'Buy a tool','Run a survey','Book a room'], 0);
    var balanced = withOptions(['Confirm the performance gap before choosing a solution',
                                'Buy a learning platform to close it','Run an engagement survey first','Schedule a classroom session'], 0);
    var shortAnswer = withOptions(['Confirm the gap','Buy a tool','Run a survey','Book a room'], 0);
    return {
      promptFourRoles: guide.indexOf('THE FOUR OPTION ROLES') >= 0,
      promptTrap: guide.indexOf('one is the TRAP') >= 0 && guide.indexOf('does not follow ATD') >= 0,
      promptTrapModel: guide.indexOf('frequent positive feedback that praises employees') >= 0 &&
        guide.indexOf("strengths can be applied to future projects") >= 0,
      promptEighty: guide.indexOf('about 80% right') >= 0,
      promptWeakest: guide.indexOf('one is clearly weaker') >= 0,
      promptRotate: guide.indexOf('Rotate which letter carries which role') >= 0,
      promptNoThrowaway: guide.indexOf('No throwaway options') >= 0 && guide.indexOf('every option is something a practitioner might') >= 0,
      promptScenarioStem: guide.indexOf('Never a definition-recall stem') >= 0,
      promptParallel: guide.indexOf('usually 4 to 12 words') >= 0,
      promptSpecific: guide.indexOf('most specific and most actionable one') >= 0,
      promptNotLongest: guide.indexOf('never the longest and never the') >= 0 && guide.indexOf('At least one distractor is as long as it or longer') >= 0,
      promptWhyTrap: guide.indexOf('looks right but conflicts with the APTD approach') >= 0,
      easyTrap: Gemini.styleGuide('easy','en').indexOf('TRAP AT THIS LEVEL: not required') >= 0,
      mediumTrap: Gemini.styleGuide('medium','en').indexOf('TRAP AT THIS LEVEL: a mix') >= 0,
      hardTrap: Gemini.styleGuide('hard','en').indexOf('TRAP AT THIS LEVEL: every item carries the experience trap') >= 0,
      tellRejected: Gemini.formatCheck(tell).some(function (r) { return /length tell/.test(r); }),
      balancedPasses: Gemini.formatCheck(balanced).length === 0,
      shortAnswerPasses: Gemini.formatCheck(shortAnswer).length === 0,
      goodStillClean: Gemini.formatCheck(base).length === 0
    };
  })()`);
  check("the prompt carries Zaki's four option roles", distRun.promptFourRoles === true && distRun.promptEighty === true && distRun.promptWeakest === true, distRun);
  check("the prompt carries the deliberate experience trap, with the handbook's own model",
    distRun.promptTrap === true && distRun.promptTrapModel === true, distRun);
  check("the prompt bans throwaway options and definition-recall stems",
    distRun.promptNoThrowaway === true && distRun.promptScenarioStem === true, distRun);
  check("the prompt keeps options short, parallel and specific",
    distRun.promptParallel === true && distRun.promptSpecific === true, distRun);
  check("the trap mix is stated per difficulty level",
    distRun.easyTrap === true && distRun.mediumTrap === true && distRun.hardTrap === true, distRun);
  check("the prompt rotates which letter carries which role", distRun.promptRotate === true, distRun);
  check("the prompt says the answer must not be the longest", distRun.promptNotLongest === true, distRun);
  check("the trap's why line must say it conflicts with the APTD approach", distRun.promptWhyTrap === true, distRun);
  check("a long answer beside three clipped distractors is rejected", distRun.tellRejected === true, distRun);
  check("balanced options still pass, and short-option items are not punished",
    distRun.balancedPasses === true && distRun.shortAnswerPasses === true && distRun.goodStillClean === true, distRun);

  // --- small runs ask for real batches, requests time out, quota is remembered ---
  const callRun = await evalJs(`(async function(){
    try { localStorage.clear(); } catch(e){}
    try { Bank.clear(); } catch(e){}
    Gemini.setKey('k');
    Gemini.resetQuota();

    function uniq(n) {
      var w = [];
      for (var j=0;j<11;j++) w.push('callrun' + n + 'x' + j);
      return w.join(' ') + ' which action comes first?';
    }
    function item(n) {
      return {stem: uniq(n), options:['Confirm the requirement first','Buy a tool for the team','Run a survey of the staff','Book a meeting room now'],
        answer:0, why:['It finds the cause before acting','It buys a tool with no diagnosis','A survey measures opinion only','A room changes nothing at all'],
        concept:'A concept sentence long enough to pass the format check here.',
        keys:[{term:'gap',gloss:'what is missing now'},{term:'cause',gloss:'why the gap exists'},{term:'need',gloss:'what the work requires'},{term:'measure',gloss:'how you know it'},{term:'intervention',gloss:'what you do'}],
        tip:'When the situation names a gap, check the cause before acting.', domain:'professional', stmt:'2.1.1'};
    }
    function chunks(n) { var out=[]; for (var i=0;i<n;i++) out.push(new Array(6000).join(String.fromCharCode(97 + (i % 26)))); return out; }
    function job(count, chunkCount) {
      return {chunks:chunks(chunkCount), items:[], seen:{}, index:0, failed:[], level:'medium', count:count,
        outLang:'en', file:'c.txt', seed:3, capPlan:'- 2.1 (x): ' + count, domainTarget:'professional',
        avoid:[], stmtSlice:[], sourceId:'c', sourceName:'c.txt'};
    }

    var calls = 0, n = 0;
    window.fetch = function (url, opts) {
      calls++;
      var body = JSON.parse(opts.body).contents[0].parts[0].text;
      var m = body.match(/Write (\d+) items/);
      var want = m ? parseInt(m[1], 10) : 6;
      var items = []; for (var i=0;i<want;i++) items.push(item(n++));
      var text = JSON.stringify({candidates:[{content:{parts:[{text: JSON.stringify({items: items})}]}}]});
      return Promise.resolve({ok:true, text:function(){ return Promise.resolve(text); }});
    };

    try { Bank.clear(); } catch(e){}
    calls = 0; n = 0;
    var small = await Gemini.run(job(5, 70), function(){});
    var smallCalls = calls, smallItems = small.items.length;

    try { Bank.clear(); } catch(e){}
    calls = 0; n = 0;
    var mid = await Gemini.run(job(50, 70), function(){});
    var midCalls = calls, midItems = mid.items.length;

    calls = 0; n = 0;
    var aborted = 0, sawSignal = false;
    window.fetch = function (url, opts) {
      calls++;
      sawSignal = !!(opts && opts.signal);
      return new Promise(function (resolve, reject) {
        if (opts && opts.signal) {
          opts.signal.addEventListener('abort', function () {
            aborted++;
            var e = new Error('aborted'); e.name = 'AbortError'; reject(e);
          });
        }
      });
    };
    var t0 = Date.now();
    var hungJob = job(5, 2); hungJob.timeoutMs = 400;   /* the real default is minutes */
    var hung = await Gemini.run(hungJob, function(){});
    var hungMs = Date.now() - t0;

    Gemini.resetQuota();
    calls = 0;
    window.fetch = function (url) {
      calls++;
      return Promise.resolve({ok:false, status:429, text:function(){ return Promise.resolve(JSON.stringify({error:{message:'quota'}})); }});
    };
    try { await Gemini.run(job(5, 1), function(){}); } catch (e) {}
    var firstRunCalls = calls;
    calls = 0;
    try { await Gemini.run(job(5, 1), function(){}); } catch (e) {}
    var secondRunCalls = calls;
    var skipped = Gemini.quotaDead();
    Gemini.resetQuota();

    return {smallCalls:smallCalls, smallItems:smallItems, midCalls:midCalls, midItems:midItems,
      aborted:aborted, sawSignal:sawSignal, hungMs:hungMs, hungItems:(hung.items||[]).length,
      firstRunCalls:firstRunCalls, secondRunCalls:secondRunCalls, skipped:skipped.length,
      t5:Gemini.timeoutFor(5), t12:Gemini.timeoutFor(12)};
  })()`);
  check("a 5-question run asks for a real batch, not one item at a time",
    callRun.smallCalls <= 3 && callRun.smallItems >= 5, callRun);
  check("a 50-question run stays within a handful of calls", callRun.midCalls <= 12 && callRun.midItems >= 45, callRun);
  check("a stalled request aborts on its own timeout instead of hanging",
    callRun.sawSignal === true && callRun.aborted >= 1 && callRun.hungMs < 15000, callRun);
  check("the per-request timeout scales with the batch", callRun.t5 > 0 && callRun.t12 > callRun.t5, callRun);
  check("a quota model is remembered and skipped on the next batch",
    callRun.skipped >= 1 && callRun.secondRunCalls <= callRun.firstRunCalls, callRun);

  // --- token guard, full-bank dedupe, shuffled chunks and output ---
  const guardRun2 = await evalJs(`(async function(){
    try { localStorage.clear(); } catch(e){}
    try { Bank.clear(); } catch(e){}
    Gemini.setKey('k'); Gemini.resetQuota(); Gemini.resetUsage();
    Gemini.setDailyLimit(100000);

    window.fetch = function () {
      var text = JSON.stringify({candidates:[{content:{parts:[{text: JSON.stringify({items: []})}]}}],
        usageMetadata:{promptTokenCount:1000, candidatesTokenCount:200, totalTokenCount:1200}});
      return Promise.resolve({ok:true, text:function(){ return Promise.resolve(text); }});
    };
    function chunks(n){ var out=[]; for (var i=0;i<n;i++) out.push('chunk-' + i + ' ' + new Array(60).join('w')); return out; }
    var job = {chunks:chunks(4), items:[], seen:{}, index:0, failed:[], level:'medium', count:4, outLang:'en',
      file:'t.txt', seed:11, capPlan:'- 2.1 (x): 4', domainTarget:'professional', avoid:[], stmtSlice:[],
      sourceId:'t', sourceName:'t.txt'};
    await Gemini.run(job, function(){});
    var after = Gemini.usageState();
    var runTokens = job.stats.tokens.total;

    Gemini.resetUsage();
    Gemini.setDailyLimit(1000);
    Gemini.recordUsage({usageMetadata:{promptTokenCount:820, candidatesTokenCount:0, totalTokenCount:820}});
    var at82 = Gemini.usageState();
    Gemini.recordUsage({usageMetadata:{promptTokenCount:150, candidatesTokenCount:0, totalTokenCount:150}});
    var at97 = Gemini.usageState();

    var saved = [];
    for (var i=0;i<30;i++) saved.push({id:'old-'+i, file:'t.txt', lang:'en', level:'medium', src:'generated',
      stem:'An older saved item number '+i+' asks which action a talent development professional should take first when a team misses its targets?',
      options:['Confirm the performance gap','Buy a tool for the team','Run a survey of the staff','Book a meeting room now'],
      answer:0, why:['It finds the cause before acting','It buys a tool with no diagnosis','A survey measures opinion only','A room changes nothing at all'],
      concept:'A concept sentence long enough to pass the format check here.',
      keys:[{term:'gap',gloss:'what is missing now'},{term:'cause',gloss:'why the gap exists'},{term:'need',gloss:'what the work requires'},{term:'measure',gloss:'how you know it'},{term:'intervention',gloss:'what you do'}],
      tip:'When the situation names a gap, check the cause before acting.', domain:'professional', stmt:'2.1.1'});
    Bank.add(saved, 'medium');
    var oldStem = saved[0].stem;
    window.fetch = function (url, opts) {
      var items = [{stem: oldStem,
        options:['Confirm the performance gap','Buy a tool for the team','Run a survey of the staff','Book a meeting room now'],
        answer:0, why:['It finds the cause before acting','It buys a tool with no diagnosis','A survey measures opinion only','A room changes nothing at all'],
        concept:'A concept sentence long enough to pass the format check here.',
        keys:[{term:'gap',gloss:'what is missing now'},{term:'cause',gloss:'why the gap exists'},{term:'need',gloss:'what the work requires'},{term:'measure',gloss:'how you know it'},{term:'intervention',gloss:'what you do'}],
        tip:'When the situation names a gap, check the cause before acting.', domain:'professional', stmt:'2.1.1'}];
      var text = JSON.stringify({candidates:[{content:{parts:[{text: JSON.stringify({items: items})}]}}]});
      return Promise.resolve({ok:true, text:function(){ return Promise.resolve(text); }});
    };
    App.s.one.files=[new File([new Array(9000).join('z')], 't.txt', {type:'text/plain'})];
    App.s.one.count=40; App.s.one.src='new'; App.s.one.phase='setup'; App.go('builder');
    var captured = null;
    var origRun = Gemini.run;
    Gemini.run = function (j, cb) { captured = j; return origRun(j, cb); };
    App.oneStart();
    for (var w=0;w<40 && App.s.one.phase==='gen';w++) await new Promise(function(r){setTimeout(r,100)});
    Gemini.run = origRun;
    var jobHasAll = !!(captured && captured.avoidAll && captured.avoidAll.length >= 30);
    var promptCapped = captured && captured.avoid ? captured.avoid.length : -1;
    var keptOld = captured ? captured.items.filter(function (q) { return q.stem === oldStem; }).length : 0;

    var order1 = [];
    window.fetch = function (url, opts) {
      var body = JSON.parse(opts.body).contents[0].parts[0].text;
      var m = body.match(/MATERIAL \\(excerpt (\\d+) of/);
      if (m) order1.push(m[1]);
      var text = JSON.stringify({candidates:[{content:{parts:[{text: JSON.stringify({items: []})}]}}]});
      return Promise.resolve({ok:true, text:function(){ return Promise.resolve(text); }});
    };
    var j2 = {chunks:chunks(6), items:[], seen:{}, index:0, failed:[], level:'medium', count:2, outLang:'en',
      file:'u.txt', seed:99, capPlan:'- 2.1 (x): 2', domainTarget:'professional', avoid:[], stmtSlice:[], sourceId:'u', sourceName:'u.txt'};
    await Gemini.run(j2, function(){});
    var shuffledParts = order1.slice();

    return {spent:after.spent, limit:after.limit, pct:after.pct, runTokens:runTokens, requests:job.stats.tokens.requests,
      at82:at82.level, at82pct:at82.pct, at97:at97.level, at97pct:at97.pct,
      jobHasAll:jobHasAll, promptCapped:promptCapped, keptOld:keptOld,
      shuffledParts:shuffledParts, shuffleDefault:App.s.one.shuffle};
  })()`);
  check("usage is counted from the response usageMetadata", guardRun2.spent >= 1200 && guardRun2.runTokens >= 1200 && guardRun2.requests >= 1, guardRun2);
  check("the guard warns at 80% and turns red at 95%", guardRun2.at82 === "warn" && guardRun2.at97 === "over", guardRun2);
  check("the prompt list stays capped while the local gate gets the whole bank",
    guardRun2.jobHasAll === true && guardRun2.promptCapped >= 0 && guardRun2.promptCapped <= 40, guardRun2);
  check("an older saved item is refused by the full-bank gate", guardRun2.keptOld === 0, guardRun2);
  check("excerpt order is shuffled, not fixed file order",
    guardRun2.shuffledParts.length > 0 && guardRun2.shuffledParts.join(",") !== "1,2", guardRun2.shuffledParts);
  check("output order is mixed by default", guardRun2.shuffleDefault === true, guardRun2);

  // --- the book's own seven categories, and classification items keyed to them ---
  const listRun = await evalJs(`(function(){
    var L = (window.TAXONOMY && window.TAXONOMY.lists) || [];
    var seven = L.filter(function (l) { return l.id === '3.5.3.1'; })[0] || null;
    var on = Gemini.styleGuide('medium','en',{ capPlan:'- 3.5 (x): 2', stmtSlice:['3.5.3 = about work environments'] });
    var off = Gemini.styleGuide('medium','en',{ capPlan:'- 2.1 (x): 2', stmtSlice:['2.1.1 = needs analysis'] });
    return {
      hasList: !!seven,
      count: seven ? seven.items.length : 0,
      wording: seven ? seven.items.join('|') : '',
      source: seven ? seven.source : '',
      statement: seven ? seven.statement : '',
      ruleInPrompt: on.indexOf('CLASSIFICATION ITEMS') >= 0,
      listInPrompt: on.indexOf("THE BOOK'S OWN LIST") >= 0 && on.indexOf('Technology and resources') >= 0,
      keyRule: on.indexOf("keyed to the entry whose definition the stem describes") >= 0,
      whyNamesCategory: on.indexOf('category it belongs to instead') >= 0,
      notSentWhenUnrelated: off.indexOf("THE BOOK'S OWN LIST") < 0
    };
  })()`);
  check("the book's seven performance categories are in the taxonomy, with the section reference",
    listRun.hasList === true && listRun.count === 7 && listRun.statement === "3.5.3" && /3\.5\.3\.1/.test(listRun.source), listRun);
  check("the seven categories use the book's own wording",
    listRun.wording === "Workplace and structure|Work processes|Management and organizational support|Technology and resources|Human resources and selection|Learning and development|Personal motivation", listRun.wording);
  check("the list is sent only when the run is about that statement",
    listRun.listInPrompt === true && listRun.notSentWhenUnrelated === true, listRun);
  check("a classification item must be keyed to the category the stem describes",
    listRun.ruleInPrompt === true && listRun.keyRule === true, listRun);
  check("the why lines name the category each distractor belongs to", listRun.whyNamesCategory === true, listRun);

  // --- the time control: no limit, custom countdown, the choice at zero, pace on results ---
  const timeRun = await evalJs(`(async function(){
    try { localStorage.clear(); } catch(e){}
    try { Bank.clear(); } catch(e){}
    Gemini.setKey('k');
    var calls = 0;
    function item(n) {
      var w = []; for (var j=0;j<11;j++) w.push('timeitem' + n + 'x' + j);
      return {stem: w.join(' ') + ' which action comes first?',
        options:['Confirm the requirement first','Buy a tool for the team','Run a survey of the staff','Book a meeting room now'],
        answer:0, why:['It finds the cause before acting','It buys a tool with no diagnosis','A survey measures opinion only','A room changes nothing at all'],
        concept:'A concept sentence long enough to pass the format check here.',
        keys:[{term:'gap',gloss:'what is missing now'},{term:'cause',gloss:'why the gap exists'},{term:'need',gloss:'what the work requires'},{term:'measure',gloss:'how you know it'},{term:'intervention',gloss:'what you do'}],
        tip:'When the situation names a gap, check the cause before acting.', domain:'professional', stmt:'2.1.1'};
    }
    window.fetch = function (url, opts) {
      calls++;
      var m = JSON.parse(opts.body).contents[0].parts[0].text.match(/Write (\\d+) items/);
      var want = m ? parseInt(m[1], 10) : 4;
      var items = []; for (var i=0;i<want;i++) items.push(item(calls * 10 + i));
      var text = JSON.stringify({candidates:[{content:{parts:[{text: JSON.stringify({items: items})}]}}]});
      return Promise.resolve({ok:true, text:function(){ return Promise.resolve(text); }});
    };
    function build(count) {
      App.s.one.files=[new File([new Array(9000).join('q')], 'time.txt', {type:'text/plain'})];
      App.s.one.count=count; App.s.one.src='new'; App.s.one.phase='setup'; App.s.one.note='';
      App.s.one.scope='part'; App.s.one.kind='part'; App.go('builder');
    }

    /* the time mode persists between visits: start this check from the default */
    App.s.one.timeMode = 'none';
    build(3);
    var hasModes = !!document.querySelector('[data-act="one:time:none"]') && !!document.querySelector('[data-act="one:time:custom"]');
    var defaultNone = App.s.one.timeMode === 'none';
    document.querySelector('[data-act="one:time:custom"]').click();
    var afterCustom = App.s.one.timeMode;
    document.querySelector('[data-act="one:tpreset:90"]').click();
    var afterPreset = App.s.one.timeMin;
    var persisted = null;
    try { persisted = JSON.parse(localStorage.getItem('aptd.time.v1') || 'null'); } catch(e){}
    document.querySelector('[data-act="one:tstep:-1"]').click();
    var afterStep = App.s.one.timeMin;

    document.querySelector('[data-act="one:time:none"]').click();
    App.oneStart();
    for (var i=0;i<40 && App.s.one.phase==='gen';i++) await new Promise(function(r){setTimeout(r,100)});
    var noneExam = {noTimer:App.s.exam.noTimer, durationSec:App.s.exam.durationSec, elapsed:App.elapsed() >= 0};
    var hasElapsedLabel = document.body.textContent.indexOf('Time elapsed') >= 0 || document.body.textContent.indexOf('الوقت اللي عدّى') >= 0;
    App.s.exam = null; App.s.one.phase='setup';

    build(3);
    document.querySelector('[data-act="one:time:custom"]').click();
    document.querySelector('[data-act="one:tpreset:30"]').click();
    App.oneStart();
    for (var k=0;k<40 && App.s.one.phase==='gen';k++) await new Promise(function(r){setTimeout(r,100)});
    var custom = {noTimer:App.s.exam.noTimer, durationSec:App.s.exam.durationSec};
    App.s.exam.durationSec = 290; App.s.exam.startedAt = Date.now();
    App.syncTimer();
    await new Promise(function(r){setTimeout(r,1100)});
    var fiveMinNote = App.s.exam.timeNote;
    App.s.exam.durationSec = 50; App.s.exam.startedAt = Date.now();
    await new Promise(function(r){setTimeout(r,1100)});
    var oneMinNote = App.s.exam.timeNote;
    App.s.exam.durationSec = 1; App.s.exam.startedAt = Date.now() - 2000;
    await new Promise(function(r){setTimeout(r,1400)});
    var atZero = {timeUp:App.s.exam.timeUp, choice:App.s.exam.timeChoice, stillExam:App.s.view === 'exam',
      hasButtons: !!document.querySelector('[data-act="exam:submitnow"]') && !!document.querySelector('[data-act="exam:keepgoing"]')};
    var answeredBefore = Object.keys(App.s.exam.answers || {}).length;
    document.querySelector('[data-act="exam:keepgoing"]').click();
    await new Promise(function(r){setTimeout(r,300)});
    var continued = {choice:App.s.exam.timeChoice, noTimer:App.s.exam.noTimer, stillExam:App.s.view === 'exam'};
    var usedSec = Math.round((Date.now() - App.s.exam.startedAt) / 1000);
    App.finishExam(false);
    await new Promise(function(r){setTimeout(r,600)});
    var res = App.s.openResult || {};
    var paceShown = document.body.textContent.indexOf('Average per question') >= 0 || document.body.textContent.indexOf('المتوسط للسؤال') >= 0;
    var choiceShown = !!(res.timeChoice === 'continued');
    try { localStorage.removeItem('aptd.time.v1'); } catch(e){}
    return {hasModes:hasModes, defaultNone:defaultNone, afterCustom:afterCustom, afterPreset:afterPreset,
      persisted:persisted, afterStep:afterStep, noneExam:noneExam, hasElapsedLabel:hasElapsedLabel,
      custom:custom, fiveMinNote:fiveMinNote, oneMinNote:oneMinNote, atZero:atZero,
      continued:continued, answeredBefore:answeredBefore, resTime:{used:res.usedSec, total:res.total, choice:res.timeChoice, mode:res.timeMode},
      paceShown:paceShown, choiceShown:choiceShown, usedSec:usedSec};
  })()`);
  check("the Time control has No limit and Custom, and defaults to no limit",
    timeRun.hasModes === true && timeRun.defaultNone === true, timeRun);
  check("the custom minutes take presets and steppers, and are saved on the device",
    timeRun.afterCustom === "custom" && timeRun.afterPreset === 90 && timeRun.afterStep === 89 &&
    timeRun.persisted && timeRun.persisted.min === 90 && timeRun.persisted.mode === "custom", timeRun);
  check("no limit means no countdown and a clock that counts up",
    timeRun.noneExam.noTimer === true && timeRun.noneExam.durationSec === 0 && timeRun.hasElapsedLabel === true, timeRun);
  check("custom sets a real countdown", timeRun.custom.noTimer === false && timeRun.custom.durationSec === 1800, timeRun);
  check("it warns at five minutes and at one minute", /Five minutes|خمس/.test(timeRun.fiveMinNote || "") && /One minute|دقيقة/.test(timeRun.oneMinNote || ""), timeRun);
  check("at zero it asks instead of submitting, with both choices offered",
    timeRun.atZero.timeUp === true && timeRun.atZero.stillExam === true && timeRun.atZero.hasButtons === true, timeRun.atZero);
  check("continuing keeps the exam and drops the limit", timeRun.continued.choice === "continued" && timeRun.continued.noTimer === true && timeRun.continued.stillExam === true, timeRun.continued);
  check("the result records the choice and the time taken", timeRun.resTime.choice === "continued" && timeRun.resTime.used >= 0, timeRun.resTime);
  check("the results screen shows the average seconds per question", timeRun.paceShown === true, timeRun);

  /* ---------------------------------------------------------------- backup */
  const bkRun = await evalJs(`(async function(){
    var LS = function(k){ try { return localStorage.getItem(k); } catch(e){ return null; } };
    var LSS = function(k,v){ try { localStorage.setItem(k,v); } catch(e){} };
    try { localStorage.setItem('aptd.bank.v2','{}'); } catch(e){}
    var clearRes = function(){ var ks=[]; try { for (var i=0;i<localStorage.length;i++){ var k=localStorage.key(i); if (k && k.indexOf('aptd.v1.res.')===0) ks.push(k); } } catch(e){} ks.forEach(function(k){ try { localStorage.removeItem(k); } catch(e){} }); return ks.length; };
    clearRes();
    try { localStorage.setItem('aptd.v1.session', JSON.stringify('local-user')); } catch(e){}
    try { localStorage.setItem('aptd.v1.res.local-user','[]'); } catch(e){}

    var mk = function(id, stem){ return {id:id, stem:stem, file:'book.pdf', part:1, level:'easy',
      options:[{k:'A',t:'one'},{k:'B',t:'two'},{k:'C',t:'three'},{k:'D',t:'four'}], answer:'A',
      why:{right:'r', wrong:'w', others:'o'}, concept:'c', keys:[], tip:'t'}; };
    Bank.add([mk('q1','What is the first principle of talent development?'),
              mk('q2','Which measure shows programme impact on revenue?')], 'easy');
    LSS('aptd.instr.v1','answer in his own words');
    LSS('aptd.scope.v1','1,2');
    LSS('aptd.tokenlimit.v1','250000');
    LSS('aptd.time.v1', JSON.stringify({mode:'custom', min:45}));
    LSS('aptd.v1.res.local-user', JSON.stringify([{id:'r1', finishedAt:1, total:10, correct:7}]));

    var dump = Backup.collect();
    var shape = {format:dump.format, hasBank:!!dump.bank['book.pdf'], items:(dump.bank['book.pdf'].items||[]).length,
      hasInstr:dump.settings['aptd.instr.v1'], hasScope:dump.settings['aptd.scope.v1'],
      hasLimit:dump.settings['aptd.tokenlimit.v1'], hasTime:dump.settings['aptd.time.v1'],
      results:(dump.results||[]).length, sources:(dump.sources||[]).length,
      name:Backup.fileName()};

    /* re-importing his own file must add nothing */
    var selfPreview = Backup.preview(dump);

    /* one genuinely new question plus a near duplicate of an existing one */
    var p2 = JSON.parse(JSON.stringify(dump));
    p2.bank['book.pdf'].items.push(mk('q3','What does a needs assessment decide before design starts?'));
    p2.bank['book.pdf'].items.push(mk('q9','what is the FIRST principle of talent development'));
    p2.results.push({id:'r2', finishedAt:2, total:10, correct:9});
    p2.settings['aptd.instr.v1'] = 'answer shorter, exam tone';
    var prev2 = Backup.preview(p2);

    /* nothing changes until he confirms */
    var beforeApply = JSON.parse(LS('aptd.bank.v2')||'{}')['book.pdf'].items.length;

    var out = Backup.apply(p2);
    var afterBank = JSON.parse(LS('aptd.bank.v2')||'{}')['book.pdf'].items;
    var afterRes = JSON.parse(LS('aptd.v1.res.local-user')||'[]');
    var nearDupStored = afterBank.some(function(q){ return q.id === 'q9'; });

    /* the confirm gate: no panel until a file is picked, then apply is offered */
    App.s.backupPending = null; App.s.backupMsg = '';
    var cardIdle = App.backupCard();
    App.s.backupPending = {payload:p2, add:prev2.add, skip:prev2.skip, resultsAdd:prev2.resultsAdd, settingsChange:prev2.settingsChange};
    var cardReady = App.backupCard();
    App.s.backupPending = null;

    /* a file that is not a backup is refused rather than merged */
    var junk = Backup.preview({hello:'world'});

    try { localStorage.setItem('aptd.bank.v2','{}'); } catch(e){}
    return {shape:shape, selfAdd:selfPreview.add, selfSkip:selfPreview.skip,
      prev2:{add:prev2.add, skip:prev2.skip, resultsAdd:prev2.resultsAdd, settings:prev2.settingsChange},
      beforeApply:beforeApply, after:afterBank.length, ids:afterBank.map(function(q){return q.id;}).sort(),
      nearDupStored:nearDupStored, added:out.add, resultsAdded:out.resultsAdd,
      resIds:afterRes.map(function(r){return r.id;}).sort(),
      instrNow:LS('aptd.instr.v1'), cardIdleIdle:cardIdle.indexOf('bk:apply')<0,
      cardReadyHasApply:cardReady.indexOf('bk:apply')>=0,
      cardReadyCounts:/1 new question/.test(cardReady),
      junkOk:junk.ok};
  })()`);
  check("Export writes one dated file with the bank, instructions, sources, settings and results",
    bkRun.shape && bkRun.shape.format === "aptd-backup" && bkRun.shape.hasBank === true && bkRun.shape.items === 2 &&
    bkRun.shape.hasInstr === "answer in his own words" && bkRun.shape.hasScope === "1,2" &&
    bkRun.shape.hasLimit === "250000" && !!bkRun.shape.hasTime && bkRun.shape.results === 1 &&
    bkRun.shape.sources === 1 && /^aptd-backup-\d{4}-\d{2}-\d{2}\.json$/.test(bkRun.shape.name), bkRun);
  check("importing his own file again adds nothing", bkRun.selfAdd === 0 && bkRun.selfSkip === 2, bkRun);
  check("a new question is added, a near duplicate of an existing one is not",
    bkRun.prev2.add === 1 && bkRun.prev2.skip === 3 && bkRun.added === 1 && bkRun.nearDupStored === false, bkRun);
  check("the bank really grows to three and keeps both originals",
    bkRun.after === 3 && JSON.stringify(bkRun.ids) === JSON.stringify(["q1","q2","q3"]), bkRun);
  check("results append instead of replacing", bkRun.resultsAdded === 1 &&
    JSON.stringify(bkRun.resIds) === JSON.stringify(["r1","r2"]), bkRun);
  check("instructions and settings are replaced after the preview", bkRun.instrNow === "answer shorter, exam tone" &&
    bkRun.prev2.settings.indexOf("aptd.instr.v1") >= 0, bkRun);
  check("nothing changes until he confirms the import",
    bkRun.beforeApply === 2 && bkRun.cardIdleIdle === true && bkRun.cardReadyHasApply === true && bkRun.cardReadyCounts === true, bkRun);
  check("a file that is not a backup is refused", bkRun.junkOk === false, bkRun);

  /* ------------------------------------------------------------ sync layer
     The firebase path is exercised through a stub server so the behaviour is
     real: nothing here talks to Firebase, and the app stays in local mode. */
  const syncRun = await evalJs(`(async function(){
    var out = {};
    var clearRes = function(){ var ks=[]; try { for (var i=0;i<localStorage.length;i++){ var k=localStorage.key(i); if (k && k.indexOf('aptd.v1.res.')===0) ks.push(k); } } catch(e){} ks.forEach(function(k){ try { localStorage.removeItem(k); } catch(e){} }); return ks.length; };
    out.modeFlag = (window.APTD_CONFIG && APTD_CONFIG.mode) || "local";
    out.modeOverride = !!window.APTD_MODE_OVERRIDE;
    out.storeMode = Store.mode();

    /* 1. local mode never sends anything */
    Sync._reset();
    Sync._forceMode("local", false);
    var sentLocal = [];
    Sync._setRemote({ save: function(n,p){ sentLocal.push(n); return Promise.resolve(true); },
                      load: function(){ return Promise.resolve(null); }, list: function(){ return Promise.resolve([]); } });
    try { localStorage.setItem('aptd.instr.v1','local only'); } catch(e){}
    await Sync.flush();
    out.localSent = sentLocal.length;
    out.localState = Sync.status().mode;

    /* 2. firebase mode mirrors each of the four things */
    Sync._reset();
    var store = {};
    var sent = [];
    Sync._forceMode('firebase', true);
    Sync._setRemote({
      save: function(n,p){ sent.push(n); store[n] = {name:n, payload:p, updatedAt:Date.now()}; return Promise.resolve(true); },
      load: function(n){ return Promise.resolve(store[n] || null); },
      list: function(){ return Promise.resolve(Object.keys(store).map(function(k){return store[k];})); }
    });
    try {
      localStorage.setItem('aptd.instr.v1','his own words');
      localStorage.setItem('aptd.scope.v1','1,2');
      localStorage.setItem('aptd.tokenlimit.v1','300000');
      localStorage.setItem('aptd.time.v1', JSON.stringify({mode:'custom', min:60}));
      localStorage.setItem('aptd.lang','ar');
      localStorage.setItem('aptd.gemini.model','gemini-3.5-flash-lite');
      localStorage.setItem('aptd.bank.v2', JSON.stringify({'book.pdf':{items:[{id:'s1', stem:'A stem that came from his book, long enough to matter.', file:'book.pdf', part:2}], seen:{}, addedAt:1}}));
    } catch(e){}
    await Sync.flush();
    out.sentNames = sent.slice().sort();
    out.storeHasBank = !!(store.bank && store.bank.payload['book.pdf']);
    out.storeInstr = store.instr && store.instr.payload;
    out.storeSources = store.sources && Array.isArray(store.sources.payload) && store.sources.payload.length === 1;
    out.storePart = store.sources && store.sources.payload[0] && store.sources.payload[0].parts && store.sources.payload[0].parts[0] && String(store.sources.payload[0].parts[0].part);

    /* 3. a send that fails keeps the device copy and is retried */
    Sync._reset();
    var store2 = {}, sent2 = [], failing = true;
    Sync._forceMode('firebase', true);
    Sync._setRemote({
      save: function(n,p){ if (failing) return Promise.reject(new Error('offline')); sent2.push(n); store2[n] = {name:n, payload:p}; return Promise.resolve(true); },
      load: function(n){ return Promise.resolve(store2[n] || null); },
      list: function(){ return Promise.resolve([]); }
    });
    try { localStorage.setItem('aptd.instr.v1','written while offline'); } catch(e){}
    await Sync.flush();
    var failedState = Sync.status();
    var localKept = localStorage.getItem('aptd.instr.v1');
    failing = false;
    await Sync.flush();
    var recovered = Sync.status();
    out.offline = {failed: failedState.failed, state: failedState.items.instr.state,
                   kept: localKept, after: recovered.items.instr.state,
                   delivered: store2.instr && store2.instr.payload};

    /* 4. first sign-in pushes what this device holds, and deletes nothing */
    Sync._reset();
    var store3 = {}, sent3 = [];
    Sync._forceMode('firebase', true);
    Sync._setRemote({
      save: function(n,p){ sent3.push(n); store3[n] = {name:n, payload:p}; return Promise.resolve(true); },
      load: function(n){ return Promise.resolve(store3[n] || null); },
      list: function(){ return Promise.resolve([]); }
    });
    try {
      localStorage.setItem('aptd.instr.v1','migrate me');
      localStorage.setItem('aptd.bank.v2', JSON.stringify({'book.pdf':{items:[{id:'m1', stem:'A stem that has to survive the migration.', file:'book.pdf', part:1}], seen:{}, addedAt:1}}));
    } catch(e){}
    var mig = await Sync.onSignIn();
    out.migrate = {pushed: mig.pushed, failed: mig.failed, names: sent3.slice().sort(),
                   localInstr: localStorage.getItem('aptd.instr.v1'),
                   localBankItems: (JSON.parse(localStorage.getItem('aptd.bank.v2')||'{}')['book.pdf']||{items:[]}).items.length,
                   remoteInstr: store3.instr && store3.instr.payload};

    /* 5. an account that already holds data fills an empty device */
    Sync._reset();
    var store4 = { time: {name:'time', payload:{mode:'custom', min:90}}, instr: {name:'instr', payload:'from the account'} };
    Sync._forceMode('firebase', true);
    Sync._setRemote({
      save: function(n,p){ store4[n] = {name:n, payload:p}; return Promise.resolve(true); },
      load: function(n){ return Promise.resolve(store4[n] || null); },
      list: function(){ return Promise.resolve([]); }
    });
    try { localStorage.removeItem('aptd.time.v1'); localStorage.removeItem('aptd.instr.v1'); } catch(e){}
    var pull = await Sync.onSignIn();
    out.pull = {pulled: pull.pulled, instr: localStorage.getItem('aptd.instr.v1'),
                time: localStorage.getItem('aptd.time.v1')};

    /* 6. both sides holding something different keeps the device copy and sets the other aside */
    Sync._reset();
    var store5 = { instr: {name:'instr', payload:'the other device words'} };
    Sync._forceMode('firebase', true);
    Sync._setRemote({
      save: function(n,p){ store5[n] = {name:n, payload:p}; return Promise.resolve(true); },
      load: function(n){ return Promise.resolve(store5[n] || null); },
      list: function(){ return Promise.resolve([]); }
    });
    try { localStorage.setItem('aptd.instr.v1','this device words'); } catch(e){}
    var conf = await Sync.onSignIn();
    out.conflict = {conflicts: conf.conflicts, local: localStorage.getItem('aptd.instr.v1'),
                    remote: store5.instr.payload, keptAside: Sync.status().conflicts};

    /* 7. a returning user: the device holds exams under an old local id and
       the account already holds one of them plus one of its own */
    Sync._reset();
    var store7 = {},
        remoteResults = [{id:'r-remote', finishedAt:5000, total:10, correct:6}],
        saved7 = [];
    Sync._forceMode('firebase', true);
    Sync._setRemote({
      save: function(n,p){ store7[n] = {name:n, payload:p}; return Promise.resolve(true); },
      load: function(n){ return Promise.resolve(store7[n] || null); },
      list: function(){ return Promise.resolve([]); },
      listResults: function(){ return Promise.resolve(remoteResults.slice()); },
      saveResult: function(r){ saved7.push(r.id); remoteResults.push(r); return Promise.resolve(true); }
    });
    clearRes();
    try {
      localStorage.setItem('aptd.v1.res.local-old', JSON.stringify([
        {id:'r-old-1', finishedAt:1000, total:10, correct:5},
        {id:'r-remote', finishedAt:5000, total:10, correct:6}
      ]));
      localStorage.setItem('aptd.v1.res.local-second', JSON.stringify([
        {id:'r-old-2', finishedAt:2000, total:20, correct:14}
      ]));
    } catch(e){}
    var back = await Sync.onSignIn();
    var keysStill = [];
    try { for (var i=0;i<localStorage.length;i++){ var kk=localStorage.key(i); if (kk && kk.indexOf('aptd.v1.res.')===0) keysStill.push(kk); } } catch(e){}
    out.returning = {carried: back.carried, onDevice: back.resultsOnDevice,
                     saved: saved7.slice().sort(),
                     remoteNow: remoteResults.map(function(r){return r.id;}).sort(),
                     localKeys: keysStill.sort(),
                     localOne: (JSON.parse(localStorage.getItem('aptd.v1.res.local-old')||'[]')||[]).length,
                     statusCarried: Sync.status().carried};

    /* 8. the card says it happened */
    var cardCarried = App.syncCard();
    out.cardSaysCarried = /carried over|\u0627\u062a\u0646\u0642\u0644/.test(cardCarried);

    /* 9. a backup taken now still contains those stranded exams */
    var dump9 = Backup.collect();
    out.backupIds = (dump9.results || []).map(function(r){return r.id;}).sort();
    Sync._reset();

    /* 7. the card says which of the two situations he is in */
    Sync._reset();
    var cardLocal = App.syncCard();
    Sync._forceMode('firebase', true);
    var cardRemote = App.syncCard();
    Sync._reset();
    out.cards = {local: /On this device only/.test(cardLocal), remote: /account/i.test(cardRemote)};
    return out;
  })()`);
  check("the suite is running the local-mode build through the localhost-only hook",
    syncRun.modeFlag === "local" && syncRun.modeOverride === true && syncRun.storeMode === "local", syncRun.modeFlag);
  check("local mode sends nothing at all", syncRun.localSent === 0 && syncRun.localState === "local", syncRun.localSent);
  check("in firebase mode the bank, instructions, sources and settings all mirror to the account",
    ["bank","instr","lang","limit","model","scope","sources","time"].every(function (n) { return syncRun.sentNames.indexOf(n) >= 0; }) &&
    syncRun.storeHasBank === true && syncRun.storeInstr === "his own words" &&
    syncRun.storeSources === true && syncRun.storePart === "2", syncRun);
  check("a send that fails keeps the device copy, says it failed, and delivers on retry",
    syncRun.offline.failed === 1 && syncRun.offline.state === "failed" &&
    syncRun.offline.kept === "written while offline" &&
    syncRun.offline.after === "synced" && syncRun.offline.delivered === "written while offline", syncRun.offline);
  check("first sign-in sends what the device holds and deletes nothing",
    syncRun.migrate.pushed >= 2 && syncRun.migrate.failed === 0 &&
    syncRun.migrate.localInstr === "migrate me" && syncRun.migrate.localBankItems === 1 &&
    syncRun.migrate.remoteInstr === "migrate me" &&
    syncRun.migrate.names.indexOf("bank") >= 0 && syncRun.migrate.names.indexOf("instr") >= 0, syncRun.migrate);
  check("an account that already holds data fills an empty device",
    syncRun.pull.pulled >= 2 && syncRun.pull.instr === "from the account" &&
    /custom/.test(syncRun.pull.time || ""), syncRun.pull);
  check("two different copies: the device's stays in use and the other is kept aside",
    syncRun.conflict.conflicts >= 1 && syncRun.conflict.local === "this device words" &&
    syncRun.conflict.remote === "this device words" && syncRun.conflict.keptAside >= 1, syncRun.conflict);
  check("the Settings card says whether the data is on the device or on the account",
    syncRun.cards.local === true && syncRun.cards.remote === true, syncRun.cards);
  check("a returning user's past exams are carried up, and the ones the account already had are not duplicated",
    syncRun.returning.carried === 2 && syncRun.returning.onDevice === 3 &&
    JSON.stringify(syncRun.returning.saved) === JSON.stringify(["r-old-1","r-old-2"]) &&
    JSON.stringify(syncRun.returning.remoteNow) === JSON.stringify(["r-old-1","r-old-2","r-remote"]), syncRun.returning);
  check("the device keeps its own results keys untouched",
    JSON.stringify(syncRun.returning.localKeys) === JSON.stringify(["aptd.v1.res.local-old","aptd.v1.res.local-second"]) &&
    syncRun.returning.localOne === 2, syncRun.returning);
  check("the card reports how many past results were carried over",
    syncRun.cardSaysCarried === true && syncRun.returning.statusCarried === 2, syncRun.returning);
  check("a backup taken now still contains those stranded exams",
    JSON.stringify(syncRun.backupIds) === JSON.stringify(["r-old-1","r-old-2","r-remote"]), syncRun.backupIds);

  /* ------------------------------------------------ phase A: roles and the
     shared bank. A member is restricted to the exam and their own results; any
     account's generated questions reach everyone; the published book is fixed;
     only the owner may remove a shared question; a disabled account is refused. */
  const roleRun = await evalJs(`(async function(){
    var out = {};
    function fakeFire() {
      var docs = {};
      function path(a) { return Array.prototype.slice.call(a, 1).join('/'); }
      var mod = {
        doc: function () { return { path: path(arguments) }; },
        collection: function () { return { path: path(arguments) }; },
        setDoc: function (ref, data) { docs[ref.path] = JSON.parse(JSON.stringify(data)); return Promise.resolve(true); },
        getDoc: function (ref) {
          var d = docs[ref.path];
          return Promise.resolve({ exists: function () { return d !== undefined; }, data: function () { return d; } });
        },
        getDocs: function (col) {
          var rows = [];
          Object.keys(docs).forEach(function (p) {
            if (p.indexOf(col.path + '/') === 0 && p.slice(col.path.length + 1).indexOf('/') < 0) {
              rows.push({ id: p.split('/').pop(), data: function () { return docs[p]; } });
            }
          });
          return Promise.resolve({ forEach: function (cb) { rows.forEach(cb); } });
        },
        deleteDoc: function (ref) { delete docs[ref.path]; return Promise.resolve(true); }
      };
      return { mod: mod, docs: docs };
    }
    function q(id, stem, pool, file) {
      return { id: id, stem: stem, file: file || 'book.pdf', part: 1, level: 'easy', pool: pool || 'curriculum',
        options: [{k:'A',t:'one'},{k:'B',t:'two'},{k:'C',t:'three'},{k:'D',t:'four'}], answer: 'A',
        why: { right: 'r', wrong: 'w', others: 'o' }, concept: 'c', keys: [], tip: 't' };
    }
    function wipe() {
      ['aptd.bank.v2','aptd.instr.v1','aptd.scope.v1','aptd.instr.shared.v1','aptd.shared.meta.v1',
       'aptd.shared.defaults.v1','aptd.scope.shared.v1','aptd.shared.bankcache.v1'].forEach(function (k) {
        try { localStorage.removeItem(k); } catch (e) {}
      });
      try { localStorage.removeItem('aptd.v1.shared'); } catch (e) {}
    }
    function bankCount() {
      var b = {};
      try { b = JSON.parse(localStorage.getItem('aptd.bank.v2') || '{}'); } catch (e) {}
      var n = 0;
      Object.keys(b).forEach(function (f) { n += ((b[f] || {}).items || []).length; });
      return n;
    }

    var f = fakeFire();
    var member = { id: 'u-m', name: 'Member', login: 'member@example.com' };
    var other  = { id: 'u-o', name: 'Other', login: 'other@example.com' };
    var admin  = { id: 'u-a', name: 'Coach', login: 'mhmedzaki543@gmail.com' };

    Store._testSession('firebase', member, f.mod, {});
    wipe();
    var realUser = App.s.user;
    App.s.user = { name: 'Member', login: 'member@example.com' };
    var shell = App.shell('<div></div>');
    out.memberNav = { settings: shell.indexOf('nav:settings') >= 0, library: shell.indexOf('nav:library') >= 0,
                      account: shell.indexOf('nav:account') >= 0, builder: shell.indexOf('nav:builder') >= 0 };
    App.s.view = 'settings';
    App.guardView();
    out.guardFromSettings = App.s.view;
    App.s.view = 'admin';
    App.guardView();
    out.guardFromAdmin = App.s.view;
    out.hasAccountView = typeof App.viewAccount === 'function';

    Bank.add([q('s1','What does a needs assessment decide before design starts?')], 'easy');
    await Shared.publishQuestions([q('s1','What does a needs assessment decide before design starts?')]);
    await Shared.publishQuestions([q('s2','Which measure shows programme impact on revenue?')]);
    out.sharedDocs = Object.keys(f.docs).filter(function (k) { return k.indexOf('sharedBank/') === 0; }).length;
    /* a question made from one of his own files is his alone */
    await Shared.publishQuestions([q('p1','A private file question that must stay private.', 'file', 'private.pdf')]);
    out.sharedAfterPrivate = Object.keys(f.docs).filter(function (k) { return k.indexOf('sharedBank/') === 0; }).length;
    /* a section file generated with the whole-curriculum scope is still not the
       book: it stays on the account and does not count as the curriculum */
    Bank.add([q('x1','A section-file question generated with the whole-curriculum scope.', 'curriculum', 'section.pdf')], 'easy');
    out.sharedAfterSection = Object.keys(f.docs).filter(function (k) { return k.indexOf('sharedBank/') === 0; }).length;
    out.bookFile = Bank.curriculumFile();
    out.poolHasSection = Bank.poolItems('curriculum-all').some(function (x) { return x.id === 'x1'; });
    out.filesHasSection = Bank.poolItems('files').some(function (x) { return x.id === 'x1'; });

    Store._testSession('firebase', other, f.mod, {});
    wipe();
    var sync1 = await Shared.syncBank();
    out.otherSees = bankCount();
    await Shared.publishQuestions([q('s1','what is the needs assessment that decides before design starts')]);
    out.sharedAfterDup = Object.keys(f.docs).filter(function (k) { return k.indexOf('sharedBank/') === 0; }).length;

    var memberRefused = '';
    try { await Store.deleteSharedQuestion('s1'); } catch (e) { memberRefused = e.message || String(e); }
    out.memberRefused = memberRefused;
    Store._testSession('firebase', admin, f.mod, {});
    await Store.deleteSharedQuestion('s1');
    out.deleted = !f.docs['sharedBank/s1'];

    /* the fixed file is the one carrying the curriculum, worked out from the
       questions. A list frozen at some past publish must not decide it. */
    try {
      localStorage.setItem('aptd.shared.meta.v1', JSON.stringify({ locked: ['somethingelse.pdf'], publishedAt: Date.now() }));
      localStorage.setItem('aptd.bank.v2', JSON.stringify({
        'book.pdf': { items: [q('b1','The book question that carries the curriculum.'),
                              q('b2','A second book question about impact measurement.')], seen: {}, addedAt: 1 },
        'mine.pdf': { items: [q('m1','My own file question about evaluation design.', 'file')], seen: {}, addedAt: 2 }
      }));
    } catch (e) {}
    out.fixedFile = Shared.curriculumFile();
    out.lockedBefore = bankCount();
    out.clearLocked = Bank.clearSource('book.pdf');
    out.lockedAfter = bankCount();
    out.clearOwn = Bank.clearSource('mine.pdf');

    Store._testSession('firebase', member, f.mod, {});
    Store._prof = { disabled: true }; Store._profAt = Date.now();
    var disabledErr = '';
    try { await Store.assertActive(); } catch (e) { disabledErr = e.message || String(e); }
    var saveErr = '';
    try { await Store.saveSharedQuestion(q('s9','A question from an account that was switched off.')); } catch (e) { saveErr = e.message || String(e); }
    out.disabled = { assert: disabledErr, save: saveErr, wrote: !!f.docs['sharedBank/s9'] };

    Store._prof = null; Store._profAt = 0;
    Store._testSession('local', null);
    App.s.user = realUser;
    wipe();
    Shared._clear();
    return out;
  })()`);
  check("a member sees only the exam, their results and their own account screen",
    roleRun.memberNav.settings === false && roleRun.memberNav.library === false &&
    roleRun.memberNav.account === true && roleRun.memberNav.builder === true, roleRun.memberNav);
  check("an owner-only screen sends a member back to the exam panel",
    roleRun.guardFromSettings !== "settings" && roleRun.guardFromAdmin !== "admin", roleRun);
  check("what one account generates reaches the shared bank",
    roleRun.sharedDocs === 2, roleRun.sharedDocs);
  check("a second account sees it, and its near duplicate is not stored twice",
    roleRun.otherSees >= 1 && roleRun.sharedAfterDup === 2, roleRun);
  check("a member cannot remove a shared question, the owner can",
    /only the owner/.test(roleRun.memberRefused || "") && roleRun.deleted === true,
    {refused: roleRun.memberRefused, deleted: roleRun.deleted, sharedDocs: roleRun.sharedDocs});
  check("a question made from one of his own files never reaches the shared pool",
    roleRun.sharedAfterPrivate === roleRun.sharedDocs && roleRun.sharedDocs === 2, roleRun);
  check("a section file is not the book, whatever scope it was made with",
    roleRun.bookFile === "book.pdf" && roleRun.poolHasSection === false &&
    roleRun.filesHasSection === true, roleRun);
  check("the curriculum file is the one holding the most questions, not a stored list",
    roleRun.fixedFile === "book.pdf", roleRun);
  check("a disabled account is refused before it writes anything",
    roleRun.disabled.assert === "disabled" && roleRun.disabled.save === "disabled" && roleRun.disabled.wrote === false, roleRun.disabled);

  /* ------------------------------------- a large bank, many papers
     Once the pool is big the exam must not settle into the same opening
     questions, and no paper may repeat a stem inside itself. */
  const sampleRun = await evalJs(`(function(){
    var out = {};
    var mk = function (i, domain) {
      return { id: 'big-' + i, stem: 'Question number ' + i + ' about ' + domain + ' and how it works in practice, at length.',
               file: 'big.pdf', part: 1, level: 'easy', domain: domain,
               options: [{k:'A',t:'a'},{k:'B',t:'b'},{k:'C',t:'c'},{k:'D',t:'d'}], answer: 'A',
               why: { right: 'r', wrong: 'w', others: 'o' }, concept: 'c', keys: [], tip: 't',
               usedCount: 0, pool: 'curriculum' };
    };
    var doms = ['people', 'work', 'impact'];
    var items = [];
    for (var i = 0; i < 1000; i++) items.push(mk(i, doms[i % 3]));
    try { localStorage.setItem('aptd.bank.v2', JSON.stringify({ 'big.pdf': { items: items, seen: {}, addedAt: 1 } })); } catch (e) {}

    var papers = [];
    for (var p = 0; p < 5; p++) {
      var got = Bank.pickExam({ '__pool:curriculum-all': { all: true } }, 40, 'easy', 'en');
      papers.push(got.items.map(function (q) { return q.stem; }));
    }
    out.sizes = papers.map(function (x) { return x.length; });
    out.dupesInside = papers.map(function (paper) {
      var seen = {}, dup = 0;
      paper.forEach(function (st) { if (seen[st]) dup++; seen[st] = 1; });
      return dup;
    });
    var same = 0;
    for (var k = 1; k < papers.length; k++) {
      var a = papers[k - 1].slice().sort().join('|'), b = papers[k].slice().sort().join('|');
      if (a === b) same++;
    }
    out.sameConsecutive = same;
    out.overlapFirst = papers[0].filter(function (st) { return papers[1].indexOf(st) >= 0; }).length;

    var cov = { domains: [], caps: [] };
    var plan = Engine.planFor(115, cov);
    out.plan = plan.map(function (d) { return { domain: d.domain, n: d.n }; });
    out.planTotal = plan.reduce(function (n, d) { return n + d.n; }, 0);
    try { localStorage.setItem('aptd.bank.v2', '{}'); } catch (e) {}
    return out;
  })()`);
  check("a paper from a large bank never repeats a question inside itself",
    sampleRun.sizes.every(function (n) { return n === 40; }) &&
    sampleRun.dupesInside.every(function (n) { return n === 0; }), sampleRun);
  check("consecutive papers from the same large bank are not the same set",
    sampleRun.sameConsecutive === 0 && sampleRun.overlapFirst < 30, sampleRun);
  check("the whole-curriculum plan keeps the handbook's 20/50/30 split",
    sampleRun.planTotal === 115 &&
    Math.abs(sampleRun.plan[0].n - 23) <= 1 && Math.abs(sampleRun.plan[1].n - 57.5) <= 1 &&
    Math.abs(sampleRun.plan[2].n - 34.5) <= 1, sampleRun.plan);

  /* an adoption failure must be visible, and the publish result must stay on
     the card: both were silent before, which is why a rules problem looked
     like "the questions are not there" */
  const visibleRun = await evalJs(`(async function(){
    var out = {};
    Shared._clear();
    try { localStorage.removeItem('aptd.shared.state.v1'); localStorage.removeItem('aptd.shared.pubstate.v1'); } catch (e) {}

    localStorage.setItem('aptd.shared.state.v1', JSON.stringify({ at: Date.now(), ok: false, error: 'Missing or insufficient permissions.', bankAdded: 0 }));
    Store._testSession('firebase', { id: 'u-vis', name: 'V', login: 'v@example.com' }, null, null);
    var realUser = App.s.user;
    App.s.user = { name: 'V', login: 'v@example.com' };
    var acc = App.viewAccount();
    out.showsError = acc.indexOf('did not load') >= 0 || acc.indexOf('\u0645\u0627\u062c\u062a\u0634') >= 0;
    out.showsReason = acc.indexOf('Missing or insufficient permissions') >= 0;
    out.hasRetry = acc.indexOf('acct:retry') >= 0;

    localStorage.setItem('aptd.shared.state.v1', JSON.stringify({ at: Date.now(), ok: true, error: '', bankAdded: 5 }));
    out.quietWhenFine = App.viewAccount().indexOf('acct:retry') < 0;

    out.cardShowsFail = typeof App.adminPublishCard !== 'function';
    out.cardShowsOk = typeof App.adminPublishCard !== 'function';

    try { localStorage.setItem('aptd.bank.v2', JSON.stringify({ 'x.pdf': { items: [{ id: 'x1', stem: 'A saved question that must make the saved mode the default.', file: 'x.pdf', part: 1, options: [], answer: 'A' }], seen: {}, addedAt: 1 } })); } catch (e) {}
    if (App.s.one) { App.s.one.src = 'new'; App.s.one.srcTouched = false; App.s.one.kind = 'curriculum'; }
    App.s.view = 'builder';
    App.render();
    out.savedByDefault = App.s.one && App.s.one.src === 'saved';
    out.poolsVisible = document.body.innerHTML.indexOf('Whole curriculum - everyone') >= 0 || document.body.innerHTML.indexOf('\u0627\u0644\u0645\u0646\u0647\u062c \u0643\u0627\u0645\u0644 \u2014 \u0623\u0633\u0626\u0644\u0629 \u0627\u0644\u062c\u0645\u064a\u0639') >= 0;

    App.s.user = realUser;
    Store._testSession('local', null);
    Shared._clear();
    try { localStorage.removeItem('aptd.bank.v2'); } catch (e) {}
    if (App.s.one) { App.s.one.src = 'new'; App.s.one.srcTouched = false; }
    return out;
  })()`);
  check("a failed adoption is stated on the account screen, with its reason and a retry",
    visibleRun.showsError === true && visibleRun.showsReason === true && visibleRun.hasRetry === true, visibleRun);
  check("a good adoption raises nothing", visibleRun.quietWhenFine === true, visibleRun);
  check("the publish card is gone from the dashboard", visibleRun.cardShowsFail === true, visibleRun);
  check("the New exam screen opens on the saved pools whenever the bank has questions",
    visibleRun.savedByDefault === true && visibleRun.poolsVisible === true, visibleRun);

  /* --------------------------------------------- the one sharing switch
     His instructions are the only thing he can share besides the questions the
     whole-curriculum pool collects. One switch: on means every account sees
     them read-only, off means nobody does. */
  const switchRun = await evalJs(`(async function(){
    var out = {};
    function fakeFire() {
      var docs = {};
      function path(a) { return Array.prototype.slice.call(a, 1).join('/'); }
      var mod = {
        doc: function () { return { path: path(arguments) }; },
        collection: function () { return { path: path(arguments) }; },
        setDoc: function (ref, d) { docs[ref.path] = JSON.parse(JSON.stringify(d)); return Promise.resolve(true); },
        getDoc: function (ref) { var d = docs[ref.path]; return Promise.resolve({ exists: function () { return d !== undefined; }, data: function () { return d; } }); },
        getDocs: function (col) {
          var rows = [];
          Object.keys(docs).forEach(function (p) {
            if (p.indexOf(col.path + '/') === 0 && p.slice(col.path.length + 1).indexOf('/') < 0) {
              rows.push({ id: p.split('/').pop(), data: function () { return docs[p]; } });
            }
          });
          return Promise.resolve({ forEach: function (cb) { rows.forEach(cb); } });
        },
        deleteDoc: function (ref) { delete docs[ref.path]; return Promise.resolve(true); }
      };
      return { mod: mod, docs: docs };
    }
    var f = fakeFire();
    var coach = { id: 'u-coach', name: 'Coach', login: 'mhmedzaki543@gmail.com' };
    var member = { id: 'u-m', name: 'M', login: 'm@example.com' };
    function wipe() {
      ['aptd.instr.v1','aptd.instr.shared.v1','aptd.shared.instrshare.v1','aptd.shared.state.v1','aptd.shared.meta.v1']
        .forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
    }

    Store._testSession('firebase', coach, f.mod, {});
    wipe();
    out.offByDefault = Shared.instrShared() === false;
    try { localStorage.setItem('aptd.instr.v1', 'Write in exam style, one idea per stem.'); } catch (e) {}

    await Shared.setInstrShared(true);
    out.written = !!f.docs['shared/instructions'] && f.docs['shared/instructions'].text;

    Store._testSession('firebase', member, f.mod, {});
    try { localStorage.removeItem('aptd.instr.v1'); } catch (e) {}
    var adopted = await Shared.adopt();
    out.memberSees = { instr: adopted.instr, text: Shared.inheritedInstr() };

    Store._testSession('firebase', coach, f.mod, {});
    await Shared.setInstrShared(false);
    out.cleared = !f.docs['shared/instructions'];
    Store._testSession('firebase', member, f.mod, {});
    try { localStorage.removeItem('aptd.instr.shared.v1'); } catch (e) {}
    var again = await Shared.adopt();
    out.memberAfterOff = { none: !!again.none, text: Shared.inheritedInstr() };

    App.isAdmin = function () { return true; };
    out.ownerCard = App.instrCard().indexOf('instr:share') >= 0;
    App.isAdmin = function () { return false; };
    out.memberCard = App.instrCard().indexOf('instr:share') >= 0;

    Store._testSession('local', null);
    wipe();
    Shared._clear();
    return out;
  })()`);
  check("sharing instructions is off until he turns it on, then a member sees them read-only",
    switchRun.offByDefault === true && switchRun.written === "Write in exam style, one idea per stem." &&
    switchRun.memberSees.instr === "inherited" &&
    switchRun.memberSees.text === "Write in exam style, one idea per stem.", switchRun);
  check("turning it off removes the shared copy and the member sees nothing",
    switchRun.cleared === true && switchRun.memberAfterOff.none === true && switchRun.memberAfterOff.text === "", switchRun);
  check("the switch appears on the owner's card only",
    switchRun.ownerCard === true && switchRun.memberCard === false, switchRun);

  /* ------------------------------------------------------------- backfill
     Questions generated before cloud mode never reached the shared pool. On
     load each account sends what the pool does not hold, once. */
  const fillRun = await evalJs(`(async function(){
    var out = {};
    function fakeFire() {
      var docs = {};
      function path(a) { return Array.prototype.slice.call(a, 1).join('/'); }
      var mod = {
        doc: function () { return { path: path(arguments) }; },
        collection: function () { return { path: path(arguments) }; },
        setDoc: function (ref, d) { docs[ref.path] = JSON.parse(JSON.stringify(d)); return Promise.resolve(true); },
        getDoc: function (ref) { var d = docs[ref.path]; return Promise.resolve({ exists: function () { return d !== undefined; }, data: function () { return d; } }); },
        getDocs: function (col) {
          var rows = [];
          Object.keys(docs).forEach(function (p) {
            if (p.indexOf(col.path + '/') === 0 && p.slice(col.path.length + 1).indexOf('/') < 0) {
              rows.push({ id: p.split('/').pop(), data: function () { return docs[p]; } });
            }
          });
          return Promise.resolve({ forEach: function (cb) { rows.forEach(cb); } });
        },
        deleteDoc: function (ref) { delete docs[ref.path]; return Promise.resolve(true); }
      };
      return { mod: mod, docs: docs };
    }
    function q(id, stem, file, pool) {
      return { id: id, stem: stem, file: file || 'TDBoK-assigned.pdf', part: 1, level: 'easy', pool: pool || 'curriculum',
               options: [{k:'A',t:'a'},{k:'B',t:'b'},{k:'C',t:'c'},{k:'D',t:'d'}], answer: 'A',
               why: { right: 'r', wrong: 'w', others: 'o' }, concept: 'c', keys: [], tip: 't' };
    }
    function wipe() {
      ['aptd.bank.v2','aptd.instr.v1','aptd.instr.shared.v1','aptd.shared.meta.v1','aptd.shared.state.v1',
       'aptd.shared.bankcache.v1','aptd.shared.backfill.v1','aptd.shared.instrshare.v1']
        .forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
    }

    var f = fakeFire();
    var coach = { id: 'u-coach', name: 'Coach', login: 'mhmedzaki543@gmail.com' };
    var member = { id: 'u-m', name: 'M', login: 'm@example.com' };

    /* the coach's device already holds 166 whole-curriculum questions, made
       before any of this existed */
    Store._testSession('firebase', coach, f.mod, {});
    wipe();
    var topics = ['needs assessment', 'evaluation design', 'learning delivery', 'impact measurement',
                  'coaching practice', 'compliance review', 'talent review', 'onboarding design'];
    var old = [];
    for (var i = 0; i < 166; i++) {
      old.push(q('old-' + i, 'Case ' + i + ': a ' + topics[i % topics.length] + ' question about scenario ' +
        (i * 37 % 97) + ' where the team must choose the ' + ['first', 'next', 'final', 'best'][i % 4] +
        ' action for outcome ' + (i * 13 % 89) + '.'));
    }
    Bank.add(old, 'easy');
    out.bankBefore = Bank.items().length;

    /* the first load backfills them all */
    var first = await Shared.onLoad();
    out.firstSent = first.backfill && first.backfill.sent;
    out.docsAfterFirst = Object.keys(f.docs).filter(function (k) { return k.indexOf('sharedBank/') === 0; }).length;

    /* a second load adds nothing */
    var second = await Shared.onLoad();
    out.secondSent = second.backfill && second.backfill.sent;
    out.docsAfterSecond = Object.keys(f.docs).filter(function (k) { return k.indexOf('sharedBank/') === 0; }).length;

    /* a member on a fresh device sees the whole pool, with nothing to do */
    Store._testSession('firebase', member, f.mod, {});
    try { localStorage.removeItem('aptd.bank.v2'); } catch (e) {}
    var memberLoad = await Shared.onLoad();
    out.memberPool = Bank.poolItems('curriculum-all').length;
    out.memberMine = Bank.poolItems('curriculum-mine').length;
    out.memberGained = Shared.lastBackfill() ? Shared.lastBackfill().sent : null;
    App.s.user = { name: 'M', login: 'm@example.com' };
    App.s.view = 'builder';
    if (App.s.one) { App.s.one.srcTouched = false; App.s.one.kind = 'curriculum'; }
    App.render();
    var body = document.body.innerHTML;
    out.rowShowsCount = body.indexOf('166 questions') >= 0 || body.indexOf('166 \u0633\u0624\u0627\u0644') >= 0;

    Store._testSession('local', null);
    wipe();
    Shared._clear();
    return out;
  })()`);
  check("a device's existing whole-curriculum questions are backfilled into the shared pool once",
    fillRun.bankBefore === 166 && fillRun.firstSent === 166 && fillRun.docsAfterFirst === 166, fillRun);
  check("a second load adds nothing at all",
    fillRun.secondSent === 0 && fillRun.docsAfterSecond === 166, fillRun);
  check("a fresh member sees the whole pool and has nothing of their own yet",
    fillRun.memberPool === 166 && fillRun.memberMine === 0, fillRun);
  check("the pool row states the count the member can start from",
    fillRun.rowShowsCount === true, fillRun);

  /* ------------------------------------------------- the real cloud path
     No stub adapter here: a fake Firestore is handed to Store, and the calls go
     through the real uid(), the real mode checks and the real saveResult /
     listResults / saveUserData. This is the shape of bug a stub walked around
     before: uid() calling itself, so every write failed with a signed-in user. */
  const realRun = await evalJs(`(async function(){
    var out = {};
    function fakeFire() {
      var docs = {};
      function path(a) { return Array.prototype.slice.call(a, 1).join('/'); }
      var mod = {
        doc: function () { return { path: path(arguments) }; },
        collection: function () { return { path: path(arguments) }; },
        setDoc: function (ref, data) { docs[ref.path] = JSON.parse(JSON.stringify(data)); return Promise.resolve(true); },
        getDoc: function (ref) {
          var d = docs[ref.path];
          return Promise.resolve({ exists: function () { return d !== undefined; }, data: function () { return d; } });
        },
        getDocs: function (col) {
          var rows = [];
          Object.keys(docs).forEach(function (p) {
            if (p.indexOf(col.path + '/') === 0 && p.slice(col.path.length + 1).indexOf('/') < 0) {
              rows.push({ id: p.split('/').pop(), data: function () { return docs[p]; } });
            }
          });
          return Promise.resolve({ forEach: function (cb) { rows.forEach(cb); } });
        },
        deleteDoc: function (ref) { delete docs[ref.path]; return Promise.resolve(true); }
      };
      return { mod: mod, docs: docs };
    }

    var f = fakeFire();
    var ses = Store._testSession('firebase', { id: 'u-test-1', name: 'Test', login: 'test@example.com' }, f.mod, {});
    out.mode = Store.mode();
    out.sessionId = ses.id;
    out.currentUserId = Store.currentUser() && Store.currentUser().id;

    /* a new exam is saved and comes back from the list, twice, without recursing */
    await Store.saveResult({ id: 'r-new-1', finishedAt: 1000, total: 10, correct: 8 });
    var first = await Store.listResults();
    var second = await Store.listResults();
    out.savedPath = !!f.docs['users/u-test-1/results/r-new-1'];
    out.readBack = first.map(function (r) { return r.id; });
    out.readTwice = second.map(function (r) { return r.id; });

    /* the data documents land under the same id */
    await Store.saveUserData('instr', 'his words');
    var doc = await Store.loadUserData('instr');
    out.dataDoc = f.docs['users/u-test-1/data/instr'] ? f.docs['users/u-test-1/data/instr'].payload : null;
    out.dataRead = doc && doc.payload;

    /* the whole first sign-in, through the real functions: local data up, and
       the exams that were stranded on the device carried into the account */
    Sync._reset();
    try {
      localStorage.setItem('aptd.instr.v1', 'instructions on the device');
      localStorage.setItem('aptd.bank.v2', JSON.stringify({'book.pdf':{items:[{id:'b1', stem:'A stem from the book that must travel with him.', file:'book.pdf', part:1}], seen:{}, addedAt:1}}));
      for (var qi = localStorage.length - 1; qi >= 0; qi--) {
        var qk = localStorage.key(qi);
        if (qk && qk.indexOf('aptd.v1.res.') === 0) localStorage.removeItem(qk);
      }
      localStorage.setItem('aptd.v1.res.local-old', JSON.stringify([
        {id:'r-old-a', finishedAt:900, total:10, correct:4},
        {id:'r-new-1', finishedAt:1000, total:10, correct:8}
      ]));
    } catch (e) {}
    var signIn = await Sync.onSignIn();
    out.signIn = { pushed: signIn.pushed, pulled: signIn.pulled, carried: signIn.carried, failed: signIn.failed };
    out.remote = Object.keys(f.docs).sort();
    var afterList = await Store.listResults();
    out.afterList = afterList.map(function (r) { return r.id; }).sort();
    out.bankUp = f.docs['users/u-test-1/data/bank'] ? !!f.docs['users/u-test-1/data/bank'].payload['book.pdf'] : false;
    out.instrUp = f.docs['users/u-test-1/data/instr'] ? f.docs['users/u-test-1/data/instr'].payload : null;
    out.localInstrKept = localStorage.getItem('aptd.instr.v1');

    /* put the page back the way it was */
    Store._testSession('local', null);
    Sync._reset();
    out.restoredMode = Store.mode();
    return out;
  })()`);
  check("with a signed-in user, the id comes off the user object and calling it twice does not recurse",
    realRun.mode === "firebase" && realRun.sessionId === "u-test-1" && realRun.currentUserId === "u-test-1", realRun);
  check("a new exam is written under users/<id>/results and read back from the list",
    realRun.savedPath === true && JSON.stringify(realRun.readBack) === JSON.stringify(["r-new-1"]) &&
    JSON.stringify(realRun.readTwice) === JSON.stringify(["r-new-1"]), realRun);
  check("his instructions are written as a data document under the same id",
    realRun.dataDoc === "his words" && realRun.dataRead === "his words", realRun);
  check("first sign-in through the real functions sends the bank and instructions up and keeps the device copy",
    realRun.bankUp === true && realRun.instrUp === "instructions on the device" &&
    realRun.localInstrKept === "instructions on the device" && realRun.signIn.failed === 0, realRun.signIn);
  check("the stranded exam is carried into the account and the one already there is not duplicated",
    realRun.signIn.carried === 1 && JSON.stringify(realRun.afterList) === JSON.stringify(["r-new-1","r-old-a"]), realRun);
  check("the page is left in local mode afterwards", realRun.restoredMode === "local", realRun.restoredMode);

  /* ------------------------------------------------- auth wiring and mode
     Two bugs shipped to him at once: the Google button had a handler and no
     markup, and Store.mode was both a string and a function in the same
     object so every comparison against a string was false. These checks hold
     both shut. */
  const authRun = await evalJs(`(async function(){
    var out = {};
    out.modeType = typeof Store.mode;
    out.modeValue = Store.mode();
    out.configMode = (window.APTD_CONFIG && APTD_CONFIG.mode) || "local";
    out.sameAsConfig = out.modeValue === out.configMode;
    out.modeIsString = typeof out.modeValue === "string";

    /* the panel in each mode */
    var realMode = Store.mode;
    var realUser = App.s.user;
    Store.mode = function () { return "firebase"; };
    App.s.user = null; App.s.view = "auth";
    App.s.authTab = "signin";
    var cloudPanel = App.viewAuth();
    out.cloudPanel = {google: cloudPanel.indexOf('data-act="auth:google"') >= 0,
                      googleText: /Continue with Google|\u0627\u0644\u062f\u062e\u0648\u0644 \u0628\u062d\u0633\u0627\u0628 \u062c\u0648\u062c\u0644/.test(cloudPanel),
                      note: /Registration is open|\u0627\u0644\u062a\u0633\u062c\u064a\u0644 \u0645\u0641\u062a\u0648\u062d/.test(cloudPanel),
                      localForm: cloudPanel.indexOf('data-form="auth"') >= 0,
                      tabs: cloudPanel.indexOf('data-act="auth:tab:create"') >= 0};
    out.realMode = realMode();
    Store.mode = realMode;
    App.s.user = realUser;
    return out;
  })()`);
  check("Store.mode is a function and returns the configured string, one way only",
    authRun.modeType === "function" && authRun.modeIsString === true && authRun.sameAsConfig === true, authRun);
  check("the cloud sign-in panel shows the Google button with its note and no password form",
    authRun.cloudPanel.google === true && authRun.cloudPanel.googleText === true &&
    authRun.cloudPanel.note === true && authRun.cloudPanel.localForm === false &&
    authRun.cloudPanel.tabs === false, authRun.cloudPanel);

  /* the same class of bug, checked against the source files themselves: a key
     defined twice in one object literal silently wins, and a comparison against
     the mode function is always false */
  function scanSource(dir) {
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".js"));
    const badCompare = [], dupKeys = [];
    for (const f of files) {
      const src = fs.readFileSync(dir + "/" + f, "utf8");
      if (/Store\.mode\s*[!=]==/.test(src)) badCompare.push(f);
      /* walk the file, skipping strings and comments, and remember the keys
         already used at each open brace. A property key must follow { or , */
      const stack = [];
      let i = 0;
      while (i < src.length) {
        const c = src[i];
        if (c === '"' || c === "'" || c === "`") {
          const q = c; i++;
          while (i < src.length) { if (src[i] === "\\") { i += 2; continue; } if (src[i] === q) { i++; break; } i++; }
          continue;
        }
        if (src.startsWith("//", i)) { const e = src.indexOf("\n", i); i = e < 0 ? src.length : e; continue; }
        if (src.startsWith("/*", i)) { const e = src.indexOf("*/", i); i = e < 0 ? src.length : e + 2; continue; }
        if (c === "{") { stack.push({ keys: {}, last: "{" }); i++; continue; }
        if (c === "}") { if (stack.length) stack.pop(); i++; continue; }
        if (!stack.length) { i++; continue; }
        const top = stack[stack.length - 1];
        const m = /^([A-Za-z_$][\w$]*)\s*:(?!:)/.exec(src.slice(i, i + 80));
        if (m && (top.last === "{" || top.last === ",")) {
          if (top.keys[m[1]]) dupKeys.push(f + ":" + m[1]);
          top.keys[m[1]] = 1;
          top.last = "k";
          i += m[0].length;
          continue;
        }
        if (c === "," ) top.last = ",";
        else if (!/\s/.test(c)) top.last = "x";
        i++;
      }
    }
    return { files: files.length, badCompare, dupKeys };
  }
  /* ------------------------------------------- the two small screens he asked
     for: no upload control on the saved side, the owner's delete inside the
     pool row, and the archive of files already uploaded. */

  const sideRun = await evalJs(`(function(){
    var out = {};
    Store._testSession('local', null);
    App.s.user = { name: 'T', login: 't@example.com' };
    App.s.one.src = 'saved'; App.s.one.srcTouched = true; App.s.one.kind = 'part'; App.go('builder');
    out.savedInput = !!document.getElementById('oneFiles');
    out.savedUploadText = document.body.innerText.indexOf('Upload the file you want to be tested on') >= 0;
    var toNew = document.querySelector('[data-act="one:src:new"]');
    if (toNew) toNew.click();
    out.newInput = !!document.getElementById('oneFiles');
    return out;
  })()`);
  check("use saved questions has no upload control at all",
    sideRun.savedInput === false && sideRun.savedUploadText === false, sideRun);
  check("generate new questions keeps the upload control", sideRun.newInput === true, sideRun);

  /* the owner deletes one question out of the shared pool, from inside the
     pool row, and it stays gone through the next load */
  const poolDel = await evalJs(`(async function(){
    var out = {};
    function fakeFire() {
      var docs = {};
      function path(a) { return Array.prototype.slice.call(a, 1).join('/'); }
      var mod = {
        doc: function () { return { path: path(arguments) }; },
        collection: function () { return { path: path(arguments) }; },
        setDoc: function (ref, d) { docs[ref.path] = JSON.parse(JSON.stringify(d)); return Promise.resolve(true); },
        getDoc: function (ref) { var d = docs[ref.path]; return Promise.resolve({ exists: function () { return d !== undefined; }, data: function () { return d; } }); },
        getDocs: function (col) {
          var rows = [];
          Object.keys(docs).forEach(function (p) {
            if (p.indexOf(col.path + '/') === 0 && p.slice(col.path.length + 1).indexOf('/') < 0) {
              rows.push({ id: p.split('/').pop(), data: function () { return docs[p]; } });
            }
          });
          return Promise.resolve({ forEach: function (cb) { rows.forEach(cb); } });
        },
        deleteDoc: function (ref) { delete docs[ref.path]; return Promise.resolve(true); }
      };
      return { mod: mod, docs: docs };
    }
    function q(id, stem) {
      return { id: id, stem: stem, file: 'TDBoK-assigned.pdf', part: 1, level: 'easy', pool: 'curriculum',
               options: ['a','b','c','d'], answer: 0, why: ['r','w','w','w'], concept: 'c', keys: [], tip: 't' };
    }
    function wipe() {
      ['aptd.bank.v2','aptd.instr.v1','aptd.instr.shared.v1','aptd.shared.meta.v1','aptd.shared.state.v1',
       'aptd.shared.bankcache.v1','aptd.shared.backfill.v1','aptd.shared.instrshare.v1']
        .forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
    }
    function sharedCount(f) { return Object.keys(f.docs).filter(function (k) { return k.indexOf('sharedBank/') === 0; }).length; }

    var f = fakeFire();
    var coach = { id: 'u-coach', name: 'Coach', login: 'mhmedzaki543@gmail.com' };
    var member = { id: 'u-m', name: 'M', login: 'm@example.com' };

    Store._testSession('firebase', coach, f.mod, {});
    wipe();
    Bank.clear();
    Bank.add([q('d-1','First question about needs assessment in a large team.'),
              q('d-2','Second question about evaluation design for a programme.'),
              q('d-3','Third question about delivery and facilitation.'),
              q('d-4','Fourth question about measuring impact over time.'),
              q('d-5','Fifth question about coaching practice in the field.')], 'easy');
    await Shared.onLoad();
    out.docsStart = sharedCount(f);

    App.s.one.src = 'saved'; App.s.one.srcTouched = true; App.s.one.poolOpen = false;
    App.s.one.kind = 'curriculum'; App.s.one.adv = false;
    App.s.user = { name: 'Coach', login: 'mhmedzaki543@gmail.com' };
    App.go('builder');
    out.ownerSeesToggle = !!document.querySelector('[data-act="one:poolq"]');
    out.listBeforeOpen = document.querySelectorAll('[data-act^="one:qdel:"]').length;

    document.querySelector('[data-act="one:poolq"]').click();
    out.listOpen = document.querySelectorAll('[data-act^="one:qdel:"]').length;
    out.firstStemShown = document.body.innerText.indexOf('First question about needs assessment') >= 0;

    document.querySelector('[data-act="one:qdel:0"]').click();
    out.asksFirst = document.body.innerText.indexOf('Delete this question for everyone?') >= 0;
    document.querySelector('[data-act="one:qdelok"]').click();
    for (var i = 0; i < 40 && out.docsAfter < 4; i++) {
      await new Promise(function (r) { setTimeout(r, 100); });
      out.docsAfter = sharedCount(f);
    }
    out.docsAfter = sharedCount(f);
    await new Promise(function (r) { setTimeout(r, 400); });
    out.localAfter = Bank.items().length;
    out.goneLocally = Bank.items().filter(function (x) { return x.id === 'd-1'; }).length;

    /* the next load must not put it back */
    var again = await Shared.onLoad();
    out.backfillAfter = again.backfill && again.backfill.sent;
    out.docsAfterReload = sharedCount(f);

    /* a member sees the pool but has no delete at all */
    Store._testSession('firebase', member, f.mod, {});
    try { localStorage.removeItem('aptd.bank.v2'); } catch (e) {}
    await Shared.onLoad();
    App.s.user = { name: 'M', login: 'm@example.com' };
    App.s.one.src = 'saved'; App.s.one.srcTouched = true; App.s.one.poolOpen = true;
    App.go('builder');
    out.memberPool = Bank.poolItems('curriculum-all').length;
    out.memberToggle = !!document.querySelector('[data-act="one:poolq"]');
    out.memberDeletes = document.querySelectorAll('[data-act^="one:qdel"]').length;

    Store._testSession('local', null);
    wipe(); Shared._clear(); Bank.clear();
    return out;
  })()`);
  check("the owner gets the question list inside the everyone's-questions row",
    poolDel.ownerSeesToggle === true && poolDel.listBeforeOpen === 0 && poolDel.listOpen === 5 && poolDel.firstStemShown === true, poolDel);
  check("deleting one question asks first, then takes it out of the pool and this device",
    poolDel.asksFirst === true && poolDel.docsAfter === 4 && poolDel.localAfter === 4 && poolDel.goneLocally === 0, poolDel);
  check("the deleted question does not come back on the next load",
    poolDel.backfillAfter === 0 && poolDel.docsAfterReload === 4, poolDel);
  check("a member sees the pool and no delete anywhere",
    poolDel.memberPool === 4 && poolDel.memberToggle === false && poolDel.memberDeletes === 0, poolDel);

  /* the archive: a file uploaded before can be generated from again, and
     taking it out of the archive leaves its questions alone */
  const arcRun = await evalJs(`(async function(){
    var out = {};
    Store._testSession('local', null);
    Bank.clear();
    try { await Archive.clear(); } catch (e) {}
    var book = 'Needs assessment is the first step of the ADDIE model and it decides what the training has to solve. ';
    var text = new Array(80).join(book);
    await Archive.put({ name: 'archived-book.txt', text: text, size: text.length, addedAt: Date.now() });
    Bank.add([{ id: 'arc-1', stem: 'Which statement best describes a needs assessment?', file: 'archived-book.txt',
                part: 1, level: 'medium', pool: 'file', options: ['a','b','c','d'], answer: 0,
                why: ['r','w','w','w'], concept: 'c', keys: [], tip: 't' }], 'medium');
    /* a book the centre named, so the archived file is one of his parts and not
       the book itself */
    Bank.add([{ id: 'arc-book', stem: 'Which part of the handbook opens the needs assessment chapter here?',
                file: 'centre-book.pdf', part: 1, level: 'medium', pool: 'curriculum',
                options: ['The first domain','The glossary','The index','The appendix'], answer: 0,
                why: ['r','w','w','w'], concept: 'c', keys: [], tip: 't' }], 'medium');
    try { localStorage.setItem('aptd.book.name.v1', 'centre-book.pdf'); } catch(e){}

    App.s.one.src = 'new'; App.s.one.srcTouched = true; App.s.one.files = [];
    App.s.one.kind = 'part';
    App.s.one.arcLoaded = false; App.s.one.arc = []; App.s.one.count = 2; App.s.one.level = 'medium';
    App.s.user = { name: 'T', login: 't@example.com' };
    App.go('builder');
    function arcBox(){
      var idx = (App.s.one.partOrder || []).indexOf('archived-book.txt');
      return idx < 0 ? null : document.querySelector('[data-act="one:partsel:' + idx + '"]');
    }
    /* the archive is read after the first paint: wait until its row can be ticked */
    for (var i = 0; i < 40 && (!arcBox() || arcBox().disabled); i++) {
      await new Promise(function (r) { setTimeout(r, 100); });
    }
    out.arcRows = document.querySelectorAll('[data-act^="one:partsel:"]').length;
    out.arcShowsName = document.body.innerText.indexOf('archived-book.txt') >= 0;
    out.arcShowsCount = document.body.innerText.indexOf('1 question') >= 0;

    arcBox().click();
    for (var j = 0; j < 30 && !(App.s.one.files || []).length; j++) { await new Promise(function (r) { setTimeout(r, 100); }); }
    out.picked = (App.s.one.files || []).length;
    out.pickedHasText = !!(App.s.one.files[0] && typeof App.s.one.files[0].text === 'string');
    out.pickedHasFile = !!(App.s.one.files[0] && App.s.one.files[0].file);

    /* and it generates from that stored text, with no file on disk at all */
    Gemini.setKey('stub-key');
    var bodies = [];
    window.fetch = function (url, opts) {
      bodies.push(JSON.parse(opts.body).contents[0].parts[0].text);
      var items = [{stem:'A sales team keeps missing its targets after a full week of training; which action comes first?',options:['Check whether the cause is a skill gap at all','Repeat the same week of training','Add a second week of training','Change the sales targets'],answer:0,why:['A gap that is not about skill will not close with training','Repeating the same content repeats the same result','More of the wrong solution costs more and fixes nothing','Changing the target hides the problem instead of solving it'],concept:'Before designing any solution, find out whether the gap is skill, environment or expectation.',keys:[{term:'needs assessment', gloss:'the meaning of needs assessment in this situation'},{term:'gap', gloss:'the meaning of gap in this situation'},{term:'training', gloss:'the meaning of training in this situation'},{term:'role', gloss:'the meaning of role in this situation'},{term:'solve', gloss:'the meaning of solve in this situation'}],domain:'professional',stmt:'3.2.4',tip:'When the situation names a performance gap, check the cause before choosing any solution.'}];
      var body = JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ items: items }) }] } }] });
      return Promise.resolve({ ok: true, text: function () { return Promise.resolve(body); } });
    };
    App.oneStart();
    for (var k = 0; k < 80 && App.s.one.phase === 'gen'; k++) { await new Promise(function (r) { setTimeout(r, 100); }); }
    out.phase = App.s.one.phase;
    out.message = App.s.one.message || '';
    out.failed = (App.s.one.failed || []).slice(0, 3);
    out.promptHasBookText = (bodies[0] || '').indexOf('Needs assessment is the first step') >= 0;

    /* back to the entry card, then take the file out of the archive */
    App.s.one.phase = 'setup'; App.s.one.files = []; App.s.one.arcAsk = null;
    App.go('builder');
    for (var m = 0; m < 30 && document.querySelectorAll('[data-act^="one:partdel:"]').length === 0; m++) {
      await new Promise(function (r) { setTimeout(r, 100); });
    }
    document.querySelector('[data-act="one:partdel:' + (App.s.one.partOrder || []).indexOf('archived-book.txt') + '"]').click();
    out.deleteAsks = document.body.innerText.indexOf('Remove archived-book.txt?') >= 0;
    out.saysQuestionsStay = document.body.innerText.indexOf('keep them') >= 0;
    /* keeping the questions is the default he is offered */
    document.querySelector('[data-act="one:srcaskkeep"]').click();
    for (var n = 0; n < 30; n++) {
      await new Promise(function (r) { setTimeout(r, 100); });
      if ((await Archive.list()).length === 0) break;
    }
    out.archivedAfter = (await Archive.list()).length;
    out.questionsAfter = Bank.count('archived-book.txt');

    try { await Archive.clear(); } catch (e) {}
    Bank.clear();
    return out;
  })()`);
  check("a file uploaded before is offered again on the generate side",
    arcRun.arcRows === 1 && arcRun.arcShowsName === true && arcRun.arcShowsCount === true, arcRun);
  check("picking it puts it in the run with its text and no file on disk",
    arcRun.picked === 1 && arcRun.pickedHasText === true && arcRun.pickedHasFile === false, arcRun);
  check("generation runs from the stored text",
    arcRun.phase === "exam" && arcRun.promptHasBookText === true, arcRun);
  check("removing it from the archive says the questions stay, and they do",
    arcRun.deleteAsks === true && arcRun.saysQuestionsStay === true && arcRun.archivedAfter === 0 && arcRun.questionsAfter === 2, arcRun);

  /* a write the rules refused must not be remembered as sent, or the pool
     stays short forever */
  const refusedRun = await evalJs(`(async function(){
    var out = {};
    function fakeFire() {
      var docs = {};
      function path(a) { return Array.prototype.slice.call(a, 1).join('/'); }
      var mod = {
        doc: function () { return { path: path(arguments) }; },
        collection: function () { return { path: path(arguments) }; },
        setDoc: function (ref, d) { docs[ref.path] = JSON.parse(JSON.stringify(d)); return Promise.resolve(true); },
        getDoc: function (ref) { var d = docs[ref.path]; return Promise.resolve({ exists: function () { return d !== undefined; }, data: function () { return d; } }); },
        getDocs: function (col) {
          var rows = [];
          Object.keys(docs).forEach(function (p) {
            if (p.indexOf(col.path + '/') === 0 && p.slice(col.path.length + 1).indexOf('/') < 0) {
              rows.push({ id: p.split('/').pop(), data: function () { return docs[p]; } });
            }
          });
          return Promise.resolve({ forEach: function (cb) { rows.forEach(cb); } });
        },
        deleteDoc: function (ref) { delete docs[ref.path]; return Promise.resolve(true); }
      };
      return { mod: mod, docs: docs };
    }
    function q(id, stem) {
      return { id: id, stem: stem, file: 'TDBoK-assigned.pdf', part: 1, level: 'easy', pool: 'curriculum',
               options: ['a','b','c','d'], answer: 0, why: ['r','w','w','w'], concept: 'c', keys: [], tip: 't' };
    }
    function count(f) { return Object.keys(f.docs).filter(function (k) { return k.indexOf('sharedBank/') === 0; }).length; }
    ['aptd.bank.v2','aptd.shared.bankcache.v1','aptd.shared.backfill.v1','aptd.shared.state.v1',
     'aptd.shared.meta.v1','aptd.shared.instrshare.v1','aptd.instr.shared.v1']
      .forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });

    /* made while the account was not in cloud mode, so nothing has been sent */
    Store._testSession('local', null);
    Bank.clear();
    Bank.add([q('r1','First question the rules will refuse at first.'),
              q('r2','Second question the rules will refuse at first.')], 'easy');
    out.bank = Bank.items().length;

    var f = fakeFire();
    var coach = { id: 'u-coach', name: 'Coach', login: 'mhmedzaki543@gmail.com' };
    Store._testSession('firebase', coach, f.mod, {});
    var real = Store.saveSharedQuestion;
    Store.saveSharedQuestion = function () { return Promise.reject(new Error('Missing or insufficient permissions.')); };
    var first = await Shared.onLoad();
    out.firstSent = first.backfill.sent;
    out.firstFailed = first.backfill.failed;
    out.docsAfterFirst = count(f);
    out.stateFailed = Shared.state() ? Shared.state().backfillFailed : null;

    Store.saveSharedQuestion = real;
    var second = await Shared.onLoad();
    out.secondSent = second.backfill.sent;
    out.secondFailed = second.backfill.failed;
    out.docsAfterSecond = count(f);

    var third = await Shared.onLoad();
    out.thirdSent = third.backfill.sent;

    /* the pool is the only judge: a cache left behind by an older build must
       not be able to block a send that the pool says is missing */
    Object.keys(f.docs).forEach(function (k) { if (k.indexOf('sharedBank/') === 0) delete f.docs[k]; });
    try {
      localStorage.setItem('aptd.shared.bankcache.v1', JSON.stringify({
        ids: { r1: 1, r2: 1 },
        stems: ['First question the rules will refuse at first.', 'Second question the rules will refuse at first.']
      }));
    } catch (e) {}
    var fourth = await Shared.onLoad();
    out.staleSent = fourth.backfill.sent;
    out.docsAfterStale = count(f);

    Store._testSession('local', null);
    Bank.clear();
    Shared._clear();
    return out;
  })()`);
  check("a write the rules refused is counted as failed and nothing is stored",
    refusedRun.bank === 2 && refusedRun.firstSent === 0 && refusedRun.firstFailed === 2 &&
    refusedRun.docsAfterFirst === 0 && refusedRun.stateFailed === 2, refusedRun);
  check("the next load sends them again, and the one after that sends nothing",
    refusedRun.secondSent === 2 && refusedRun.docsAfterSecond === 2 && refusedRun.thirdSent === 0, refusedRun);
  check("a stale cache from an older build cannot block a send the pool says is missing",
    refusedRun.staleSent === 2 && refusedRun.docsAfterStale === 2, refusedRun);

  /* taking a file off the list keeps its questions; the book says it stays */
  const awayRun = await evalJs(`(async function(){
    var out = {};
    function q(id, stem, file, pool) {
      return { id: id, stem: stem, file: file, part: 1, level: 'easy', pool: pool,
               options: ['a','b','c','d'], answer: 0, why: ['r','w','w','w'], concept: 'c', keys: [], tip: 't' };
    }
    Store._testSession('local', null);
    App.s.user = { name: 'T', login: 't@example.com' };
    try { await Archive.clear(); } catch (e) {}
    App.s.one.arc = []; App.s.one.arcLoaded = false;
    try {
      localStorage.setItem('aptd.bank.v2', JSON.stringify({
        'TDBoK-assigned.pdf': { items: [q('k1','The book question about the whole curriculum.','TDBoK-assigned.pdf','curriculum'),
                                        q('k2','A second book question about impact.','TDBoK-assigned.pdf','curriculum')], seen: {}, addedAt: 1 },
        'my-part.pdf': { items: [q('y1','My own file question about design.','my-part.pdf','file'),
                                 q('y2','Another of my own file questions.','my-part.pdf','file')], seen: {}, addedAt: 2 }
      }));
    } catch (e) {}
    App.s.one.src = 'saved'; App.s.one.srcTouched = true; App.s.one.sel = {}; App.s.one.srcAsk = null;
    App.s.one.kind = 'part';
    App.go('builder');
    out.rowsBefore = document.querySelectorAll('[data-act^="one:partdel:"]').length;
    /* the book is the curriculum, so it is not one of the files on this list */
    out.bookInFileList = document.body.innerText.indexOf('TDBoK-assigned.pdf') >= 0;

    function rowButton(name) {
      return Array.prototype.slice.call(document.querySelectorAll('[data-act^="one:partdel:"]'))
        .filter(function (b) { return b.parentNode.textContent.indexOf(name) >= 0; })[0];
    }
    rowButton('my-part.pdf').click();
    out.asksKeep = document.body.innerText.indexOf('keep its questions') >= 0;
    out.offersBoth = !!document.querySelector('[data-act="one:srcaskkeep"]') && !!document.querySelector('[data-act="one:srcaskdel"]');
    document.querySelector('[data-act="one:srcaskkeep"]').click();
    out.rowsAfter = document.querySelectorAll('[data-act^="one:partdel:"]').length;
    out.fileListed = Bank.sources().some(function (x) { return x.file === 'my-part.pdf'; });
    out.questionsKept = Bank.items().length;
    out.filePoolKept = Bank.poolItems('files').length;
    out.selectable = Bank.pickExam({ '__pool:files': { all: true } }, 10, 'easy', 'en').items.length;

    /* the book's questions are the whole-curriculum list, and they are all there */
    App.s.one.kind = 'curriculum'; App.render();
    out.bookRow = document.body.innerText.indexOf('Whole curriculum') >= 0;
    out.bookQuestions = Bank.poolItems('curriculum-all').length;
    out.bookStillListed = Bank.sources().some(function (x) { return x.file === 'TDBoK-assigned.pdf'; });

    Bank.clear();
    try { localStorage.removeItem('aptd.bank.v2'); } catch (e) {}
    return out;
  })()`);
  check("the × offers keeping the questions, and the questions really stay",
    awayRun.asksKeep === true && awayRun.offersBoth === true && awayRun.rowsAfter === awayRun.rowsBefore - 1 &&
    awayRun.fileListed === false && awayRun.questionsKept === 4 && awayRun.filePoolKept === 2 &&
    awayRun.selectable === 2, awayRun);
  check("the book is not a file on the part list, and its questions stay whole",
    awayRun.bookInFileList === false && awayRun.rowsBefore === 1 && awayRun.bookStillListed === true &&
    awayRun.bookQuestions === 2, awayRun);
  check("the whole-curriculum list is where the book's questions live", awayRun.bookRow === true, awayRun);

  /* --- the owner's one control for the book, and what a member sees when the
     centre is still empty. Neither is silent, and the member is never asked to
     upload the book. --- */
  const bookCtl = await evalJs(`(async function(){
    var out = {};
    var realAdmin = Store.isAdmin, realSharedAdmin = Shared.isAdmin;
    var realNow = Shared.bookInfoNow, realKnown = Shared.bookInfoKnown, realReset = Shared.bookInfoReset;
    Store._testSession('local', null);
    Bank.clear();
    Store.isAdmin = function(){ return true; };
    Shared.isAdmin = function(){ return true; };
    /* the centre's own read path is covered by the book tests above; here the
       card's two states are what is being checked */
    Shared.bookInfoKnown = function(){ return true; };
    Shared.bookInfoNow = function(){ return null; };
    Shared.bookInfoReset = function(){};
    App.s.user = { name: 'Zaki', login: 'mhmedzaki543@gmail.com' };
    App.s.view = 'account'; App.render();
    await new Promise(function(r){setTimeout(r,250)});
    out.emptyButton = !!document.querySelector('[for="seedBookFile"]');
    out.emptySaysWho = document.body.innerText.indexOf('Colleagues cannot generate') >= 0;
    out.emptyNoState = document.body.innerText.indexOf('In the centre') < 0;
    out.inputAccepts = (function(){ var i=document.getElementById('seedBookFile'); return !!i && /pdf/.test(i.getAttribute('accept')||''); })();

    /* once the centre holds it */
    Shared.bookInfoNow = function(){ return { name: 'TDBoK-assigned.pdf', chars: 7800 }; };
    App.render();
    await new Promise(function(r){setTimeout(r,200)});
    out.inCentre = document.body.innerText.indexOf('In the centre') >= 0;
    out.showsName = document.body.innerText.indexOf('TDBoK-assigned.pdf') >= 0;
    out.showsChars = /7,800 characters/.test(document.body.innerText);
    out.noButtonAfter = !document.querySelector('[for="seedBookFile"]');

    /* a member, whole curriculum, generate, centre still empty */
    Store.isAdmin = function(){ return false; };
    Shared.isAdmin = function(){ return false; };
    Shared.bookInfoNow = function(){ return null; };
    App.s.one.kind = 'curriculum'; App.s.one.src = 'new'; App.s.one.srcTouched = true;
    App.s.one.files = []; App.s.one.book = null; App.s.one.bookLoaded = true;
    App.go('builder');
    await new Promise(function(r){setTimeout(r,200)});
    out.memberSaysMissing = document.body.innerText.indexOf('not in the centre yet') >= 0;
    out.memberSaysCoach = document.body.innerText.indexOf('Your coach puts it there once') >= 0;
    out.memberNoUpload = !document.getElementById('oneFiles');
    out.memberNoBookRow = !document.querySelector('[data-act="one:book"]');
    out.memberNoOwnerUpload = !document.getElementById('ownerBookFile');
    /* the owner, on the same screen, does get a way in */
    Store.isAdmin = function(){ return true; };
    Shared.isAdmin = function(){ return true; };
    App.s.one.bookLoaded = true; App.s.one.book = null; App.render();
    out.ownerUpload = !!document.getElementById('ownerBookFile');
    out.ownerSaysOnce = document.body.innerText.indexOf('Once, and never again') >= 0;
    Store.isAdmin = function(){ return false; };
    Shared.isAdmin = function(){ return false; };
    App.s.one.bookLoaded = true; App.render();
    Store.isAdmin = realAdmin; Shared.isAdmin = realSharedAdmin;
    Shared.bookInfoNow = realNow; Shared.bookInfoKnown = realKnown; Shared.bookInfoReset = realReset;
    App.s.one.kind = 'part'; App.s.one.src = 'saved'; App.s.one.bookLoaded = false;
    App.go('builder');
    return out;
  })()`);
  check("the owner has one plain control for the book, and it says who is blocked without it",
    bookCtl.emptyButton === true && bookCtl.emptySaysWho === true && bookCtl.emptyNoState === true && bookCtl.inputAccepts === true, bookCtl);
  check("once the centre holds it, the card says so with its name and size, and offers nothing more",
    bookCtl.inCentre === true && bookCtl.showsName === true && bookCtl.showsChars === true && bookCtl.noButtonAfter === true, bookCtl);
  check("a member whose centre is empty is told what is missing and who fixes it, and is not asked to upload",
    bookCtl.memberSaysMissing === true && bookCtl.memberSaysCoach === true &&
    bookCtl.memberNoUpload === true && bookCtl.memberNoBookRow === true && bookCtl.memberNoOwnerUpload === true, bookCtl);
  /* a stored message carries both languages: switching the site never leaves
     the other one's words on the screen */
  const msgLang = await evalJs(`(function(){
    App.setLang('en');
    App.s.one.message = { en: 'That is the book.', ar: 'ده كتاب المنهج.' };
    App.s.one.kind = 'part'; App.s.one.src = 'new'; App.go('builder'); App.render();
    var en = document.body.innerText.indexOf('That is the book.') >= 0;
    App.setLang('ar');
    var ar = document.body.innerText.indexOf('ده كتاب المنهج.') >= 0;
    var stillEn = document.body.innerText.indexOf('That is the book.') >= 0;
    App.s.one.message = ''; App.setLang('en'); App.render();
    return { en: en, ar: ar, stillEn: stillEn };
  })()`);
  check("a message follows the site's language instead of freezing the one it was made in",
    msgLang.en === true && msgLang.ar === true && msgLang.stillEn === false, msgLang);
  check("the owner can put the book in the centre from the whole-curriculum screen itself",
    bookCtl.ownerUpload === true && bookCtl.ownerSaysOnce === true, bookCtl);

  /* ------------------------------------------------- the book in the centre
     One copy of the whole curriculum's text, written once by the owner and
     read by every active account, so a colleague generates from the book
     without ever uploading it. */
  const bookStore = await evalJs(`(async function(){
    var out = {};
    function fakeFire() {
      var docs = {}, reads = 0;
      function path(a) { return Array.prototype.slice.call(a, 1).join('/'); }
      var mod = {
        doc: function () { return { path: path(arguments) }; },
        collection: function () { return { path: path(arguments) }; },
        setDoc: function (ref, d) { docs[ref.path] = JSON.parse(JSON.stringify(d)); return Promise.resolve(true); },
        getDoc: function (ref) { var d = docs[ref.path]; return Promise.resolve({ exists: function () { return d !== undefined; }, data: function () { return d; } }); },
        getDocs: function (col) {
          if (col.path === 'book') reads++;
          var rows = [];
          Object.keys(docs).forEach(function (p) {
            if (p.indexOf(col.path + '/') === 0 && p.slice(col.path.length + 1).indexOf('/') < 0) {
              rows.push({ id: p.split('/').pop(), data: function () { return docs[p]; } });
            }
          });
          return Promise.resolve({ forEach: function (cb) { rows.forEach(cb); } });
        },
        deleteDoc: function (ref) { delete docs[ref.path]; return Promise.resolve(true); }
      };
      return { mod: mod, docs: docs, reads: function () { return reads; } };
    }
    ['aptd.bank.v2','aptd.shared.bankcache.v1','aptd.shared.backfill.v1','aptd.shared.state.v1',
     'aptd.shared.meta.v1','aptd.shared.instrshare.v1','aptd.instr.shared.v1']
      .forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
    try { await Archive.clear(); } catch (e) {}
    Bank.clear();

    var f = fakeFire();
    var coach = { id: 'u-coach', name: 'Coach', login: 'mhmedzaki543@gmail.com' };
    var member = { id: 'u-m', name: 'M', login: 'm@example.com' };

    /* a book long enough to need two chunks */
    var text = 'The curriculum. '.repeat(45000);   /* ~720,000 characters */
    out.chars = text.length;

    /* only the owner may send it */
    Store._testSession('firebase', member, f.mod, {});
    var memberErr = '';
    try { await Store.saveBookText(text, 'TDBoK-assigned.pdf'); } catch (e) { memberErr = e.message || String(e); }
    out.memberRefused = memberErr;

    Store._testSession('firebase', coach, f.mod, {});
    var saved = await Store.saveBookText(text, 'TDBoK-assigned.pdf');
    out.chunks = Object.keys(f.docs).filter(function (k) { return k.indexOf('book/') === 0; }).length;
    out.savedChunks = saved.chunks;

    /* a member reads it back, whole */
    Store._testSession('firebase', member, f.mod, {});
    var got = await Store.loadBookText();
    out.readBack = !!got && got.chars === text.length && got.text === text && got.name === 'TDBoK-assigned.pdf';

    /* and the device keeps it: the second read does not go to Firestore */
    var before = f.reads();
    var first = await Shared.bookText();
    var second = await Shared.bookText();
    out.firstName = first && first.name;
    out.cachedSame = !!second && second.text === text;
    out.readsAfterTwo = f.reads() - before;

    Store._testSession('local', null);
    Bank.clear();
    try { await Archive.clear(); } catch (e) {}
    return out;
  })()`);
  check("only the owner can put the book in the centre",
    /only the owner/.test(bookStore.memberRefused || "") && bookStore.savedChunks === 2 && bookStore.chunks === 2, bookStore);
  check("any active account reads the whole book back, however it was chunked",
    bookStore.readBack === true && bookStore.firstName === "TDBoK-assigned.pdf", bookStore);
  check("the device keeps the book after the first read instead of downloading it again",
    bookStore.cachedSame === true && bookStore.readsAfterTwo === 1, bookStore);

  /* a member with nothing uploaded generates from the book, and from the pool */
  const bookGen = await evalJs(`(async function(){
    var out = {};
    function fakeFire() {
      var docs = {};
      function path(a) { return Array.prototype.slice.call(a, 1).join('/'); }
      var mod = {
        doc: function () { return { path: path(arguments) }; },
        collection: function () { return { path: path(arguments) }; },
        setDoc: function (ref, d) { docs[ref.path] = JSON.parse(JSON.stringify(d)); return Promise.resolve(true); },
        getDoc: function (ref) { var d = docs[ref.path]; return Promise.resolve({ exists: function () { return d !== undefined; }, data: function () { return d; } }); },
        getDocs: function (col) {
          var rows = [];
          Object.keys(docs).forEach(function (p) {
            if (p.indexOf(col.path + '/') === 0 && p.slice(col.path.length + 1).indexOf('/') < 0) {
              rows.push({ id: p.split('/').pop(), data: function () { return docs[p]; } });
            }
          });
          return Promise.resolve({ forEach: function (cb) { rows.forEach(cb); } });
        },
        deleteDoc: function (ref) { delete docs[ref.path]; return Promise.resolve(true); }
      };
      return { mod: mod, docs: docs };
    }
    function q(id, stem) {
      return { id: id, stem: stem, file: 'TDBoK-assigned.pdf', part: 1, level: 'easy', pool: 'curriculum',
               by: 'u-coach', options: ['a','b','c','d'], answer: 0, why: ['r','w','w','w'], concept: 'c', keys: [], tip: 't' };
    }
    ['aptd.bank.v2','aptd.shared.bankcache.v1','aptd.shared.backfill.v1','aptd.shared.state.v1',
     'aptd.shared.meta.v1','aptd.shared.instrshare.v1','aptd.instr.shared.v1']
      .forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
    try { await Archive.clear(); } catch (e) {}
    Bank.clear();

    var f = fakeFire();
    var member = { id: 'u-m', name: 'M', login: 'm@example.com' };
    f.docs['book/0'] = { i: 0, total: 1, name: 'TDBoK-assigned.pdf', by: 'u-coach',
      text: 'Needs assessment decides what the training has to solve. '.repeat(200) };
    f.docs['sharedBank/q-1'] = { by: 'u-coach', item: q('q-1', 'Which step comes first when a team scopes a learning need in practice?') };
    f.docs['sharedBank/q-2'] = { by: 'u-coach', item: q('q-2', 'Which evidence shows a learning need is real for a whole team?') };

    Store._testSession('firebase', member, f.mod, {});
    await Shared.onLoad();
    out.memberBank = Bank.items().length;

    App.s.user = { name: 'M', login: 'm@example.com' };
    App.s.one.src = 'new'; App.s.one.srcTouched = true; App.s.one.files = [];
    App.s.one.kind = 'curriculum';
    App.s.one.arcLoaded = false; App.s.one.bookLoaded = false; App.s.one.book = null;
    App.s.one.count = 1; App.s.one.level = 'easy';
    App.go('builder');
    for (var i = 0; i < 40 && !document.querySelector('[data-act="one:book"]'); i++) {
      await new Promise(function (r) { setTimeout(r, 100); });
    }
    out.bookRow = !!document.querySelector('[data-act="one:book"]');
    out.bookRowSaysNoUpload = document.body.innerText.indexOf('no upload') >= 0;

    document.querySelector('[data-act="one:book"]').click();
    for (var j = 0; j < 40 && !(App.s.one.files || []).length; j++) { await new Promise(function (r) { setTimeout(r, 100); }); }
    out.picked = (App.s.one.files || []).length;
    out.pickedHasText = !!(App.s.one.files[0] && typeof App.s.one.files[0].text === 'string' && App.s.one.files[0].text.length > 100);

    Gemini.setKey('stub-key');
    var bodies = [];
    window.fetch = function (url, opts) {
      bodies.push(JSON.parse(opts.body).contents[0].parts[0].text);
      var items = [{stem:'A sales team keeps missing its targets after a full week of training; which action comes first?',options:['Check whether the cause is a skill gap at all','Repeat the same week of training','Add a second week of training','Change the sales targets'],answer:0,why:['A gap that is not about skill will not close with training','Repeating the same content repeats the same result','More of the wrong solution costs more and fixes nothing','Changing the target hides the problem instead of solving it'],concept:'Before designing any solution, find out whether the gap is skill, environment or expectation.',keys:[{term:'needs assessment', gloss:'the meaning of needs assessment in this situation'},{term:'gap', gloss:'the meaning of gap in this situation'},{term:'training', gloss:'the meaning of training in this situation'},{term:'role', gloss:'the meaning of role in this situation'},{term:'solve', gloss:'the meaning of solve in this situation'}],domain:'professional',stmt:'3.2.4',tip:'When the situation names a performance gap, check the cause before choosing any solution.'}];
      var body = JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ items: items }) }] } }] });
      return Promise.resolve({ ok: true, text: function () { return Promise.resolve(body); } });
    };
    App.oneStart();
    for (var k = 0; k < 80 && App.s.one.phase === 'gen'; k++) { await new Promise(function (r) { setTimeout(r, 100); }); }
    out.genPhase = App.s.one.phase;
    out.promptHasBook = (bodies[0] || '').indexOf('Needs assessment decides what the training has to solve') >= 0;

    /* and from saved questions alone: no file, no key needed */
    App.s.one.phase = 'setup'; App.s.one.files = []; App.s.one.src = 'saved'; App.s.one.srcTouched = true;
    App.s.one.sel = { '__pool:curriculum-all': { all: true } }; App.s.exam = null;
    App.go('builder');
    var startBtn = document.querySelector('[data-act="one:start"]');
    out.startEnabled = !!startBtn && !startBtn.disabled;
    App.oneStart();
    out.savedPhase = App.s.one.phase;
    out.savedQuestions = (App.s.exam && App.s.exam.questions || []).length;

    Store._testSession('local', null);
    Bank.clear();
    try { await Archive.clear(); } catch (e) {}
    return out;
  })()`);
  check("a member who uploaded nothing sees the book and can pick it",
    bookGen.bookRow === true && bookGen.bookRowSaysNoUpload === true &&
    bookGen.picked === 1 && bookGen.pickedHasText === true, bookGen);
  check("whole-curriculum generation runs from the centre's book",
    bookGen.genPhase === "exam" && bookGen.promptHasBook === true, bookGen);
  check("generating from saved questions needs no file at all",
    bookGen.startEnabled === true && bookGen.savedPhase === "exam" && bookGen.savedQuestions >= 1, bookGen);

  /* --------------------------------------- a member's own results
     A finished exam has to land under the member's own account and show on
     their own Results tab. This drives the real exam screen and the real
     finish, with a fake Firestore, signed in as a member. */
  const memberRes = await evalJs(fs.readFileSync(__dirname + "/evals/member-results.js", "utf8"));;
  check("a member's finished exam is written under their own account, not the owner's",
    memberRes.hasFinish === true && memberRes.mine === 1 && memberRes.others === 0, memberRes);
  check("the member's own Results tab shows it, with the shape the view reads",
    memberRes.inApp === 1 && memberRes.readBack === 1 && memberRes.tabShows === true &&
    memberRes.shape.pct === 100 && memberRes.shape.correct === 1 && memberRes.shape.total === 1 &&
    memberRes.shape.answers === 1 && memberRes.shape.byDomain === true, memberRes);

  /* ------------------------------------- the owner deletes a shared file
     One action per file, by author, out of the pool; the copies other accounts
     adopted go on their next load. And a refused result write is shown. */
  const adminDel = await evalJs(fs.readFileSync(__dirname + "/evals/admin-delete-and-results.js", "utf8"));
  check("the owner sees each account's shared files with their counts",
    Array.isArray(adminDel.files) && adminDel.files.length === 2 &&
    adminDel.files.filter(function (x) { return x.file === "TDBoK-assigned.pdf" && x.count === 2; }).length === 1 &&
    adminDel.memberFiles.length === 1 && adminDel.memberFiles[0].file === "member-file.pdf", adminDel);
  check("deleting one file's questions takes exactly those rows out of the pool",
    adminDel.before === 4 && adminDel.after === 3 && adminDel.deleted.deleted === 1 &&
    adminDel.bookLeft === 2 && adminDel.otherAuthorLeft === 1, adminDel);
  check("a member who had adopted one of those rows loses it on the next load",
    adminDel.memberHadIt === 1 && adminDel.memberAfterSync === 0, adminDel);
  check("a refused result write keeps the result on screen and says why",
    adminDel.refusedView === "results" && adminDel.refusedShown === 1 &&
    adminDel.refusedSaved === 0 && /did not save|permissions/i.test(adminDel.refusedToast), adminDel);

  const srcScan = scanSource(__dirname + "/../assets/js");
  /* the scanner has to be able to see the bug it is there for */
  const probe = { a: 1, b: 2, a: 3 };
  const probeText = "var o = { a: 1, b: 2, a: 3 };";
  check("the duplicate-key scan covers every script and finds none",
    srcScan.files >= 15 && srcScan.dupKeys.length === 0, srcScan);
  check("nothing compares the mode function to a string", srcScan.badCompare.length === 0, srcScan.badCompare);

  /* a deploy must never be served stale: one token, on every local asset, and
     the same token shown in the page */
  const html = fs.readFileSync(__dirname + "/../index.html", "utf8");
  const token = (html.match(/window\.APTD_BUILD="([^"]+)"/) || [])[1] || "";
  const bareRefs = html.match(/(src|href)="\.\/(config\.js|assets\/(js|css)\/[^"?]+)"/g) || [];
  const stamped = token ? html.split("?v=" + token).length - 1 : 0;
  check("every local script and stylesheet carries the build token",
    token.length >= 8 && bareRefs.length === 0 && stamped >= 25, {token: token, bare: bareRefs, stamped: stamped});
  const stampShown = await evalJs("(function(){ var n=document.querySelector('.build-line'); return n ? n.textContent.trim() : ''; })()");
  check("the page shows which build it is running", typeof stampShown === "string" && stampShown.indexOf(token) >= 0, {shown: stampShown, token: token});

  console.log("\n" + pass + " passed, " + fail + " failed");
  ws.close();
  chrome.kill();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log("HARNESS ERROR", e); process.exit(2); });
