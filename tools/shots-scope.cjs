/* Screenshots of the scope guard: the Settings card and the refusal on the card. */
const http = require("http");
const { spawn } = require("child_process");
const fs = require("fs");

const PORT = 9444;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const getJson = (path) => new Promise((res, rej) => {
  http.get({ host: "127.0.0.1", port: PORT, path }, (r) => {
    let d = ""; r.on("data", (c) => (d += c)); r.on("end", () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } });
  }).on("error", rej);
});

(async () => {
  fs.rmSync("/tmp/sprof", { recursive: true, force: true });
  spawn("google-chrome", ["--headless=new", "--disable-gpu", "--no-sandbox", "--hide-scrollbars",
    "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/sprof", "--window-size=1280,1000", "about:blank"], { stdio: "ignore" });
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

  // Settings: a scope with one closed part and one open part
  await evalJs("localStorage.removeItem('aptd.scope.v1'); App.go('settings')");
  await sleep(500);
  await shot("scope-settings-optional-1280-en.png");
  await evalJs("localStorage.setItem('aptd.scope.v1','PART ONE => PART TWO\\nPART THREE'); App.go('settings')");
  await sleep(400);
  await shot("scope-settings-warn-1280-en.png");

  // the whole-curriculum mode with no scope: Start disabled, plain message
  await evalJs("localStorage.removeItem('aptd.scope.v1'); App.s.one.scope='curriculum'; App.s.one.phase='setup'; App.s.one.message=''; App.s.one.files=[new File(['1.1.1 Needs analysis.\\n2.1.1 Closing the gap.\\n3.1.1 Strategy.'],'assigned.pdf',{type:'text/plain'})]; Gemini.setKey('k'); App.go('builder')");
  await sleep(500);
  await shot("scope-wholefile-1280-en.png");

  await evalJs("App.setLang('ar'); App.go('builder')");
  await sleep(600);
  await shot("scope-wholefile-1280-ar.png");
  await evalJs("App.go('settings')");
  await sleep(500);
  await shot("scope-settings-warn-1280-ar.png");
  ws.close();
  process.exit(0);
})();
