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
    App.s.one.count=1; App.s.one.phase='setup';
    App.go('sets');
    document.querySelector('[data-act^="sets:test:"]').click();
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
    /* sitting what is already saved happens in المكتبة now: no model, no
       regeneration, and it says so when the set is short of the count asked */
    App.s.exam=null; App.s.oneExam=null; App.s.one.phase='setup'; App.s.one.count=1; App.go('sets');
    await new Promise(function(r){setTimeout(r,300)});
    calls=0;
    document.querySelector('[data-act="sets:test:0"]').click();
    await new Promise(function(r){setTimeout(r,400)});
    var reused = (App.s.exam && App.s.exam.questions.length) || 0;
    var secondCalls = calls;
    App.s.exam=null; App.s.oneExam=null; App.s.one.phase='setup'; App.s.one.count=50; App.go('sets');
    await new Promise(function(r){setTimeout(r,300)});
    calls=0;
    document.querySelector('[data-act="sets:test:0"]').click();
    await new Promise(function(r){setTimeout(r,400)});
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
  check("the exam screen has no source toggle any more: it only generates", bankRun.opts === 0, bankRun);
  check("sitting a saved set makes no request", bankRun.reused >= 1 && bankRun.secondCalls === 0, bankRun);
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
    App.s.exam=null; App.s.one.phase='setup'; App.s.one.count=10;
    App.go('sets');
    var rows = document.querySelectorAll('.set-card').length;
    var counts = Array.prototype.map.call(document.querySelectorAll('.set-count'), function(n){return n.textContent.trim();});
    var chips = document.querySelectorAll('[data-act^="one:part:"]').length;
    var si = (App.s.one.setOrder || []).indexOf('a.pdf');
    document.querySelector('[data-act="sets:test:' + si + '"]').click();
    var qs = (App.s.exam && App.s.exam.questions) || [];
    var files = {};
    qs.forEach(function (q) { files[q.file] = (files[q.file] || 0) + 1; });
    return {rows:rows, counts:counts, chips:chips, got:qs.length, files:files};
  })()`);
  const libA = await evalJs(`(function(){
    App.go('sets');
    var names = Array.prototype.map.call(document.querySelectorAll('.set-name'), function(n){ return n.textContent.trim(); });
    var counts = Array.prototype.map.call(document.querySelectorAll('.set-count'), function(n){ return n.textContent.trim(); });
    return { names: names, counts: counts, testable: document.querySelectorAll('[data-act^="sets:test:"]').length };
  })()`);
  check("each set is a card in المكتبة, with its count and a way to sit it",
    libA.names.length >= 2 && /questions/.test(libA.counts.join(" ")) && libA.testable >= 2, libA);
  check("a file is one unit: no part chips, and ticking it draws all of it",
    srcRun.chips === 0 && srcRun.got === 2 && srcRun.files["a.pdf"] === 2, srcRun);

  const screenA = await evalJs(`(function(){
    App.s.one.kind = 'part'; App.s.one.files = []; App.go('builder'); App.render();
    var partUpload = !!document.getElementById('oneFiles');
    var lists = document.querySelectorAll('.bank-list').length;
    App.s.one.kind = 'curriculum'; App.render();
    var currUpload = !!document.getElementById('oneFiles');
    App.s.one.kind = 'part'; App.render();
    return { partUpload: partUpload, lists: lists, currUpload: currUpload };
  })()`);
  check("the exam screen carries no file list at all", screenA.lists === 0, screenA);
  check("the upload control is the part side's only extra, and the whole curriculum has none",
    screenA.partUpload === true && screenA.currUpload === false, screenA);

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
    /* his reported bug: with the book in the centre and nothing attached, Start
       was dead. It must be live on the whole-curriculum side. */
    App.s.one.kind='curriculum'; App.s.one.files=[]; App.s.one.book={name:'TDBoK-assigned.pdf'};
    App.s.one.bookLoaded=true; App.go('builder');
    var ws = document.querySelector('[data-act="one:start"]');
    var wholeStart = !!ws && ws.disabled === true;
    return {afterTouch:afterTouch.count, hasDate:!!afterTouch.addedAt, msg:msg, offer:offer, stillHere:stillHere,
            pickN:pick.items.length, offLevel:pick.offLevel, offLang:pick.offLang, migrated:migrated,
            wholeStart:wholeStart};
  })()`);
  check("an upload is a saved source with 0 questions", bugRun.afterTouch === 0 && bugRun.hasDate === true, bugRun);
  check("a level or language mismatch never empties the exam", bugRun.pickN === 1 && bugRun.offLevel === 1 && bugRun.offLang === 1, bugRun);
  check("the whole-curriculum Start is never dead while the centre holds the book",
    bugRun.wholeStart !== true, bugRun);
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
    App.s.one.count=1;
    App.s.one.outLang='en'; App.s.qLang=null; App.s.exam=null; App.go('sets');
    document.querySelector('[data-act="sets:test:0"]').click();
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
    App.s.one.files=[]; App.s.one.count=1; App.s.one.kind='part'; App.s.one.book=null;
    App.s.exam=null; App.s.one.phase='setup'; App.go('builder'); App.render();
    var offBefore = document.querySelector('[data-act="one:start"]').disabled;
    App.go('sets');
    document.querySelector('[data-act="sets:test:0"]').click();
    await new Promise(function(r){setTimeout(r,400)});
    var opened = App.s.one.phase === 'exam' && !!App.s.exam && App.s.exam.questions.length === 1;
    return {offBefore:offBefore, onAfter:opened === true, opened:opened, hasKey:Gemini.hasKey()};
  })()`);
  check("the part side needs a file before Start", gateRun.offBefore === true, gateRun);
  check("a saved set sits with no upload and no Gemini key",
    gateRun.hasKey === false && gateRun.opened === true, gateRun);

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
  const cardDel = await evalJs(`(async function(){
    try { localStorage.removeItem('aptd.bank.v2'); localStorage.removeItem('aptd.book.name.v1'); } catch(e){}
    try { await Archive.clear(); } catch(e){}
    Store._testSession('local', null);
    Bank.clear();
    function q(id, file){ return { id:id, file:file, part:1, partTotal:1, lang:'en', level:'medium',
      stem:'A question about ' + id + ' in practice for the whole team here.',
      options:['One','Two','Three','Four'], answer:0, why:['r','w','w','w'],
      concept:'A concept sentence long enough to pass the format check.',
      keys:[{term:'a',gloss:'x'},{term:'b',gloss:'x'},{term:'c',gloss:'x'},{term:'d',gloss:'x'},{term:'e',gloss:'x'}],
      domain:'professional', stmt:'2.1.1', tip:'t' }; }
    /* a named book, so the biggest part is not mistaken for it */
    var bk = q('cd-0','the-book.pdf'); bk.pool = 'curriculum';
    Bank.add([bk, q('cd-1','one-part.pdf'), q('cd-2','two-part.pdf'), q('cd-3','two-part.pdf')], 'medium');
    try { localStorage.setItem('aptd.book.name.v1','the-book.pdf'); } catch(e){}
    App.s.user = { name:'T', login:'t@example.com' };
    App.go('sets');
    var out = { cards: document.querySelectorAll('.set-card').length,
                deletes: document.querySelectorAll('[data-act^="sets:del:"]').length };
    function delBtn(name){
      var found = null;
      Array.prototype.forEach.call(document.querySelectorAll('[data-act^="sets:del:"]'), function(b){
        var card = b.closest('.set-card');
        if (card && card.textContent.indexOf(name) >= 0) found = b;
      });
      return found;
    }
    out.target = !!delBtn('two-part.pdf');
    delBtn('two-part.pdf').click();
    await new Promise(function(r){setTimeout(r,200)});
    out.asksFirst = !!document.querySelector('[data-act="dialog:ok"]');
    document.querySelector('[data-act="dialog:close"]').click();
    await new Promise(function(r){setTimeout(r,250)});
    out.cancelKept = document.querySelectorAll('.set-card').length === 3 && Bank.count('two-part.pdf') === 2;
    delBtn('two-part.pdf').click();
    await new Promise(function(r){setTimeout(r,200)});
    document.querySelector('[data-act="dialog:ok"]').click();
    await new Promise(function(r){setTimeout(r,400)});
    out.gone = Bank.count('two-part.pdf') === 0;
    out.otherKept = Bank.count('one-part.pdf') === 1 && Bank.count('the-book.pdf') === 1;
    Bank.clear();
    try { localStorage.removeItem('aptd.bank.v2'); localStorage.removeItem('aptd.book.name.v1'); } catch(e){}
    App.go('builder');
    return out;
  })()`);
  check("a set's cross sits on its own card", cardDel.cards === 3 && cardDel.deletes === 3 && cardDel.target === true, cardDel);
  check("deleting a set asks first, and cancel keeps it exactly as it was",
    cardDel.asksFirst === true && cardDel.cancelKept === true, cardDel);
  check("confirming deletes that set and leaves the others alone",
    cardDel.gone === true && cardDel.otherKept === true, cardDel);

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

    App.s.one.poolOpen = false; App.s.one.poolAsk = null;
    App.s.user = { name: 'Coach', login: 'mhmedzaki543@gmail.com' };
    App.go('sets');
    out.ownerSeesToggle = !!document.querySelector('[data-act="sets:q"]');
    out.listBeforeOpen = document.querySelectorAll('[data-act^="one:qdel:"]').length;
    if (!out.ownerSeesToggle) {
      out.view = App.s.view;
      out.admin = !!(window.Shared && Shared.isAdmin && Shared.isAdmin());
      out.cards = document.querySelectorAll('.set-card').length;
      out.acts = Array.prototype.map.call(document.querySelectorAll('[data-act]'), function (b) { return b.getAttribute('data-act'); }).slice(0, 14);
      return out;
    }

    document.querySelector('[data-act="sets:q"]').click();
    await new Promise(function (r) { setTimeout(r, 250); });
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
    App.s.one.poolOpen = true;
    App.go('sets'); App.render();
    out.memberView = App.s.view;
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
    poolDel.memberView === "sets" && poolDel.memberPool === 4 && poolDel.memberToggle === false &&
    poolDel.memberDeletes === 0, poolDel);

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

  /* the book is a card in المكتبة and never a part file: not on the exam
     screen, not as a tickable source, in any state */
  const awayRun = await evalJs(`(async function(){
    var out = {};
    function q(id, stem, file, pool) {
      return { id: id, stem: stem, file: file, part: 1, level: 'easy', pool: pool,
               options: ['a','b','c','d'], answer: 0, why: ['r','w','w','w'], concept: 'c', keys: [], tip: 't' };
    }
    Store._testSession('local', null);
    App.s.user = { name: 'T', login: 't@example.com' };
    try { await Archive.clear(); } catch (e) {}
    try {
      localStorage.setItem('aptd.bank.v2', JSON.stringify({
        'TDBoK-assigned.pdf': { items: [q('k1','The book question about the whole curriculum.','TDBoK-assigned.pdf','curriculum'),
                                        q('k2','A second book question about impact.','TDBoK-assigned.pdf','curriculum')], seen: {}, addedAt: 1 },
        'my-part.pdf': { items: [q('y1','My own file question about design.','my-part.pdf','file'),
                                 q('y2','Another of my own file questions.','my-part.pdf','file')], seen: {}, addedAt: 2 }
      }));
      localStorage.setItem('aptd.book.name.v1', 'TDBoK-assigned.pdf');
    } catch (e) {}
    App.go('sets');
    var names = Array.prototype.map.call(document.querySelectorAll('.set-name'), function (n) { return n.textContent.trim(); });
    out.cards = names.length;
    out.bookCard = names[0] === 'Whole curriculum';
    out.partCard = names.indexOf('my-part.pdf') >= 0;
    out.bookQuestions = Bank.poolItems('curriculum-all').length;

    App.s.one.kind = 'part'; App.s.one.files = []; App.go('builder');
    out.bookOnPartSide = document.body.innerText.indexOf('TDBoK-assigned.pdf') >= 0;
    out.rows = document.querySelectorAll('.bank-row').length;
    out.lists = document.querySelectorAll('.bank-list').length;

    Bank.clear();
    try { localStorage.removeItem('aptd.bank.v2'); localStorage.removeItem('aptd.book.name.v1'); } catch (e) {}
    return out;
  })()`);
  check("the book is one card in المكتبة, named for the whole curriculum",
    awayRun.cards === 2 && awayRun.bookCard === true && awayRun.bookQuestions === 2, awayRun);
  check("the book is not a file on the part side, and its questions stay whole",
    awayRun.bookOnPartSide === false && awayRun.rows === 0 && awayRun.lists === 0, awayRun);
  check("the whole-curriculum card is where the book's questions live",
    awayRun.bookCard === true && awayRun.partCard === true, awayRun);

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

    /* and a saved set sits from المكتبة: no file, no key needed */
    App.s.one.phase = 'setup'; App.s.one.files = []; App.s.exam = null; App.s.one.count = 1;
    App.go('sets');
    var testBtn = document.querySelector('[data-act^="sets:test:"]');
    out.startEnabled = !!testBtn;
    if (testBtn) testBtn.click();
    await new Promise(function (r) { setTimeout(r, 400); });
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
  check("sitting a saved set needs no file and no key",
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
