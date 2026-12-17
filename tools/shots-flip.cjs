/* Screenshots: the instructions card, the one-off note field, and the one-click AR flip. */
const http = require("http");
const { spawn } = require("child_process");
const fs = require("fs");

const PORT = 9445;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const getJson = (path) => new Promise((res, rej) => {
  http.get({ host: "127.0.0.1", port: PORT, path }, (r) => {
    let d = ""; r.on("data", (c) => (d += c)); r.on("end", () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } });
  }).on("error", rej);
});

(async () => {
  fs.rmSync("/tmp/fprof", { recursive: true, force: true });
  spawn("google-chrome", ["--headless=new", "--disable-gpu", "--no-sandbox", "--hide-scrollbars",
    "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/fprof", "--window-size=1280,1000", "about:blank"], { stdio: "ignore" });
  let tabs = null;
  for (let i = 0; i < 40; i++) { try { tabs = await getJson("/json/list"); if (tabs && tabs.length) break; } catch (e) {} await sleep(250); }
  const t = tabs.find((x) => x.type === "page");
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0; const pending = new Map();
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const send = (method, params) => { const mid = ++id; return new Promise((r) => { pending.set(mid, r); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); }); };
  const evalJs = async (e) => { const r = await send("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
  const shot = async (name) => {
    const r = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
    fs.writeFileSync("/downloads/shots/desk/" + name, Buffer.from(r.result.data, "base64"));
    console.log("shot " + name);
  };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Page.navigate", { url: "http://127.0.0.1:8765/index.html?lang=en" }); await sleep(1600);

  // the instructions card in Settings
  await evalJs("localStorage.setItem('aptd.instr.v1','Keep every stem about a real workplace scene.\\nName the statement code in the tip.'); App.go('settings')");
  await sleep(500);
  await shot("instr-settings-1280-en.png");
  await evalJs("App.setLang('ar')");
  await sleep(700);
  await shot("instr-settings-1280-ar.png");
  await evalJs("App.setLang('en')");
  await sleep(500);

  // the entry card with the one-off note field
  await evalJs(`(function(){
    Gemini.setKey('k');
    var f = new File([new Array(8000).join('q')], 'book.txt', {type:'text/plain'});
    App.s.one.files=[f]; App.s.one.count=10; App.s.one.level='medium'; App.s.one.src='new'; App.s.one.scope='part';
    App.s.one.note = 'Focus this exam on needs assessment.';
    App.go('builder');
    return true;
  })()`);
  await sleep(600);
  await shot("oneoff-note-1280-en.png");

  // build an exam with a stub, answer it, then flip the whole site to Arabic
  await evalJs(`(function(){
    window.fetch = function(url, opts){
      var body = JSON.parse(opts.body).contents[0].parts[0].text;
      var isTranslate = body.indexOf('Translate this multiple-choice item') >= 0;
      var out = isTranslate
        ? {stem:'مدير لاحظ إن أهداف الخدمة بتتأخر بعد تغيير في النظام، وعايز يعرف يبدأ بإيه؟',
           options:['يتأكد من فجوة الأداء الأول','يشتري منصة جديدة','يعمل استبيان','يحجز قاعة'],
           why:['ده اللي يوضح السبب الأول','المنصة مش تشخيص','الاستبيان بيقيس الرأي','القاعة مش بتغيّر حاجة'],
           concept:'اتأكد من الفجوة قبل ما تختار أي حل.', keys:[{term:'فجوة',gloss:'اللي ناقص دلوقتي'},{term:'سبب',gloss:'ليه الفجوة موجودة'},{term:'احتياج',gloss:'اللي الشغل بيطلبه'},{term:'قياس',gloss:'إزاي تعرفه'},{term:'تدخل',gloss:'اللي بتعمله'}],
           tip:'لما الموقف يذكر فجوة، شوف السبب قبل ما تتحرك.'}
        : {items:[{stem:'A manager sees service targets missed after a system change and asks what to check first?',
           options:['Confirm the performance gap','Buy a platform','Run a survey','Book a room'],answer:0,
           why:['It finds the cause first','A platform is not a diagnosis','A survey measures opinion','A room changes nothing'],
           concept:'Confirm the gap before choosing an intervention.',
           keys:[{term:'gap',gloss:'what is missing now'},{term:'cause',gloss:'why the gap exists'},{term:'need',gloss:'what the work requires'},{term:'measure',gloss:'how you know it'},{term:'intervention',gloss:'what you do about it'}],
           tip:'When the situation names a gap, check the cause before acting.', domain:'professional', stmt:'2.1.1'}]};
      var text = JSON.stringify({candidates:[{content:{parts:[{text: JSON.stringify(out)}]}}]});
      return Promise.resolve({ok:true,text:function(){return Promise.resolve(text)}});
    };
    App.s.one.mode='immediate';
    App.oneStart();
    return true;
  })()`);
  await sleep(3500);
  await evalJs("App.s.exam && App.s.exam.questions && App.s.exam.questions.length ? (App.s.exam.answers[0]=0, App.s.exam.checked[0]=true, App.render(), true) : false");
  await sleep(500);
  await shot("flip-exam-1280-en.png");
  await evalJs("App.setLang('ar')");
  await sleep(2500);
  await shot("flip-exam-1280-ar.png");
  ws.close();
  process.exit(0);
})();
