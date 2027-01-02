// Actualización DESDE LA APP sobre lo ya publicado (se llama desde prueba-publicado-windows.yml):
// pregunta a la app instalada si hay versión nueva (app:update), comprueba que sea la esperada y que pueda instalarse sola
// (firma del release), y con --install pide la instalación (update:install). Solo imprime versiones y estados, nada del usuario.
const PORT = 9222;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const want = (process.argv.find((a) => a.startsWith('--hasta=')) || '').slice(8);
const install = process.argv.includes('--install');

async function target() {
  for (let i = 0; i < 90; i++) {
    try {
      const list = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).filter((x) => x.type === 'page');
      for (const x of list) {
        const w = new WebSocket(x.webSocketDebuggerUrl);
        const n = await new Promise((res) => {
          const to = setTimeout(() => res(0), 5000);
          w.onopen = () => w.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: "document.querySelectorAll('.tab[data-tab]').length", returnByValue: true } }));
          w.onmessage = (e) => { clearTimeout(to); try { res(JSON.parse(e.data).result?.result?.value || 0); } catch { res(0); } };
          w.onerror = () => res(0);
        });
        try { w.close(); } catch {}
        if (n > 3) return x;
      }
    } catch {}
    await sleep(2000);
  }
  throw new Error('No encontré la ventana de Capri por el puerto de depuración');
}
const t = await target();
const ws = new WebSocket(t.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('websocket')); });
let id = 0; const pending = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const ev = (expression, timeout = 60000) => new Promise((res, rej) => {
  const n = ++id; const to = setTimeout(() => { pending.delete(n); rej(new Error('sin respuesta')); }, timeout);
  pending.set(n, (m) => { clearTimeout(to); m.result?.exceptionDetails ? rej(new Error('excepción')) : res(m.result?.result?.value); });
  ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
});
const call = (m, a) => `window.__TAURI_INTERNALS__.invoke('bridge', { method: '${m}', args: ${JSON.stringify(a)} })`;
const fails = [];
const check = (ok, msg) => { console.log(`${ok ? 'OK  ' : 'FALLA'} ${msg}`); if (!ok) fails.push(msg); };

const r = await ev(call('app:update', {})).catch((e) => ({ error: e.message }));
console.log(`respuesta del actualizador: versión=${r?.version} actual=${r?.current} nueva=${r?.newer} puedeInstalar=${r?.canInstall} tamaño=${r?.size} error=${r?.error || '-'}`);
check(!r?.error, 'el actualizador contesta sin error');
check(r?.newer === true, 'detecta que hay una versión nueva');
if (want) check(String(r?.version) === want, `la versión nueva es la ${want}`);
check(r?.canInstall === true, 'puede instalarse sola desde la app (release firmado)');
if (install && !fails.length) {
  const res = await ev(call('update:install', {})).catch((e) => ({ error: e.message }));
  console.log('update:install ->', JSON.stringify({ ok: res?.ok, busy: res?.busy, error: res?.error }));
  check(res?.ok === true, 'la app acepta instalar la actualización');
}
try { ws.close(); } catch {}
process.exit(fails.length ? 1 : 0);
