// Временный скрипт воспроизведения бага (будет удалён).
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const PORT = 3210;
const CDP_PORT = 9333;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const server = spawn(process.execPath, ['server.js'], {
  cwd: process.cwd(),
  env: { ...process.env, PORT: String(PORT) },
  stdio: ['ignore', 'pipe', 'pipe']
});
server.stdout.on('data', (d) => process.stdout.write('[server] ' + d));

const userDir = mkdtempSync(path.join(tmpdir(), 'edge-cdp-'));
const edge = spawn(
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  [
    `--remote-debugging-port=${CDP_PORT}`,
    `--user-data-dir=${userDir}`,
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    'about:blank'
  ],
  { stdio: 'ignore' }
);

let exitCode = 0;
try {
  await sleep(1500);

  let targets = null;
  for (let i = 0; i < 20; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`);
      targets = await res.json();
      if (targets.some((t) => t.type === 'page')) break;
    } catch (_) {}
    await sleep(500);
  }
  const page = targets.find((t) => t.type === 'page');
  if (!page) throw new Error('CDP page target not found: ' + JSON.stringify(targets));

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve);
    ws.addEventListener('error', reject);
  });

  let nextId = 1;
  const pending = new Map();
  const sentFrames = [];
  const consoleMsgs = [];

  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(JSON.stringify(msg.error)));
      else resolve(msg.result);
      return;
    }
    if (msg.method === 'Network.webSocketFrameSent') {
      sentFrames.push(msg.params.response.payloadData);
    }
    if (msg.method === 'Runtime.consoleAPICalled') {
      consoleMsgs.push(msg.params.args.map((a) => a.value ?? a.description).join(' '));
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      consoleMsgs.push('EXCEPTION: ' + JSON.stringify(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text));
    }
  });

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });

  const evaluate = async (expression) => {
    const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (res.exceptionDetails) throw new Error('eval failed: ' + JSON.stringify(res.exceptionDetails));
    return res.result.value;
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');

  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` });
  await sleep(1500);

  console.log('initial modeSelect value:', await evaluate("document.getElementById('modeSelect')?.value"));

  // Имитируем выбор режима Chess Royale пользователем
  await evaluate(`(() => {
    const sel = document.getElementById('modeSelect');
    sel.value = 'chessroyale';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    return sel.value;
  })()`);

  console.log('after change:', await evaluate("document.getElementById('modeSelect').value"));

  await evaluate("document.getElementById('createRoomBtn').click()");
  await sleep(2000);

  console.log('onlineStatus:', await evaluate("document.getElementById('onlineStatus')?.textContent"));
  console.log('modeSelect after ROOM_CREATED:', await evaluate("document.getElementById('modeSelect')?.value"));
  console.log('WS frames sent:', JSON.stringify(sentFrames, null, 2));
  console.log('console:', JSON.stringify(consoleMsgs, null, 2));

  ws.close();
} catch (err) {
  exitCode = 1;
  console.error('REPRO ERROR:', err);
} finally {
  try { edge.kill(); } catch (_) {}
  try { server.kill(); } catch (_) {}
  await sleep(300);
}
process.exit(exitCode);
