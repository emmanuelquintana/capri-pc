// Prueba de arranque en Windows, con comprobaciones (se llama desde prueba-arranque-windows.yml):
//  1. cada página del menú se abre y tiene contenido visible (una sección sin cerrar dejaba Ajustes, Música… en negro);
//  2. pedir el estado de los oídos contesta rápido, una y otra vez (un candado lo congelaba);
//  3. encender «Oye Capri» pasa de «pedido» a escuchar (o dice por qué no, nunca en silencio).
// Habla con Capri por el puerto de depuración de WebView2 y solo imprime resultados, nunca datos del usuario.
const PORT = 9222;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const wantMic = process.argv.includes('--mic');

async function probe(wsUrl) {
  const w = new WebSocket(wsUrl);
  try {
    await new Promise((res, rej) => { w.onopen = res; w.onerror = () => rej(new Error('ws')); });
    return await new Promise((res) => {
      const to = setTimeout(() => res(0), 5000);
      w.onmessage = (e) => { clearTimeout(to); try { res(JSON.parse(e.data).result?.result?.value || 0); } catch { res(0); } };
      w.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: "document.querySelectorAll('.tab[data-tab]').length", returnByValue: true } }));
    });
  } catch { return 0; } finally { try { w.close(); } catch {} }
}
async function target() {
  let last = [];
  for (let i = 0; i < 90; i++) {
    try {
      const list = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).filter((x) => x.type === 'page');
      last = list.map((x) => `${x.type} ${x.url.slice(0, 60)}`);
      for (const x of list) if (await probe(x.webSocketDebuggerUrl) > 3) return x;
    } catch {}
    await sleep(2000);
  }
  console.log('páginas vistas:', JSON.stringify(last));
  throw new Error('No encontré la ventana de Capri con su menú por el puerto de depuración');
}

const t = await target();
const ws = new WebSocket(t.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('no conectó el websocket')); });
let id = 0; const pending = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const ev = (expression, timeout = 30000) => new Promise((res, rej) => {
  const n = ++id; const to = setTimeout(() => { pending.delete(n); rej(new Error('sin respuesta: ' + expression.slice(0, 60))); }, timeout);
  pending.set(n, (m) => { clearTimeout(to); m.result?.exceptionDetails ? rej(new Error(JSON.stringify(m.result.exceptionDetails.exception?.description || m.result.exceptionDetails.text))) : res(m.result?.result?.value); });
  ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
});

const fails = [];
const check = (ok, msg) => { console.log(`${ok ? 'OK  ' : 'FALLA'} ${msg}`); if (!ok) fails.push(msg); };

// esperar a que la página termine de armarse
for (let i = 0; i < 60; i++) { if (await ev(`document.querySelectorAll('.tab[data-tab]').length`).catch(() => 0) > 3) break; await sleep(2000); }

// 1. todas las páginas del menú
const tabs = await ev(`[...document.querySelectorAll('.tab[data-tab]')].map(t => t.dataset.tab)`);
check(tabs.length >= 7, `el menú trae ${tabs.length} páginas`);
for (const tab of tabs) {
  await ev(`document.querySelector('.tab[data-tab="${tab}"]').click()`);
  await sleep(1200);
  const r = await ev(`(() => { const p = document.getElementById('${tab}'); if (!p) return {missing:true};
    const b = p.getBoundingClientRect(); const cs = getComputedStyle(p);
    return { on: p.classList.contains('is-on'), h: Math.round(b.height), w: Math.round(b.width), shown: cs.display !== 'none' && cs.visibility !== 'hidden', text: (p.innerText || '').trim().length, kids: p.querySelectorAll('*').length, frames: p.querySelectorAll('iframe').length } })()`);
  if (r.missing) { check(false, `página «${tab}»: no existe su sección`); continue; }
  // el chat y el inicio son gráficos: basta con que sean visibles y con hijos; el resto debe traer texto
  check(r.on && r.shown && r.h > 80 && r.w > 200 && (r.kids > 3 || r.frames > 0), `página «${tab}» visible (${r.w}x${r.h}, ${r.kids} elementos)`);
  if (!['chat', 'home', 'style', 'games'].includes(tab)) check(r.text > 20, `página «${tab}» trae texto (${r.text} letras)`);
}

// 2. el estado de los oídos contesta siempre, y rápido
const call = (m, a) => `window.__TAURI_INTERNALS__.invoke('bridge', { method: '${m}', args: ${JSON.stringify(a)} })`;
// diagnóstico: qué llamadas contestan (para distinguir «se congeló lo de los oídos» de «la llamada nunca llega»)
let hung = false;
for (const [m, a] of [['meeting:take', null], ['ears:state', null]]) {
  const t0 = Date.now();
  const r = await ev(call(m, a), 20000).then(() => 'contesta', (e) => 'SIN RESPUESTA ' + String(e.message).slice(0, 30));
  console.log(`diagnóstico ${m}: ${r} (${Date.now() - t0} ms)`);
  if (m === 'ears:state' && r !== 'contesta') hung = true;
}
if (hung) { check(false, 'ears:state no contestó en 20 s: los oídos están congelados (se corta la prueba aquí)'); console.log(`\n${fails.length} comprobaciones fallaron:\n- ${fails.join('\n- ')}`); process.exit(1); }
let slowest = 0;
for (let i = 0; i < 15; i++) {
  const t0 = Date.now();
  try { await ev(call('ears:state', null), 8000); } catch (e) { check(false, 'ears:state no contestó en 8 s (¿candado?)'); slowest = 99999; break; }
  slowest = Math.max(slowest, Date.now() - t0); await sleep(300);
}
check(slowest < 3000, `el estado de los oídos contesta (lo más lento: ${slowest} ms)`);
try { await ev(call('ears:devices', null), 10000); check(true, 'la lista de micrófonos contesta'); } catch { check(false, 'la lista de micrófonos no contestó en 10 s'); }

// 3. encender «Oye Capri»: pedido → escuchando (o un motivo dicho)
try { await ev(call('ears:set', { on: true, lang: 'es' }), 15000); } catch { check(false, 'ears:set no contestó en 15 s'); }
let st = {}; let listening = false;
for (let i = 0; i < 150; i++) { // hasta 5 min: baja su modelo la primera vez
  st = await ev(call('ears:state', null), 8000).catch(() => ({}));
  if (i === 0 && !st.status && !st.on) console.log('(ears:state sin datos en el primer intento)');
  if (st.status === 'listening' || st.status === 'escuchando') { listening = true; break; }
  if (i > 20 && (st.error || st.micError) && !st.busy) break;
  await sleep(2000);
}
console.log('estado final:', JSON.stringify({ on: st.on, status: st.status, busy: !!st.busy, error: !!st.error, micError: !!st.micError, ready: st.ready }));
if (wantMic) check(listening, 'los oídos pasaron de «pedido» a escuchar');
else check(listening || !!(st.error || st.micError), 'los oídos escuchan, o dicen por qué no (este equipo no trae micrófono)');
await ev(call('ears:set', { on: false, lang: 'es' }), 15000).catch(() => {});
ws.close();
if (fails.length) { console.log(`\n${fails.length} comprobaciones fallaron:\n- ${fails.join('\n- ')}`); process.exit(1); }
console.log('\nTodo bien');
process.exit(0);
