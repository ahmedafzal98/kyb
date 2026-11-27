// Full-page screenshots of the website via the Chrome DevTools protocol (Node 22+, no deps).
// Start Chrome with --remote-debugging-port=9222 and the site running, then:
// node scripts/screenshots.mjs 9222 <outdir> "<name>|<url>|<width>x<height>|<mobile 0/1>[|<text to type in the search box>]" ...
import { writeFileSync } from "node:fs";

const [port, outdir, ...jobs] = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function newTab() {
  const res = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" });
  return res.json();
}

function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let id = 0;
  const pending = new Map();
  const listeners = [];
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
    } else listeners.forEach((l) => l(msg));
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const n = ++id;
    pending.set(n, { resolve, reject });
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  const once = (method) => new Promise((resolve) => listeners.push((m) => m.method === method && resolve(m.params)));
  return new Promise((resolve) => { ws.onopen = () => resolve({ send, once, close: () => ws.close() }); });
}

for (const job of jobs) {
  const [name, url, size, mobile, typed] = job.split("|");
  const [width, height] = size.split("x").map(Number);
  const tab = await newTab();
  const cdp = await connect(tab.webSocketDebuggerUrl);
  await cdp.send("Page.enable");
  await cdp.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: mobile === "1" ? 2 : 1, mobile: mobile === "1" });
  if (mobile === "1") await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  const loaded = cdp.once("Page.loadEventFired");
  await cdp.send("Page.navigate", { url });
  await loaded;
  // Wait for the streamed report (report pages only), then for animations to finish
  for (let i = 0; url.includes("/company/") && i < 60; i++) {
    const { result } = await cdp.send("Runtime.evaluate", { expression: "!!document.getElementById('verdict') || !!document.querySelector('[role=alert]')", returnByValue: true });
    if (result.value) break;
    await sleep(1000);
  }
  await sleep(1500);
  if (typed) {
    // Type into the first search box and wait for the suggestions list
    await cdp.send("Runtime.evaluate", { expression: "document.querySelector('[role=combobox]').focus()" });
    await cdp.send("Input.insertText", { text: typed });
    for (let i = 0; i < 20; i++) {
      const { result: open } = await cdp.send("Runtime.evaluate", { expression: "!!document.querySelector('[role=listbox]')", returnByValue: true });
      if (open.value) break;
      await sleep(500);
    }
    await sleep(500);
  }
  // With typed text, capture the window as it is: growing it to the full page restarts the
  // animations and can draw an open list wrongly
  let shotHeight = height;
  if (!typed) {
    const { result } = await cdp.send("Runtime.evaluate", { expression: "document.documentElement.scrollHeight", returnByValue: true });
    shotHeight = Math.min(result.value, 16000);
    await cdp.send("Emulation.setDeviceMetricsOverride", { width, height: shotHeight, deviceScaleFactor: mobile === "1" ? 2 : 1, mobile: mobile === "1" });
    await sleep(800);
  }
  const shot = await cdp.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: !typed });
  writeFileSync(`${outdir}/${name}.png`, Buffer.from(shot.data, "base64"));
  console.log(`saved ${name}.png (${width}x${shotHeight})`);
  cdp.close();
  await fetch(`http://127.0.0.1:${port}/json/close/${tab.id}`);
}
