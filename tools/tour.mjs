// Recorrido automático de Capri PC en la app INSTALADA (Windows de CI). Habla por el puerto de depuración de WebView2
// (CAPRI_DEBUG_PORT) y solo escribe resultados y capturas en el registro; nunca datos de una persona.
//
//   node tools/tour.mjs [--shots] [--clicks] [--lang=es] [--scale=1.25] [--size=800x600] [--only=a,b] [--soak=MIN]
//
// Por cada pantalla (pestañas y subpáginas): la abre, espera, y FALLA si hay: error de JavaScript o de consola, panel vacío o
// fuera de la ventana, texto sin traducir (una clave como «ears_silent», «undefined», «[object»), o la página no contesta.
// Con --clicks también pulsa cada control visible y seguro (nada que borre, descargue, envíe, pague o cierre Capri).
const PORT = 9222;
const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- CDP ----------
async function probe(wsUrl) {
  const w = new WebSocket(wsUrl);
  try {
    await new Promise((res, rej) => { w.onopen = res; w.onerror = () => rej(new Error('ws')); });
    return await new Promise((res) => {
      const to = setTimeout(() => res(0), 5000);
      w.onmessage = (e) => { clearTimeout(to); try { res(JSON.parse(e.data).result?.result?.value || 0); } catch { res(0); } };
      w.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: "document.querySelectorAll('.tab[data-tab]').length", returnByValue: true } }));
    });
  } catch { return 0; } finally { try { w.close(); } catch { /* ya cerrado */ } }
}
async function target() {
  for (let i = 0; i < 90; i++) {
    try {
      const list = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).filter((x) => x.type === 'page');
      for (const x of list) if (await probe(x.webSocketDebuggerUrl) > 3) return x;
    } catch { /* aún no abre */ }
    await sleep(2000);
  }
  throw new Error('No encontré la ventana de Capri con su menú');
}
const t = await target();
const ws = new WebSocket(t.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('ws')); });
let id = 0; const pending = new Map(); const problems = []; let where = 'arranque';
const note = (kind, msg) => { const m = `[${where}] ${kind}: ${String(msg).replace(/\s+/g, ' ').slice(0, 260)}`; if (!problems.includes(m)) problems.push(m); };
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
  if (m.method === 'Runtime.exceptionThrown') note('error de JavaScript', m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') note('console.error', m.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error' && !/favicon\.ico|r2\.dev\/[^ ]*preview\.webp/.test(`${m.params.entry.text} ${m.params.entry.url || ''}`)) note('registro del navegador', `${m.params.entry.text} ${m.params.entry.url || ''}`);
};
const cmd = (method, params = {}, timeout = 30000) => new Promise((res, rej) => {
  const n = ++id; const to = setTimeout(() => { pending.delete(n); rej(new Error(`sin respuesta: ${method}`)); }, timeout);
  pending.set(n, (m) => { clearTimeout(to); m.error ? rej(new Error(m.error.message)) : res(m.result); });
  ws.send(JSON.stringify({ id: n, method, params }));
});
const ev = async (expression, timeout = 20000) => {
  const r = await cmd('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, timeout);
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result?.value;
};
await cmd('Runtime.enable'); await cmd('Log.enable'); await cmd('Page.enable');

// ---------- ventana / escala ----------
if (args.size || args.scale) {
  const [w, h] = String(args.size || '1024x720').split('x').map(Number);
  await cmd('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: Number(args.scale || 1), mobile: false });
}
const ping = async () => { const t0 = Date.now(); try { await ev('1+1', 6000); return Date.now() - t0; } catch { return -1; } };
const shot = async (name) => {
  if (!args.shots) return;
  const r = await cmd('Page.captureScreenshot', { format: 'jpeg', quality: 55 }, 20000).catch((e) => { console.log(`(no se pudo sacar la captura de ${name}: ${e.message})`); return null; });
  if (r) { const n = Math.ceil(r.data.length / 3000); for (let i = 0; i < n; i++) console.log(`SHOTPART ${name.replace(/ /g, '_')} ${i} ${n} ${r.data.slice(i * 3000, (i + 1) * 3000)}`); }
};

// ---------- lo que se revisa en cada pantalla ----------
const CHECK = `(() => {
  const out = { issues: [] };
  const vw = innerWidth, vh = innerHeight;
  const page = document.querySelector('.page.is-on') || document.body;
  const b = page.getBoundingClientRect();
  out.box = [Math.round(b.width), Math.round(b.height)];
  let text = (page.innerText || '').trim();
  let frameText = 0;
  for (const f of page.querySelectorAll('iframe')) { try { const d = f.contentDocument; if (d && d.body) { frameText += (d.body.innerText || '').trim().length; text += ' ' + d.body.innerText; } } catch (e) { out.issues.push('iframe sin acceso'); } }
  out.len = text.trim().length; out.frames = page.querySelectorAll('iframe').length; out.frameText = frameText;
  // claves sin traducir, y restos de código
  const words = text.split(/\\s+/);
  const keys = words.filter((w) => /^[a-z][a-z0-9]*(_[a-z0-9]+)+$/.test(w) && w.length > 5 && !/^x86_64$|^aarch64$/.test(w));
  if (keys.length) out.issues.push('posible texto sin traducir: ' + [...new Set(keys)].slice(0, 5).join(', '));
  if (/undefined|\\[object|NaN(?!\\w)|\\{\\{|null(?!\\w)/.test(text)) out.issues.push('texto con undefined/NaN/[object/null');
  // nada fuera de la ventana por la derecha
  const doc = document.scrollingElement; if (doc.scrollWidth > vw + 2) out.issues.push('la página se desborda a lo ancho (' + doc.scrollWidth + ' > ' + vw + ')');
  // controles cortados: texto que no cabe en su botón
  let cut = [];
  for (const el of page.querySelectorAll('button, .btn, [role=button], label, h1, h2, h3')) {
    const r = el.getBoundingClientRect(); if (r.width < 4 || r.height < 4) continue;
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    if (el.scrollWidth > el.clientWidth + 3 && cs.overflowX !== 'visible' && cs.textOverflow !== 'ellipsis') cut.push((el.innerText || el.ariaLabel || el.id || el.tagName).trim().slice(0, 24));
    if (r.right > vw + 2 && r.left < vw) cut.push('fuera: ' + (el.innerText || el.id || '').trim().slice(0, 24));
  }
  if (cut.length) out.issues.push('texto cortado o fuera de la ventana: ' + [...new Set(cut)].slice(0, 6).join(' | '));
  out.visible = b.height > 60 && b.width > 150;
  return out;
})()`;

const results = [];
const FRAMES = `(async () => Promise.all([...document.querySelectorAll('.page.is-on iframe')].map(async (f) => { let d = null; try { d = f.contentDocument; } catch (e) {} const u = f.getAttribute('src') || ''; let net = 'sin src'; if (u) { try { const r = await fetch(u); const tx = await r.text(); net = r.status + ' ' + (r.headers.get('content-type') || '') + ' ' + tx.length + ' «' + tx.slice(0, 50).replace(/\\s+/g, ' ') + '»'; } catch (e) { net = 'fetch falló: ' + e.message; } } return { loc: d && d.location ? d.location.href.slice(0, 70) : '?', net, src: (f.getAttribute('src') || '').slice(0, 60), ready: d ? d.readyState : 'sin acceso', body: d && d.body ? d.body.innerText.trim().length : -1, html: d && d.body ? d.body.innerHTML.length : -1, h: Math.round(f.getBoundingClientRect().height) }; })))()`;
const OPEN_DIALOGS = `[...document.querySelectorAll('dialog[open]')].map((d) => d.id || d.className || 'dialog')`;
const CLOSE_DIALOGS = `document.querySelectorAll('dialog[open]').forEach((d) => { try { d.close(); } catch (e) {} })`;
// (ventanas de «primera vez»: se fotografía la primera de cada una, se anota y se cierra, para ver la pantalla de abajo)
const seenDialogs = new Set();
async function dismissDialogs(name) {
  for (let i = 0; i < 4; i++) {
    const open = await ev(OPEN_DIALOGS).catch(() => []);
    if (!open.length) return;
    for (const id of open) if (!seenDialogs.has(id)) { seenDialogs.add(id); console.log(`   (ventana emergente «${id}» abierta en ${name}; se cierra para ver la pantalla)`); await shot('emergente ' + id); }
    await ev(CLOSE_DIALOGS).catch(() => {});
    await sleep(400);
  }
}
let firstScreen = true; // (el primer arranque tras instalar puede tardar más: se tolera hasta 25 s y se anota cuánto)
async function review(name, { needsText = true } = {}) {
  where = name;
  const started = Date.now();
  await sleep(1200);
  await dismissDialogs(name);
  let p = await ping();
  for (let i = 0; p < 0 && i < 10; i++) { await sleep(2000); p = await ping(); } // (al arrancar, la primera pantalla tarda)
  if (p < 0) { note('la página no contesta', name); results.push({ name, ok: false }); return; }
  let r = await ev(CHECK).catch((e) => ({ issues: ['no se pudo revisar: ' + e.message], len: 0, visible: false }));
  // una pantalla puede tardar en armarse: se espera hasta 8 s y se anota cuánto tardó (tardar mucho también es un problema)
  while (needsText && r.visible !== undefined && (r.len < 15 && r.frameText < 15 || !r.visible) && Date.now() - started < (firstScreen ? 30000 : 9000)) {
    await sleep(600); r = await ev(CHECK).catch(() => r);
  }
  const took = Date.now() - started;
  const fails = [...r.issues];
  if (!r.visible) fails.push('panel invisible o casi vacío ' + JSON.stringify(r.box));
  if (needsText && r.len < 15 && r.frameText < 15) {
    fails.push('sin texto (' + r.len + ' letras) tras ' + Math.round(took / 1000) + ' s; marcos: ' + JSON.stringify(await ev(FRAMES).catch(() => [])));
  }
  if (took > (firstScreen ? 25000 : 4500) && !fails.length) fails.push('tardó ' + Math.round(took / 1000) + ' s en mostrarse');
  await shot(name);
  if (firstScreen && took > 4500) console.log(`   (primer arranque: la primera pantalla tardó ${Math.round(took / 1000)} s)`);
  firstScreen = false;
  for (const f of fails) note('pantalla', f);
  results.push({ name, ok: fails.length === 0, len: r.len, ping: p });
  console.log(`${fails.length ? 'FALLA' : 'OK   '} ${name} (${r.box?.join('x')}, ${r.len} letras, ${r.frames} marcos, ${took} ms)${fails.length ? ' -> ' + fails.join(' ; ') : ''}`);
}

// ---------- pulsar controles ----------
const DANGER = /salir|cerrar sesi|borrar|elimin|reinici|restablec|desinstal|actualiz|descarg|bajar|instal|comprar|pagar|donar|suscrib|enviar|publicar|compartir|report|cancelar suscr|delete|remove|reset|quit|exit|uninstall|update|download|install|buy|pay|donate|send|share|publish|sign ?out|log ?out|wipe|clear all|apagar|detener capri|cerrar capri/i;
const CLICKS = `(async () => {
  const page = document.querySelector('.page.is-on'); if (!page) return { n: 0 };
  const DANGER = ${DANGER};
  const scopes = [page, ...[...page.querySelectorAll('iframe')].map((f) => { try { return f.contentDocument; } catch (e) { return null; } }).filter(Boolean)];
  const list = [];
  for (const s of scopes) for (const el of s.querySelectorAll('button, [role=button], [role=tab], input[type=checkbox], input[type=radio], summary, .tab, .chip, .seg button')) {
    const r = el.getBoundingClientRect(); if (r.width < 6 || r.height < 6) continue;
    const cs = (s.defaultView || window).getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none' || el.disabled) continue;
    const label = ((el.innerText || el.ariaLabel || el.title || el.id || el.value || '') + '').trim().slice(0, 40);
    if (DANGER.test(label) || DANGER.test(el.id || '') || el.closest('[data-danger], .danger, .is-danger')) continue;
    if (el.closest('.tab[data-tab]') && el.classList.contains('tab')) continue; // el menú lo recorre otro paso
    if (el.matches('[data-back]')) continue;
    list.push({ el, label });
  }
  return { n: list.length, labels: list.slice(0, 80).map((x) => x.label) };
})()`;
async function sweepClicks(name, reopen) {
  const info = await ev(CLICKS).catch(() => ({ n: 0, labels: [] }));
  let done = 0;
  const limit = Math.min(info.n, 40);
  for (let i = 0; i < limit; i++) {
    where = `${name} › control ${i + 1}`;
    const res = await ev(`(async () => {
      const page = document.querySelector('.page.is-on'); if (!page) return 'sin página';
      const DANGER = ${DANGER};
      const scopes = [page, ...[...page.querySelectorAll('iframe')].map((f) => { try { return f.contentDocument; } catch (e) { return null; } }).filter(Boolean)];
      const list = [];
      for (const s of scopes) for (const el of s.querySelectorAll('button, [role=button], [role=tab], input[type=checkbox], input[type=radio], summary, .chip, .seg button')) {
        const r = el.getBoundingClientRect(); if (r.width < 6 || r.height < 6) continue;
        const cs = (s.defaultView || window).getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none' || el.disabled) continue;
        const label = ((el.innerText || el.ariaLabel || el.title || el.id || el.value || '') + '').trim().slice(0, 40);
        if (DANGER.test(label) || DANGER.test(el.id || '') || el.closest('[data-danger], .danger, .is-danger')) continue;
        if (el.matches('[data-back], .tab[data-tab]')) continue;
        list.push({ el, label });
      }
      const x = list[${i}]; if (!x) return 'no hay';
      x.el.click(); return x.label;
    })()`, 10000).catch((e) => 'ERROR ' + e.message);
    await sleep(350);
    console.log(`     t=${Math.floor(Date.now() / 1000)} ${name} › «${String(res).slice(0, 40)}»`);
    const p = await ping();
    if (p < 0) { note('la página se congeló tras pulsar', String(res)); break; }
    // lo que se abrió (diálogos, ventanas) se cierra; si cambió de pantalla, se vuelve
    await ev(`(() => { for (const d of document.querySelectorAll('dialog[open]')) { try { d.close(); } catch (e) {} } })()`).catch(() => {});
    const still = await ev(`document.querySelector('.page.is-on')?.id || ''`).catch(() => '');
    if (still !== reopen.id) await reopen();
    done++;
  }
  console.log(`     ${name}: ${done} de ${info.n} controles pulsados`);
}

// ---------- recorrido ----------
const tabs = await ev(`[...document.querySelectorAll('.tab[data-tab]')].map(t => t.dataset.tab)`);
const SUB = await ev(`(async () => { const s = await fetch('app.js').then((r) => r.text()).catch(() => ''); const m = s.match(/const SUBPAGES = \\[([^\\]]*)\\]/); return m ? m[1].split(',').map((x) => x.replace(/['"\\s]/g, '')).filter(Boolean) : []; })()`);
console.log(`Menú: ${tabs.length} pestañas; subpáginas: ${SUB.length}`);
const only = args.only ? String(args.only).split(',') : null;

if (args.lang && args.lang !== true) {
  await ev(`window.__TAURI_INTERNALS__.invoke('bridge', { method: 'app:tell', args: { channel: 'settings:apply', payload: { lang: '${args.lang}' } } })`).catch((e) => note('idioma', e.message));
  await ev('location.reload()').catch(() => {}); await sleep(6000);
}

for (const tab of tabs) {
  if (only && !only.includes(tab)) continue;
  const open = async () => { await ev(`document.querySelector('.tab[data-tab="${tab}"]').click()`); await sleep(500); };
  open.id = tab;
  await open(); await review(`pestaña ${tab}`, { needsText: !['chat', 'home', 'style', 'games'].includes(tab) });
  if (args.clicks) await sweepClicks(`pestaña ${tab}`, open);
}
for (const sub of SUB) {
  if (only && !only.includes(sub)) continue;
  const open = async () => { await ev(`window.capriPage.openPage('${sub}')`); await sleep(600); };
  open.id = sub;
  await open();
  const active = await ev(`document.querySelector('.page.is-on')?.id || ''`).catch(() => '');
  if (active !== sub) { note('no abre', `${sub} (quedó en «${active}»)`); console.log(`FALLA ${sub} no abre`); continue; }
  await review(`subpágina ${sub}`);
  if (args.clicks) await sweepClicks(`subpágina ${sub}`, open);
}

// ---------- rato largo encendida ----------
if (args.soak) {
  const minutes = Number(args.soak); const t0 = Date.now(); let worst = 0; let bad = 0;
  while (Date.now() - t0 < minutes * 60000) {
    await sleep(30000);
    const p = await ping(); worst = Math.max(worst, p);
    const st = await ev(`window.__TAURI_INTERNALS__.invoke('bridge', { method: 'ears:state', args: null }).then(() => 1)`, 8000).catch(() => 0);
    if (p < 0 || !st) { bad++; note('rato largo', `sin respuesta a los ${Math.round((Date.now() - t0) / 60000)} min`); }
    console.log(`soak ${Math.round((Date.now() - t0) / 60000)} min: ping ${p} ms, oídos ${st ? 'contestan' : 'NO contestan'}`);
  }
  console.log(`soak: peor ${worst} ms, fallos ${bad}`);
}

ws.close();
const bad = results.filter((r) => !r.ok);
console.log(`\nRevisadas ${results.length} pantallas; con problemas: ${bad.length}; avisos en total: ${problems.length}`);
if (problems.length) { console.log('PROBLEMAS:\n' + problems.map((p) => '  - ' + p).join('\n')); process.exit(1); }
console.log('Todo bien');
process.exit(0);
