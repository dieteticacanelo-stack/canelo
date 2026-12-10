#!/usr/bin/env python3
"""Agrega la "nube" al sistema para abrirlo desde la web (/sistema/app.html):
los datos se guardan en la base y se comparten entre las PC en vivo.

Uso: python3 poner_nube.py entrada.html salida.html
"""
import re
import sys

MARK = "CANELO NUBE (NO BORRAR)"

HEAD_SCRIPT = """<script>
// ===== CANELO NUBE (NO BORRAR): si no hay sesión o datos, volver al ingreso =====
(function(){
  try{
    if (!localStorage.getItem('canelo_pos_token') || !localStorage.getItem('canelo_pos_rev')){
      try{ window.stop(); }catch(e){}
      location.replace('/sistema/?volver=1');
      return;
    }
    window.__canelo_nube = true;
    sessionStorage.setItem('canelo_ingreso_ok', '1'); // ya ingresó con su usuario
    // Conexión con la web: APAGADA mientras se prueba en paralelo con el archivo de siempre
    // (si no, los dos le mandarían stock y NP a la web y se pisarían). El día del cambio se tilda
    // "Conectado" en Tienda → Conexión con la página web.
    if (!localStorage.getItem('canelo_nube_web_inicial')){
      localStorage.setItem('canelo_websync_v1', JSON.stringify({ url: location.origin, key: 'sesion', on: false }));
      localStorage.setItem('canelo_nube_web_inicial', '1');
    }
  }catch(e){}
})();
</script>
"""

BODY_SCRIPT = r"""
<!-- ===== CANELO NUBE (NO BORRAR) ===== -->
<div id="nubeBadge" title="Datos en la nube: tocá para actualizar ahora"
  style="position:fixed;left:12px;bottom:52px;z-index:99999;padding:7px 12px;border-radius:999px;font:600 13px -apple-system,'Segoe UI',sans-serif;
  background:#eef3fb;color:#0b4fa3;border:1.5px solid #0b4fa3;box-shadow:0 2px 10px rgba(0,0,0,.18);cursor:pointer;user-select:none;">☁️ Nube…</div>
<script>
// ===== CANELO NUBE (NO BORRAR): datos compartidos entre las PC =====
const NUBE_COLS = {
  items:        ['lista_precios_items_v1', 'list'],
  ventas:       ['lista_precios_ventas_v1', 'list'],
  mixes:        ['lista_precios_mixes_v1', 'list'],
  promos:       ['lista_precios_promos_v1', 'list'],
  arqueos:      ['lista_precios_arqueos_v1', 'dict'],
  cajaDia:      ['lista_precios_cajadia_v1', 'dict'],
  tienda:       ['lista_precios_tienda_v1', 'single'],
  ticketCounter:['lista_precios_ticket_counter_v1', 'counter'],
  mixRefs:      ['lista_precios_mixrefs_v1', 'single'],
  sorteo:       ['lista_precios_sorteo_v1', 'single'],
  recargos:     ['lista_precios_recargos_v1', 'single'],
  sponsors:     ['lista_precios_sponsors_v1', 'single'],
  bloqueos:     ['lista_precios_bloqueos_v1', 'single'],
  fraccion:     ['lista_precios_fracc_v1', 'single'],
  pedidos:      ['pedidos-hojas', 'single']
};
const NUBE_INTERVALO = 10000;
const NUBE_REPOSO = 15 * 60 * 1000; // 15 minutos sin tocar la PC
// Horario del local (hora de Argentina): lun a vie 9–13 y 17–21, sábado 9–13
function nubeEnHorario(fecha){
  const d = new Date((fecha || new Date()).getTime() - 3 * 3600000);
  const dia = d.getUTCDay(), min = d.getUTCHours() * 60 + d.getUTCMinutes();
  const tramos = dia >= 1 && dia <= 5 ? [[540, 780], [1020, 1260]] : dia === 6 ? [[540, 780]] : [];
  return tramos.some(([a, b]) => min >= a && min < b);
}
let nubeOcupada = false, nubeTimer = null, nubeUltimoOk = 0, nubeError = '', nubePendienteAplicar = false;

function nubeToken(){ return localStorage.getItem('canelo_pos_token') || ''; }
function nubeLeerBase(){ try{ return JSON.parse(localStorage.getItem('canelo_pos_base') || '{}'); }catch(e){ return {}; } }
function nubeGuardarBase(b){ try{ localStorage.setItem('canelo_pos_base', JSON.stringify(b)); }catch(e){ nubeError = 'sin espacio para la copia local'; } }

function nubeLeer(c){
  const [key, kind] = NUBE_COLS[c];
  const raw = localStorage.getItem(key);
  if (kind === 'counter') return raw === null ? undefined : (parseInt(raw, 10) || 0);
  if (raw === null) return undefined;
  try{ return JSON.parse(raw); }catch(e){ return undefined; }
}
function nubeRegistros(c, value){
  const kind = NUBE_COLS[c][1], out = {};
  if (value === undefined) return out;
  if (kind === 'list'){ (Array.isArray(value) ? value : []).forEach(el => { if (el && el.id !== undefined && el.id !== null && el.id !== '') out[String(el.id)] = el; }); }
  else if (kind === 'dict'){ if (value && typeof value === 'object') Object.keys(value).forEach(k => { out[k] = value[k]; }); }
  else out['_'] = value;
  return out;
}
function nubeEscribir(c, regs){
  const [key, kind] = NUBE_COLS[c];
  let value;
  if (kind === 'list'){
    // mantiene el orden local y agrega al final lo nuevo
    const actual = nubeLeer(c), orden = [];
    (Array.isArray(actual) ? actual : []).forEach(el => { if (el && regs[String(el.id)] !== undefined) orden.push(String(el.id)); });
    Object.keys(regs).forEach(id => { if (orden.indexOf(id) < 0) orden.push(id); });
    value = orden.map(id => regs[id]);
  } else if (kind === 'dict'){ value = {}; Object.keys(regs).forEach(k => { value[k] = regs[k]; }); }
  else { if (regs['_'] === undefined) return; value = regs['_']; }
  if (kind === 'counter') localStorage.setItem(key, String(value));
  else localStorage.setItem(key, JSON.stringify(value));
}

async function nubeFetch(ruta, opciones){
  const r = await fetch(ruta, Object.assign({ cache: 'no-store' }, opciones || {}, {
    headers: Object.assign({ 'Authorization': 'Bearer ' + nubeToken() }, (opciones && opciones.body) ? { 'Content-Type': 'application/json' } : {})
  }));
  const d = await r.json().catch(() => ({}));
  if (r.status === 401){ nubeError = 'sesión vencida'; nubeBadge(); setTimeout(() => location.replace('/sistema/?volver=1'), 1500); throw new Error('sesión vencida'); }
  if (!r.ok) throw new Error((d && d.error && d.error.message) || ('Error ' + r.status));
  return d;
}

// ¿Está escribiendo o hay algo sin guardar? Entonces no tocamos la pantalla todavía.
function nubeOcupadoEditando(){
  const a = document.activeElement;
  if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable)) return true;
  if (window.__nubeGuardadoPendiente) return true; // el sistema todavía no guardó el último cambio
  return false;
}

async function nubeEnviar(){
  const base = nubeLeerBase(), cambios = [];
  Object.keys(NUBE_COLS).forEach(c => {
    const regs = nubeRegistros(c, nubeLeer(c)), b = base[c] || {};
    Object.keys(regs).forEach(id => {
      const s = JSON.stringify(regs[id]);
      if (b[id] !== s) cambios.push({ c, id, data: regs[id], prev: b[id] !== undefined ? JSON.parse(b[id]) : null });
    });
    Object.keys(b).forEach(id => { if (regs[id] === undefined && NUBE_COLS[c][1] !== 'single' && NUBE_COLS[c][1] !== 'counter') cambios.push({ c, id, deleted: true, prev: JSON.parse(b[id]) }); });
  });
  if (!cambios.length) return false;
  let aplicar = false;
  for (let i = 0; i < cambios.length; i += 300){
    const parte = cambios.slice(i, i + 300);
    const d = await nubeFetch('/api/pos/push', { method: 'POST', body: JSON.stringify({ changes: parte }) });
    const b2 = nubeLeerBase();
    (d.records || []).forEach(r => {
      b2[r.c] = b2[r.c] || {};
      const enviado = parte.find(x => x.c === r.c && x.id === r.id);
      if (r.deleted){ delete b2[r.c][r.id]; if (enviado && !enviado.deleted) aplicar = true; }
      else {
        b2[r.c][r.id] = JSON.stringify(r.data);
        // la base mezcló con lo de la otra PC: hay que traer el resultado
        if (!enviado || JSON.stringify(enviado.data) !== b2[r.c][r.id]) aplicar = true;
      }
    });
    nubeGuardarBase(b2);
  }
  return aplicar;
}

async function nubeTraer(){
  const desde = localStorage.getItem('canelo_pos_rev') || '0';
  const d = await nubeFetch('/api/pos/changes?since=' + encodeURIComponent(desde));
  // ¿el dueño reemplazó todos los datos con un respaldo? → se vuelve a bajar todo
  const epocaLocal = localStorage.getItem('canelo_pos_epoch');
  if (d.epoch && epocaLocal && d.epoch !== epocaLocal){
    ['canelo_pos_rev', 'canelo_pos_base', 'canelo_pos_tickets'].forEach(k => localStorage.removeItem(k));
    alert('Se cargaron datos nuevos en la nube. El sistema se va a recargar con esos datos.');
    location.replace('/sistema/?volver=1');
    throw new Error('recargando datos nuevos');
  }
  if (d.epoch && !epocaLocal) localStorage.setItem('canelo_pos_epoch', d.epoch);
  const base = nubeLeerBase(), tocadas = {};
  (d.records || []).forEach(r => {
    if (!NUBE_COLS[r.c]) return;
    base[r.c] = base[r.c] || {};
    const regs = tocadas[r.c] || nubeRegistros(r.c, nubeLeer(r.c));
    const local = regs[r.id] === undefined ? undefined : JSON.stringify(regs[r.id]);
    const pendiente = local !== base[r.c][r.id]; // esta PC lo cambió y todavía no lo mandó
    if (pendiente) return; // se mezcla en el servidor cuando se mande
    if (r.deleted){ if (regs[r.id] !== undefined){ delete regs[r.id]; tocadas[r.c] = regs; } delete base[r.c][r.id]; }
    else {
      const remoto = JSON.stringify(r.data);
      base[r.c][r.id] = remoto;
      if (local !== remoto){ regs[r.id] = r.data; tocadas[r.c] = regs; }
    }
  });
  Object.keys(tocadas).forEach(c => nubeEscribir(c, tocadas[c]));
  nubeGuardarBase(base);
  localStorage.setItem('canelo_pos_rev', String(d.rev));
  if (Object.keys(tocadas).length) nubeRefrescarPantalla(tocadas);
  if (d.more) return nubeTraer();
}

function nubeRefrescarPantalla(tocadas){
  const t = Object.keys(tocadas || {});
  const intentar = f => { try{ if (typeof f === 'function') f(); }catch(e){ console.warn('[nube]', e); } };
  intentar(() => load());
  intentar(() => renderVentas());
  intentar(() => renderEfectivoDia());
  intentar(() => renderCaja());
  intentar(() => { renderMixesGuardados(); renderMixRefs(); });
  intentar(() => renderPromos());
  intentar(() => renderOfertas());
  intentar(() => renderSponsors());
  intentar(() => renderSorteo());
  intentar(() => pintarCandados());
  if (t.indexOf('pedidos') >= 0) intentar(() => pedRecargar());
}

async function nubeCiclo(){
  if (nubeOcupada) return;
  if (nubeOcupadoEditando()){ nubeProgramar(1500); return; }
  nubeOcupada = true; nubeBadge('trabajando');
  try{
    const hayMezcla = await nubeEnviar();
    await nubeTraer();
    if (hayMezcla){
      // lo mezclado (por ejemplo el stock con ventas de la otra PC) se aplica en pantalla
      const base = nubeLeerBase(), tocadas = {};
      Object.keys(NUBE_COLS).forEach(c => {
        const regs = nubeRegistros(c, nubeLeer(c)), b = base[c] || {};
        let cambio = false;
        Object.keys(b).forEach(id => { if (JSON.stringify(regs[id]) !== b[id]){ regs[id] = JSON.parse(b[id]); cambio = true; } });
        if (cambio){ nubeEscribir(c, regs); tocadas[c] = true; }
      });
      if (Object.keys(tocadas).length) nubeRefrescarPantalla(tocadas);
    }
    nubeUltimoOk = Date.now(); nubeError = '';
    // todo quedó guardado en la nube: no hace falta el aviso "¿Salir del sitio?" de guardar el archivo
    try{ if (!window.__nubeGuardadoPendiente) hasUnsavedFileChanges = false; }catch(e){}
  }catch(err){
    nubeError = (err && err.message) ? err.message : String(err);
  }finally{
    nubeOcupada = false; nubeBadge();
  }
}

function nubeProgramar(demora){
  clearTimeout(nubeTimer);
  nubeTimer = setTimeout(nubeCiclo, demora === undefined ? 800 : demora);
}

function nubeBadge(estado){
  const b = document.getElementById('nubeBadge'); if (!b) return;
  const quien = localStorage.getItem('canelo_pos_user') || '';
  if (estado === 'trabajando'){ b.textContent = '☁️ Guardando…'; return; }
  if (nubeError){
    b.style.background = '#fdecea'; b.style.color = '#b3261e'; b.style.borderColor = '#b3261e';
    b.textContent = '⚠ Nube sin conexión: se guarda acá y se sube después';
    return;
  }
  b.style.background = '#e6f6ea'; b.style.color = '#1e7a34'; b.style.borderColor = '#1e7a34';
  b.textContent = '☁️ Nube al día ✓' + (quien ? ' · ' + quien : '');
}

// ----- Números de ticket: la nube le reserva a esta PC un tramo (no se repiten entre PC) -----
function nubeTramo(){ try{ return JSON.parse(localStorage.getItem('canelo_pos_tickets') || 'null'); }catch(e){ return null; } }
async function nubeReponerTickets(){
  const t = nubeTramo();
  if (t && t.to - t.next >= 5) return;
  try{
    const d = await nubeFetch('/api/pos/tickets', { method: 'POST', body: JSON.stringify({ size: 20 }) });
    const viejo = nubeTramo();
    // si quedaban números del tramo anterior se usan primero
    const nuevo = (viejo && viejo.next <= viejo.to) ? { next: viejo.next, to: viejo.to, luego: { from: d.from, to: d.to } } : { next: d.from, to: d.to };
    localStorage.setItem('canelo_pos_tickets', JSON.stringify(nuevo));
  }catch(e){ /* sin internet: se usa el contador local y se repone después */ }
}
function nubeSiguienteTicket(){
  let t = nubeTramo();
  if (t && t.next > t.to && t.luego){ t = { next: t.luego.from, to: t.luego.to }; }
  let numero;
  if (t && t.next <= t.to){
    numero = t.next; t.next += 1;
    localStorage.setItem('canelo_pos_tickets', JSON.stringify(t));
  } else {
    numero = (Number(ticketCounter) || 0) + 1; // sin tramo (sin internet desde el principio)
  }
  setTimeout(nubeReponerTickets, 500);
  return numero;
}

async function nubeDescargar(ruta, nombre){
  const r = await fetch(ruta, { headers: { 'Authorization': 'Bearer ' + nubeToken() }, cache: 'no-store' });
  if (!r.ok) throw new Error('Error ' + r.status);
  const blob = await r.blob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = nombre;
  document.body.appendChild(a); a.click(); a.remove();
}

async function nubeCopias(){
  try{
    const d = await nubeFetch('/api/pos/backups');
    const lista = d.backups || [];
    if (!lista.length) return alert('Todavía no hay copias guardadas. Se hace una por día a las 8:30.');
    const txt = lista.map((b, i) => (i + 1) + ') ' + new Date(b.created_at).toLocaleString('es-AR') + ' · ' + b.reason + ' · ' + b.ventas + ' ventas').join('\n');
    const r = prompt('Copias de seguridad guardadas en la nube (las últimas 30):\n\n' + txt + '\n\nEscribí el número de la que querés descargar:');
    if (!r) return;
    const elegida = lista[parseInt(r, 10) - 1];
    if (!elegida) return alert('Ese número no está en la lista.');
    await nubeDescargar('/api/pos/backups/' + elegida.id, 'lista_precios_datos_copia_' + String(elegida.created_at).slice(0, 10) + '.json');
  }catch(err){ alert('No se pudo: ' + (err && err.message ? err.message : err)); }
}

function nubeMenu(){
  const rol = localStorage.getItem('canelo_pos_role');
  const acciones = [['Actualizar ahora', () => nubeProgramar(0)]];
  if (rol === 'dueno'){
    acciones.push(['Descargar un respaldo ahora (archivo .json)', () => nubeDescargar('/api/pos/backup', 'lista_precios_datos_nube_' + new Date().toISOString().slice(0, 10) + '.json').catch(err => alert('No se pudo: ' + err.message))]);
    acciones.push(['Copias de seguridad automáticas', nubeCopias]);
    acciones.push(['Usuarios (clave de tu primo)', nubeUsuarios]);
    acciones.push(['Reemplazar los datos de la nube con un respaldo', () => {
      if (confirm('Esto REEMPLAZA todos los datos de la nube (productos, ventas, caja…) por los de un respaldo. Antes se guarda una copia de lo actual. Las otras PC se recargan solas. ¿Seguir?')) location.replace('/sistema/?reemplazar=1');
    }]);
  }
  acciones.push(['Salir de este usuario', () => {
    if (confirm('¿Salir de este usuario en esta PC? Los datos quedan guardados en la nube.')){
      ['canelo_pos_token','canelo_pos_user','canelo_pos_role'].forEach(k => localStorage.removeItem(k));
      location.replace('/sistema/');
    }
  }]);
  const r = prompt('Nube — ' + (localStorage.getItem('canelo_pos_user') || '') + '\n\n' + acciones.map((a, i) => (i + 1) + ') ' + a[0]).join('\n') + '\n\nEscribí el número:');
  if (r === null) return;
  const elegida = acciones[parseInt(r.trim(), 10) - 1];
  if (elegida) elegida[1]();
}

async function nubeUsuarios(){
  try{
    const d = await nubeFetch('/api/pos/users');
    const lista = (d.users || []).map(u => '• ' + u.username + (u.role === 'dueno' ? ' (dueño)' : ' (vendedor)')).join('\n') || '(todavía no hay)';
    const usuario = prompt('Usuarios del sistema:\n' + lista + '\n\nEscribí el usuario a crear o cambiarle la clave (por ejemplo: primo):');
    if (!usuario) return;
    const clave = prompt('Nueva clave para "' + usuario.trim() + '" (mínimo 6 caracteres):');
    if (!clave) return;
    await nubeFetch('/api/pos/users', { method: 'POST', body: JSON.stringify({ username: usuario, password: clave, role: 'vendedor' }) });
    alert('Listo: "' + usuario.trim().toLowerCase() + '" ya puede entrar en ' + location.origin + '/sistema');
  }catch(err){ alert('No se pudo: ' + (err && err.message ? err.message : err)); }
}

// Ticketera (QZ Tray) firmada con el certificado de Canelo: así se puede marcar "Remember this decision" + Allow
try{
  qzConectar = async function(){
    await qzCargarLib();
    let certificado = null;
    qz.security.setCertificatePromise(function(resolve, reject){
      if (certificado) return resolve(certificado);
      fetch('/api/pos/qz-cert', { headers: { 'Authorization': 'Bearer ' + nubeToken() }, cache: 'no-store' })
        .then(r => r.ok ? r.text() : Promise.reject(new Error('Error ' + r.status)))
        .then(t => { certificado = t; resolve(t); })
        .catch(reject);
    });
    qz.security.setSignatureAlgorithm('SHA512');
    qz.security.setSignaturePromise(function(toSign){
      return function(resolve, reject){
        fetch('/api/pos/qz-sign', { method: 'POST', headers: { 'Authorization': 'Bearer ' + nubeToken(), 'Content-Type': 'application/json' }, body: JSON.stringify({ toSign }) })
          .then(r => r.ok ? r.text() : Promise.reject(new Error('Error ' + r.status)))
          .then(resolve).catch(reject);
      };
    });
    if (!qz.websocket.isActive()) await qz.websocket.connect({ retries: 1, delay: 1 });
  };
}catch(e){ console.warn('[nube] qz', e); }

// Botón para descargar el certificado de Canelo e instalarlo en QZ Tray (una vez por PC)
(function(){
  const prueba = document.getElementById('qzPruebaBtn');
  if (!prueba || document.getElementById('qzCertBtn')) return;
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'btn-ghost'; btn.id = 'qzCertBtn';
  btn.textContent = '⬇ Certificado para QZ Tray';
  btn.title = 'Se instala una vez en QZ Tray (Advanced → Site Manager → +) para poder marcar Remember + Allow';
  btn.addEventListener('click', async () => {
    try{
      const r = await fetch('/api/pos/qz-cert', { headers: { 'Authorization': 'Bearer ' + nubeToken() }, cache: 'no-store' });
      if (!r.ok) throw new Error('Error ' + r.status);
      const blob = new Blob([await r.text()], { type: 'application/x-x509-ca-cert' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'canelo-ticketera.crt';
      document.body.appendChild(a); a.click(); a.remove();
      const m = document.getElementById('qzMsg');
      if (m) m.textContent = 'Descargado "canelo-ticketera.crt". En QZ Tray: Advanced → Site Manager → + → elegí ese archivo, aceptá y reiniciá QZ Tray.';
    }catch(err){ alert('No se pudo descargar: ' + (err && err.message ? err.message : err)); }
  });
  prueba.insertAdjacentElement('afterend', btn);
})();

(function(){
  const b = document.getElementById('nubeBadge');
  if (b) b.addEventListener('click', nubeMenu);
  nubeBadge();
  // Para que la base de datos se apague cuando nadie trabaja (cuesta por hora encendida):
  // - en horario del local: cada 10 s si alguien está usando la PC, cada 60 s si está quieta
  // - fuera de horario: si nadie toca la PC por 15 minutos, deja de consultar hasta que alguien la use
  let nubeUltimaActividad = Date.now(), nubeUltimoCicloAuto = 0;
  const marcarActividad = () => {
    const dormida = Date.now() - nubeUltimaActividad > NUBE_REPOSO;
    nubeUltimaActividad = Date.now();
    if (dormida) nubeProgramar(200); // se despierta y se pone al día
  };
  ['mousemove', 'mousedown', 'keydown', 'touchstart', 'wheel'].forEach(ev => document.addEventListener(ev, marcarActividad, { passive: true, capture: true }));
  setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    const quieta = Date.now() - nubeUltimaActividad > NUBE_REPOSO;
    if (quieta && !nubeEnHorario()) return; // fuera de horario y sin uso: la base puede dormir
    const cada = quieta ? 60000 : NUBE_INTERVALO;
    if (Date.now() - nubeUltimoCicloAuto < cada - 500) return;
    nubeUltimoCicloAuto = Date.now();
    nubeCiclo();
  }, NUBE_INTERVALO);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible'){ nubeUltimaActividad = Date.now(); nubeProgramar(200); } });
  window.addEventListener('online', () => nubeProgramar(200));
  // la sub-app de Pedidos guarda por su cuenta: se detecta en el ciclo
  nubeProgramar(1500);
  setTimeout(nubeReponerTickets, 3000);
  // guardar el sistema en esta PC para poder abrirlo aunque se corte internet
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sistema/sw.js', { scope: '/sistema/' }).catch(() => {});
})();
</script>
<!-- ===== FIN CANELO NUBE ===== -->
"""

SAVE_HOOK = "  window.__nubeGuardadoPendiente = false; try{ hasUnsavedFileChanges = false; nubeProgramar(); }catch(e){} // NO BORRAR: guarda en la nube (lo guardado acá se sube solo)\n"
SCHEDULE_HOOK = "  window.__nubeGuardadoPendiente = true; // NO BORRAR: nube\n"


def patch(src):
    s = src
    if MARK in s:
        raise SystemExit("Este archivo ya tiene la nube.")
    # 1) chequeo de sesión: primer script del <head>
    m = re.search(r"<head[^>]*>", s, flags=re.I)
    if not m:
        raise SystemExit("No encontré <head>.")
    s = s[: m.end()] + "\n" + HEAD_SCRIPT + s[m.end():]
    # 2) avisar a la nube al final de save()
    i = s.find("function save(){")
    if i < 0:
        raise SystemExit("No encontré function save().")
    depth = 0
    end = None
    for k in range(s.find("{", i), len(s)):
        if s[k] == "{":
            depth += 1
        elif s[k] == "}":
            depth -= 1
            if depth == 0:
                end = k
                break
    s = s[:end] + SAVE_HOOK + s[end:]
    # marcar cuándo hay un guardado pendiente (scheduleSave)
    j = s.find("function scheduleSave(")
    if j < 0:
        raise SystemExit("No encontré function scheduleSave().")
    k = s.find("{", j) + 1
    s = s[:k] + "\n" + SCHEDULE_HOOK + s[k:]
    # 2b) número de ticket: del tramo reservado por la nube
    viejo = "  ticketCounter += 1;\n  const numero = ticketCounter;"
    if s.count(viejo) != 1:
        raise SystemExit("No encontré dónde se numera el ticket (generarTicket).")
    s = s.replace(viejo, "  const numero = nubeSiguienteTicket(); // NO BORRAR: nube\n  ticketCounter = Math.max(Number(ticketCounter) || 0, numero);")
    # 3) sincronización antes del ÚLTIMO </body> (el del sistema principal)
    b = s.rfind("</body>")
    s = s[:b] + BODY_SCRIPT + s[b:]
    return s


if __name__ == "__main__":
    with open(sys.argv[1], encoding="utf-8") as f:
        src = f.read()
    out = patch(src)
    with open(sys.argv[2], "w", encoding="utf-8") as f:
        f.write(out)
    print("ok", len(src), "->", len(out))
