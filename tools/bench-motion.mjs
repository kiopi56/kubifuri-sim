// 動きの滑らかさ計測（Issue #7）。依存なし：Node 22+ の WebSocket と、ローカルの Google Chrome を CDP で直接操作する。
// 使い方: node tools/bench-motion.mjs [label] [runs] [--uncapped] [--mobile] [--idle]
//   既定: 1280x800 / 60Hz 上限あり / 首振り操作あり（左右キーを交互に押し続ける）/ 「この枠で」開始から 10 秒計測 × runs 回
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const args = process.argv.slice(2);
const flag = f => args.includes(f);
const pos = args.filter(a => !a.startsWith('--'));
const LABEL = pos[0] || 'run', RUNS = +(pos[1] || 3);
const UNCAPPED = flag('--uncapped'), MOBILE = flag('--mobile'), IDLE = flag('--idle');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const SECONDS = 10;

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png', '.woff2': 'font/woff2', '.css': 'text/css' };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) {
    const idx = path.join(p, 'index.html');
    if (p.startsWith(ROOT) && fs.existsSync(idx)) { res.writeHead(200, { 'content-type': MIME['.html'] }); return fs.createReadStream(idx).pipe(res); }
    res.writeHead(404); return res.end();
  }
  res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const PORT = server.address().port;

// 計測フック：乱数固定・rAF コールバックの JS 時間とフレーム間隔を記録・長いタスクを記録
const HOOK = `(()=>{let s=12345;Math.random=()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296};
const P=window.__perf={iv:[],js:[],ph:[],lt:[],rec:false,last:0};
const raf=window.requestAnimationFrame.bind(window);
window.requestAnimationFrame=cb=>raf(t=>{const a=performance.now();if(P.rec){if(P.last)P.iv.push(a-P.last);P.last=a}cb(t);if(P.rec){P.js.push(performance.now()-a);const d=window.__dbg&&window.__dbg();P.ph.push(d?d.phase:'-')}});
try{new PerformanceObserver(l=>{for(const e of l.getEntries())if(P.rec)P.lt.push(Math.round(e.duration))}).observe({type:'longtask',buffered:false})}catch(e){}
})();`;

// Chrome のプロファイルは作業フォルダ内（logs/ は .gitignore 済み）に作り、終了時に消す
fs.mkdirSync(path.join(ROOT, 'logs', 'bench-profile'), { recursive: true });
const profile = fs.mkdtempSync(path.join(ROOT, 'logs', 'bench-profile', 'p-'));
const chromeArgs = ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
  '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist', 'about:blank'];
if (UNCAPPED) chromeArgs.unshift('--disable-gpu-vsync', '--disable-frame-rate-limit');
const chrome = spawn(CHROME, chromeArgs, { stdio: 'ignore' });
const portFile = path.join(profile, 'DevToolsActivePort');
for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) await sleep(100);
const [dport] = fs.readFileSync(portFile, 'utf8').split('\n');
const targets = await (await fetch(`http://127.0.0.1:${dport}/json/list`)).json();
const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const consoleErr = [];
ws.addEventListener('message', ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') consoleErr.push('exception: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') consoleErr.push('console.error: ' + m.params.args.map(a => a.value ?? a.description).join(' '));
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') consoleErr.push('log: ' + m.params.entry.text + ' ' + (m.params.entry.url || ''));
});
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); return r.result?.result?.value; };
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
const key = (type, k) => send('Input.dispatchKeyEvent', { type, key: k, code: k, windowsVirtualKeyCode: k === 'ArrowLeft' ? 37 : 39 });

await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: HOOK });
if (MOBILE) await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true });
else await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 2, mobile: false });

const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : 0; };
const r2 = x => Math.round(x * 100) / 100;
const results = [];
for (let run = 0; run < RUNS; run++) {
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/index.html` });
  await sleep(2500);
  const gpu = await ev(`(()=>{const g=document.createElement('canvas').getContext('webgl');const d=g&&g.getExtension('WEBGL_debug_renderer_info');return d?g.getParameter(d.UNMASKED_RENDERER_WEBGL):'?'})()`);
  await ev(`window.__perf.rec=true;window.__perf.last=0;document.getElementById('start').click();true`);
  const t0 = Date.now(); let side = 'ArrowLeft';
  while (Date.now() - t0 < SECONDS * 1000) {
    if (!IDLE) { await key('keyDown', side); await sleep(450); await key('keyUp', side); side = side === 'ArrowLeft' ? 'ArrowRight' : 'ArrowLeft'; await sleep(150); }
    else await sleep(500);
  }
  const P = await ev(`(()=>{const P=window.__perf;P.rec=false;return {iv:P.iv,js:P.js,ph:P.ph,lt:P.lt}})()`);
  // 3D 画面（play/pass/move）のフレームだけを集計する
  const iv3 = P.iv.filter((_, i) => ['play', 'pass', 'move'].includes(P.ph[i + 1]));
  const js3 = P.js.filter((_, i) => ['play', 'pass', 'move'].includes(P.ph[i]));
  const mean = iv3.reduce((a, b) => a + b, 0) / (iv3.length || 1);
  const sd = Math.sqrt(iv3.reduce((a, b) => a + (b - mean) ** 2, 0) / (iv3.length || 1));
  const first = P.iv.slice(0, 30);
  results.push({
    gpu, frames3D: iv3.length, fps: r2(1000 / mean), meanMs: r2(mean), sdMs: r2(sd), p50: r2(pct(iv3, .5)), p95: r2(pct(iv3, .95)), p99: r2(pct(iv3, .99)), maxMs: r2(Math.max(0, ...iv3)),
    over25ms: iv3.filter(x => x > 25).length, over50ms: iv3.filter(x => x > 50).length,
    jsMean: r2(js3.reduce((a, b) => a + b, 0) / (js3.length || 1)), jsP95: r2(pct(js3, .95)), jsMax: r2(Math.max(0, ...js3)),
    startMax: r2(Math.max(0, ...first)), longTasks: P.lt, phases: [...new Set(P.ph)],
    worst: P.iv.map((v, i) => [r2(v), i, P.ph[i + 1]]).sort((a, b) => b[0] - a[0]).slice(0, 5)
  });
}
const keys = ['fps', 'meanMs', 'sdMs', 'p50', 'p95', 'p99', 'maxMs', 'over25ms', 'over50ms', 'jsMean', 'jsP95', 'jsMax', 'startMax'];
const summary = Object.fromEntries(keys.map(k => [k, r2(results.reduce((a, r) => a + r[k], 0) / results.length)]));
console.log(JSON.stringify({ label: LABEL, mode: { uncapped: UNCAPPED, mobile: MOBILE, idle: IDLE, seconds: SECONDS, runs: RUNS }, summary, consoleErrors: [...new Set(consoleErr)], runs: results }, null, 1));
ws.close(); chrome.kill(); server.close();
setTimeout(() => { try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {} process.exit(0); }, 500);
