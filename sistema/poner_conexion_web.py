#!/usr/bin/env python3
"""Agrega (o actualiza) la "Conexión con la página web" a cualquier versión de lista_precios_XXX.html.
Uso: python3 poner_conexion_web.py entrada.html salida.html
"""
import re, sys

MARK_START = "<!-- ===== CANELO: CONEXIÓN CON LA PÁGINA WEB (NO BORRAR) ===== -->"
MARK_END = "<!-- ===== FIN CONEXIÓN CON LA PÁGINA WEB ===== -->"

FORM_BLOCK = MARK_START + '''
      <div class="tienda-form-row" id="webSyncBox" style="flex-direction:column;align-items:flex-start;gap:6px;border-top:1px solid #ddd;padding-top:8px;">
        <label style="font-weight:bold;">🌐 Conexión con la página web</label>
        <small style="color:#555;">Manda a la web el stock, el botón NP (✔ En venta) y las ofertas de cada producto. Se actualiza sola cada vez que guardás o vendés. Si no ves el globito 🌐 abajo a la izquierda, esta versión del sistema NO está conectada.</small>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <label for="webSyncUrl">Dirección</label>
          <input type="text" id="webSyncUrl" placeholder="https://www.canelotiendasaludable.com.ar" style="min-width:260px;">
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <label for="webSyncKey">Clave de conexión</label>
          <input type="password" id="webSyncKey" placeholder="La misma que SYNC_API_KEY en Vercel" style="min-width:260px;" autocomplete="off">
          <label><input type="checkbox" id="webSyncOn"> Conectado</label>
          <button class="btn-ghost" id="webSyncAhoraBtn" type="button">🔄 Sincronizar ahora</button>
        </div>
        <small id="webSyncMsg" style="color:#555;"></small>
      </div>
''' + MARK_END + "\n"

SCRIPT_BLOCK = '''
<!-- ===== CANELO: CONEXIÓN CON LA PÁGINA WEB (NO BORRAR) ===== -->
<!-- Al hacer una versión nueva del sistema, este bloque y la línea "webSyncProgramar()" al final de save() tienen que quedar. -->
<div id="webSyncBadge" title="Conexión con la página web — tocá para actualizar ahora"
  style="position:fixed;left:12px;bottom:12px;z-index:99999;padding:7px 12px;border-radius:999px;font:600 13px -apple-system,'Segoe UI',sans-serif;
  background:#eee;color:#333;box-shadow:0 2px 10px rgba(0,0,0,.18);cursor:pointer;user-select:none;">🌐 Web…</div>
<script>
// ===== Conexión con la página web (stock, NP / en venta y ofertas) — NO BORRAR =====
const WEBSYNC_KEY = 'canelo_websync_v1';
const WEBSYNC_URL_DEFAULT = 'https://www.canelotiendasaludable.com.ar';
const WEBSYNC_PING_MS = 5 * 60 * 1000; // señal de vida cada 5 minutos
let webSyncTimer = null, webSyncEnCurso = false, webSyncPendiente = false;
function webSyncVersion(){ if (window.__canelo_nube) return 'sistema-web'; try{ return decodeURIComponent((location.pathname.split(/[\\\\/]/).pop() || '').replace(/\\.html?$/i, '')) || 'sistema'; }catch(e){ return 'sistema'; } }
function webSyncCfg(){
  try{
    const c = JSON.parse(localStorage.getItem(WEBSYNC_KEY) || '{}');
    let url = (c.url || WEBSYNC_URL_DEFAULT).trim();
    if (/canelotiendasaludable\\.vercel\\.app/i.test(url)) url = WEBSYNC_URL_DEFAULT; // dirección vieja
    return { url, key: c.key || '', on: !!c.on, lastHash: c.lastHash || '', lastOk: c.lastOk || '' };
  }catch(e){ return { url: WEBSYNC_URL_DEFAULT, key: '', on: false, lastHash: '', lastOk: '' }; }
}
function webSyncGuardarCfg(c){ try{ localStorage.setItem(WEBSYNC_KEY, JSON.stringify(c)); }catch(e){} }
function webSyncBadge(estado, texto){
  const b = document.getElementById('webSyncBadge'); if (!b) return;
  const colores = { ok: ['#e6f6ea', '#1e7a34'], enviando: ['#eef3fb', '#0b4fa3'], error: ['#fdecea', '#b3261e'], off: ['#f1f1f1', '#666'] };
  const c = colores[estado] || colores.off;
  b.style.background = c[0]; b.style.color = c[1]; b.style.border = '1.5px solid ' + c[1];
  b.textContent = texto;
}
function webSyncMsg(t){ const m = document.getElementById('webSyncMsg'); if (m) m.textContent = t; }
function webSyncPayload(){
  return items.filter(it => it && it.id && (it.nombre || '').trim() !== '').map(it => ({
    id: String(it.id),
    nombre: it.nombre || '',
    enVenta: !!it.enVenta,
    stockQty: (typeof it.stockQty === 'number' && !isNaN(it.stockQty)) ? it.stockQty : 0,
    sinStock: !!it.sinStock,
    minorista: it.minorista === undefined || it.minorista === null ? '' : String(it.minorista),
    oferta: it.oferta || null,
    reglas: Array.isArray(it.reglas) ? it.reglas : []
  }));
}
// Promociones por medio de pago (Ventas → Promociones): la web las muestra en el carrito
function webSyncPromos(){
  try{
    return (Array.isArray(promos) ? promos : []).map(pr => ({ id: String(pr.id || ''), nombre: pr.nombre || '', pct: pr.pct, desde: pr.desde || '', hasta: pr.hasta || '',
      medios: typeof promoMedios === 'function' ? promoMedios(pr) : (Array.isArray(pr.medios) ? pr.medios : []), aplica: pr.aplica || '', minMonto: pr.minMonto || '' }));
  }catch(e){ return []; }
}
function webSyncRecargos(){
  try{ const r = (typeof recargos === 'object' && recargos) ? recargos : {}; return { debito: String(r.debito || ''), credito: String(r.credito || ''), transferencia: String(r.transferencia || ''), qr: String(r.qr || '') }; }catch(e){ return {}; }
}
function webSyncHash(txt){ let h = 0; for (let i = 0; i < txt.length; i++){ h = (h * 31 + txt.charCodeAt(i)) | 0; } return String(h) + ':' + txt.length; }
function webSyncHora(d){ return new Date(d || Date.now()).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }); }
function webSyncProgramar(demora){
  const c = webSyncCfg(); if (!c.on || !c.key) return;
  clearTimeout(webSyncTimer);
  webSyncBadge('enviando', '🌐 Web: actualizando…');
  webSyncTimer = setTimeout(() => webSyncEnviar(false), demora === undefined ? 3000 : demora);
}
async function webSyncEnviar(forzar){
  const c = webSyncCfg();
  if (!c.on){ webSyncBadge('off', '🌐 Web desconectada'); return; }
  if (!c.key){ webSyncMsg('⚠ Falta la clave de conexión.'); webSyncBadge('error', '🌐 Web: falta la clave'); return; }
  if (webSyncEnCurso){ webSyncPendiente = true; return; }
  const lista = webSyncPayload();
  const promosWeb = webSyncPromos(), recargosWeb = webSyncRecargos();
  const hash = webSyncHash(JSON.stringify({ items: lista, promos: promosWeb, recargos: recargosWeb }));
  if (!forzar && hash === c.lastHash){ webSyncBadge('ok', '🌐 Web al día ✓ ' + webSyncHora(c.lastOk)); return; }
  webSyncEnCurso = true; webSyncMsg('Enviando a la web...'); webSyncBadge('enviando', '🌐 Web: actualizando…');
  try{
    // texto plano + clave en el cuerpo: así el navegador no hace la consulta previa (CORS) que a veces se bloquea
    const r = await fetch(c.url.replace(/\\/+$/, '') + '/api/sync/items', { method: 'POST', headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ key: c.key, posToken: localStorage.getItem('canelo_pos_token') || undefined, items: lista, promos: promosWeb, recargos: recargosWeb, version: webSyncVersion(), hash }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((d && d.error && d.error.message) || ('Error ' + r.status));
    const n = webSyncCfg(); n.lastHash = hash; n.lastOk = new Date().toISOString(); webSyncGuardarCfg(n);
    webSyncMsg('✅ Web actualizada ' + webSyncHora() + ' · ' + lista.length + ' productos' + (d.pendingLinks ? ' · ⚠ ' + d.pendingLinks + ' con NP sin vincular en la web (revisalos en Gestión)' : ''));
    webSyncBadge('ok', '🌐 Web al día ✓ ' + webSyncHora());
    webSyncGuardarVistos();
  }catch(err){
    const em = (err && err.message ? err.message : String(err));
    webSyncMsg('⚠ No se pudo actualizar la web (' + em + ')' + (/fetch|network|red/i.test(em) ? ' — revisá internet o si el antivirus bloquea la página' : '') + '. Se reintenta en 1 minuto.');
    webSyncBadge('error', '⚠ Web SIN actualizar — tocá para reintentar');
    clearTimeout(webSyncTimer); webSyncTimer = setTimeout(() => webSyncEnviar(false), 60000);
  }finally{
    webSyncEnCurso = false;
    if (webSyncPendiente){ webSyncPendiente = false; webSyncProgramar(1000); }
  }
}
// Señal de vida: la web sabe que el sistema está abierto y conectado. Si la web perdió datos, pide que se reenvíe todo.
// La señal de vida no despierta la base de noche si nadie usa la PC (la base cobra por hora encendida)
let webSyncUltimaActividad = Date.now();
['mousemove', 'mousedown', 'keydown', 'touchstart', 'wheel'].forEach(ev => document.addEventListener(ev, () => { webSyncUltimaActividad = Date.now(); }, { passive: true, capture: true }));
function webSyncEnHorario(){
  const d = new Date(Date.now() - 3 * 3600000);
  const dia = d.getUTCDay(), min = d.getUTCHours() * 60 + d.getUTCMinutes();
  const tramos = dia >= 1 && dia <= 5 ? [[540, 780], [1020, 1260]] : dia === 6 ? [[540, 780]] : [];
  return tramos.some(([a, b]) => min >= a && min < b);
}
async function webSyncPing(){
  const c = webSyncCfg(); if (!c.on || !c.key || webSyncEnCurso) return;
  if (!webSyncEnHorario() && Date.now() - webSyncUltimaActividad > 15 * 60 * 1000) return;
  try{
    const r = await fetch(c.url.replace(/\\/+$/, '') + '/api/sync/ping', { method: 'POST', headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ key: c.key, posToken: localStorage.getItem('canelo_pos_token') || undefined, version: webSyncVersion(), hash: c.lastHash }) });
    if (r.status === 404) return; // la web todavía no tiene la señal de vida
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((d && d.error && d.error.message) || ('Error ' + r.status));
    if (d.resend) webSyncEnviar(true);
    else if (c.lastOk) webSyncBadge('ok', '🌐 Web al día ✓ ' + webSyncHora(c.lastOk));
  }catch(err){
    webSyncBadge('error', '⚠ Web SIN conexión — tocá para reintentar');
  }
}
// ===== ¿Actualizar también en la web? (cuando cambiás un precio minorista) — NO BORRAR =====
const WEBSYNC_PRECIOS_KEY = 'canelo_websync_precios_v1';
let webSyncPreciosPend = new Set(), webSyncPreciosAbierto = false;
// Mira los precios minoristas cada medio segundo: apenas terminás de cambiar uno (1 segundo sin tocarlo),
// pregunta. Funciona igual si el precio se cambia a mano, desde los mixes o desde una factura.
let webSyncVistos = null, webSyncCandidatos = {};
function webSyncPrecioDe(it){
  const v = it && it.minorista;
  if (v === undefined || v === null || v === '') return '';
  if (typeof v === 'number') return String(Math.round(v * 100) / 100);
  try{ if (typeof parsePrice === 'function'){ const n = parsePrice(String(v)); if (!isNaN(n)) return String(Math.round(n * 100) / 100); } }catch(e){}
  return String(v);
}
function webSyncGuardarVistos(){ if (webSyncVistos) try{ localStorage.setItem(WEBSYNC_PRECIOS_KEY, JSON.stringify(webSyncVistos)); }catch(e){} }
function webSyncVigilarPrecios(){
  const c = webSyncCfg(); if (!c.on || !c.key || !Array.isArray(items)) return;
  if (!webSyncVistos){
    try{ webSyncVistos = JSON.parse(localStorage.getItem(WEBSYNC_PRECIOS_KEY) || 'null'); }catch(e){}
    if (!webSyncVistos){ webSyncVistos = {}; items.forEach(it => { if (it && it.id) webSyncVistos[it.id] = webSyncPrecioDe(it); }); webSyncGuardarVistos(); return; }
  }
  const ahora = Date.now(); let nuevos = false;
  items.forEach(it => {
    if (!it || !it.id) return;
    const id = String(it.id), p = webSyncPrecioDe(it);
    if (!(id in webSyncVistos)){ webSyncVistos[id] = p; return; } // producto nuevo: no pregunta
    if (p === webSyncVistos[id] || p === ''){ delete webSyncCandidatos[id]; return; }
    const cand = webSyncCandidatos[id];
    if (!cand || cand.p !== p){ webSyncCandidatos[id] = { p, t: ahora }; return; } // todavía escribiendo
    if (ahora - cand.t >= 1000){ webSyncVistos[id] = p; delete webSyncCandidatos[id]; webSyncPreciosPend.add(id); nuevos = true; }
  });
  if (nuevos){ webSyncGuardarVistos(); if (!webSyncPreciosAbierto) webSyncPreguntarPrecios(); }
}
setInterval(webSyncVigilarPrecios, 500);
function webSyncPreciosDe(ids){
  const out = {};
  ids.forEach(id => { const it = items.find(x => x && String(x.id) === String(id)); const p = it ? Number(webSyncPrecioDe(it)) : NaN; if (p > 0) out[id] = p; });
  return out;
}
function webSyncFmt(n){ return '$' + Math.round(Number(n) || 0).toLocaleString('es-AR'); }
async function webSyncPost(ruta, datos){
  const c = webSyncCfg();
  const r = await fetch(c.url.replace(/\\/+$/, '') + ruta, { method: 'POST', headers: { 'Content-Type': 'text/plain' },
    body: JSON.stringify(Object.assign({ key: c.key, posToken: localStorage.getItem('canelo_pos_token') || undefined }, datos)) });
  if (r.status === 404) return null; // la web todavía no tiene esta función
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((d && d.error && d.error.message) || ('Error ' + r.status));
  return d;
}
async function webSyncPreguntarPrecios(){
  const ids = [...webSyncPreciosPend]; webSyncPreciosPend = new Set();
  if (!ids.length) return;
  webSyncPreciosAbierto = true;
  let cambios = [];
  try{
    const d = await webSyncPost('/api/sync/price-check', { ids, prices: webSyncPreciosDe(ids) });
    cambios = (d && d.changes) || [];
  }catch(e){ webSyncPreciosAbierto = false; return; }
  if (!cambios.length){ webSyncPreciosAbierto = false; if (webSyncPreciosPend.size) webSyncPreguntarPrecios(); return; }
  const fondo = document.createElement('div');
  fondo.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.35);z-index:100000;display:flex;align-items:center;justify-content:center;font-family:-apple-system,Segoe UI,sans-serif;';
  const caja = document.createElement('div');
  caja.style.cssText = 'background:#fff;border-radius:14px;padding:20px 22px;max-width:520px;width:calc(100% - 40px);box-shadow:0 10px 40px rgba(0,0,0,.3);';
  const filas = cambios.map(c => '<li style="margin:6px 0;"><b>' + c.web.replace(/</g, '&lt;') + '</b><br><span style="color:#888;text-decoration:line-through;">' + webSyncFmt(c.webPrice) + '</span> → <b style="color:#1e7a34;">' + webSyncFmt(c.systemPrice) + '</b></li>').join('');
  caja.innerHTML = '<div style="font-size:18px;font-weight:700;margin-bottom:6px;">🌐 ¿Actualizar también en la web?</div>' +
    '<div style="color:#555;font-size:14px;">Cambiaste ' + (cambios.length === 1 ? 'este precio' : 'estos ' + cambios.length + ' precios') + ':</div>' +
    '<ul style="padding-left:18px;max-height:260px;overflow:auto;font-size:14px;">' + filas + '</ul>' +
    '<div style="display:flex;gap:10px;justify-content:flex-end;margin-top:12px;flex-wrap:wrap;">' +
    '<button type="button" data-r="no" style="padding:9px 14px;border-radius:9px;border:1px solid #bbb;background:#fff;cursor:pointer;font-size:14px;">No, dejar la web como está</button>' +
    '<button type="button" data-r="si" style="padding:9px 14px;border-radius:9px;border:0;background:#1e7a34;color:#fff;font-weight:700;cursor:pointer;font-size:14px;">Sí, actualizar en la web</button></div>' +
    '<div data-r="msg" style="margin-top:8px;font-size:13px;color:#555;"></div>';
  fondo.appendChild(caja); document.body.appendChild(fondo);
  const cerrar = () => { fondo.remove(); webSyncPreciosAbierto = false; if (webSyncPreciosPend.size) setTimeout(webSyncPreguntarPrecios, 300); };
  caja.querySelector('[data-r="no"]').onclick = () => { webSyncMsg('Precios sin cambiar en la web: te queda el aviso en Gestión → Alertas.'); cerrar(); };
  caja.querySelector('[data-r="si"]').onclick = async (ev) => {
    ev.target.disabled = true; ev.target.textContent = 'Actualizando…';
    try{
      const idsSi = cambios.map(c => c.id);
      const d = await webSyncPost('/api/sync/price-apply', { ids: idsSi, prices: webSyncPreciosDe(idsSi) });
      const n = (d && d.changes) ? d.changes.length : 0;
      webSyncMsg('✅ ' + n + (n === 1 ? ' precio actualizado' : ' precios actualizados') + ' en la web ' + webSyncHora() + '.');
      cerrar();
    }catch(err){
      caja.querySelector('[data-r="msg"]').textContent = '⚠ No se pudo actualizar la web (' + (err && err.message ? err.message : err) + '). Te queda el aviso en Gestión → Alertas.';
      ev.target.disabled = false; ev.target.textContent = 'Reintentar';
    }
  };
}
(function(){
  const c = webSyncCfg();
  const u = document.getElementById('webSyncUrl'), k = document.getElementById('webSyncKey'), on = document.getElementById('webSyncOn');
  const badge = document.getElementById('webSyncBadge');
  if (badge) badge.addEventListener('click', () => webSyncEnviar(true));
  if (u){
    u.value = c.url; k.value = c.key; on.checked = c.on;
    const guardar = () => { const n = webSyncCfg(); n.url = u.value.trim() || WEBSYNC_URL_DEFAULT; n.key = k.value.trim(); n.on = on.checked; n.lastHash = ''; webSyncGuardarCfg(n); };
    [u, k, on].forEach(e => e.addEventListener('change', () => { guardar(); if (on.checked) webSyncEnviar(true); else { webSyncMsg('Desconectado: la web no se actualiza.'); webSyncBadge('off', '🌐 Web desconectada'); } }));
    document.getElementById('webSyncAhoraBtn').addEventListener('click', () => { guardar(); webSyncEnviar(true); });
  }
  if (c.on && c.key){
    webSyncMsg(c.lastOk ? 'Última actualización: ' + new Date(c.lastOk).toLocaleString('es-AR') : 'Conectado.');
    webSyncBadge('enviando', '🌐 Web: conectando…');
    // al abrir una versión nueva del sistema se manda todo de nuevo (por si hubo cambios mientras estuvo cerrado)
    setTimeout(() => webSyncEnviar(true), 2500);
    setInterval(webSyncPing, WEBSYNC_PING_MS);
  } else {
    webSyncBadge(c.on ? 'error' : 'off', c.on ? '🌐 Web: falta la clave' : '🌐 Web desconectada (Tienda → Conexión)');
  }
})();
</script>
<!-- ===== FIN CONEXIÓN CON LA PÁGINA WEB ===== -->
'''

HOOK = "  try{ webSyncProgramar(); }catch(e){} // NO BORRAR: avisa a la página web\n"

def patch(src):
    s = src
    # 1) quitar versiones anteriores de la conexión (si las hay)
    s = re.sub(re.escape(MARK_START) + r".*?" + re.escape(MARK_END) + r"\n?", "", s, flags=re.S)
    s = re.sub(r'\n?<!-- ===== CANELO: CONEXIÓN CON LA PÁGINA WEB \(NO BORRAR\) ===== -->.*?<!-- ===== FIN CONEXIÓN CON LA PÁGINA WEB ===== -->\n?', "\n", s, flags=re.S)
    old_box = re.search(r'\s*<div class="tienda-form-row" id="webSyncBox".*?<small id="webSyncMsg"[^>]*></small>\s*</div>', s, flags=re.S)
    if old_box: s = s[:old_box.start()] + "\n" + s[old_box.end():]
    old_js = re.search(r"\n*// ===== Conexión con la página web \(stock, NP / en venta y ofertas\) =====.*?\n\}\)\(\);\n", s, flags=re.S)
    if old_js: s = s[:old_js.start()] + "\n" + s[old_js.end():]
    s = re.sub(r"[ \t]*try\{ webSyncProgramar\(\); \}catch\(e\)\{\}[^\n]*\n", "", s)

    # 2) formulario en Tienda (después del mensaje de la impresora)
    m = re.search(r'<small id="qzMsg"[^>]*></small>\s*</div>\n', s)
    if not m: raise SystemExit("No encontré el lugar del formulario (qzMsg).")
    s = s[:m.end()] + FORM_BLOCK + s[m.end():]

    # 3) aviso al final de save()
    i = s.find("function save(){")
    if i < 0: raise SystemExit("No encontré function save().")
    depth = 0; j = s.find("{", i)
    for k in range(j, len(s)):
        if s[k] == "{": depth += 1
        elif s[k] == "}":
            depth -= 1
            if depth == 0: end = k; break
    s = s[:end] + HOOK + s[end:]

    # 4) código + globito antes de </body>
    b = s.rfind("</body>")
    if b < 0: raise SystemExit("No encontré </body>.")
    s = s[:b] + SCRIPT_BLOCK + s[b:]
    return s

if __name__ == "__main__":
    src = open(sys.argv[1], encoding="utf-8").read()
    out = patch(src)
    open(sys.argv[2], "w", encoding="utf-8").write(out)
    print("ok", len(src), "->", len(out))
