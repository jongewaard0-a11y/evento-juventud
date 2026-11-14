'use strict';

/**
 * Evento fin de año JUVENTUD UOCRA
 * Node.js >=22.13, sin dependencias externas.
 * Base de datos SQLite. PARA PRODUCCIÓN: el directorio DB_PATH debe ser persistente.
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const ROOT = __dirname;
const PORT = Number(process.env.PORT || '3000');
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(48).toString('hex');
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const COOKIE_SECURE = process.env.COOKIE_SECURE === '1';
const DB_PATH = path.resolve(process.env.DB_PATH || path.join(ROOT, 'data', 'evento.sqlite'));
// En producción exigimos configuración estable, conexión cifrada y acceso administrativo privado.
if (process.env.NODE_ENV === 'production') {
  if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 64) throw new Error('SESSION_SECRET debe tener por lo menos 64 caracteres en producción.');
  if (!ADMIN_PASSWORD || ADMIN_PASSWORD.length < 14) throw new Error('ADMIN_PASSWORD debe tener por lo menos 14 caracteres en producción.');
  if (!COOKIE_SECURE) throw new Error('COOKIE_SECURE=1 es obligatorio para servir por HTTPS en producción.');
}
if (!process.env.SESSION_SECRET) console.warn('AVISO: SESSION_SECRET no configurada. Las sesiones caducarán al reiniciar.');
if (!ADMIN_PASSWORD) console.warn('AVISO: ADMIN_PASSWORD no configurada. Panel administrador deshabilitado.');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 10000; PRAGMA foreign_keys = ON;');
db.exec(`CREATE TABLE IF NOT EXISTS invitaciones (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  codigo_hash TEXT NOT NULL UNIQUE,
  nombre_esperado TEXT,
  nombre TEXT,
  asiento INTEGER UNIQUE CHECK (asiento BETWEEN 1 AND 70),
  cancion TEXT,
  artista TEXT,
  enlace TEXT,
  creado_en TEXT NOT NULL DEFAULT (datetime('now')),
  confirmado_en TEXT,
  cancelado_en TEXT
);`);

const SECURITY_HEADERS = {
  'X-Content-Type-Options':'nosniff',
  'X-Frame-Options':'DENY',
  'Referrer-Policy':'no-referrer',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': "default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'",
  'Cache-Control':'no-store'
};
const attempts = new Map();
function blocked(ip, purpose, failed=false) {
  const key = `${purpose}:${ip}`;
  const now = Date.now();
  let state = attempts.get(key);
  if (!state || now - state.start > 15 * 60 * 1000) {
    state={start:now,count:0};
    attempts.set(key,state);
  }
  if (failed) state.count += 1;
  return state.count >= (purpose === 'admin' ? 12 : 30);
}
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of attempts) if (now - v.start > 15 * 60 * 1000) attempts.delete(k);
}, 60 * 60 * 1000).unref();
function getIp(req) { return req.socket.remoteAddress || 'desconocida'; }
function hashCode(code) { return crypto.createHash('sha256').update(String(code).replace(/\s/g, '').toUpperCase()).digest('hex'); }
function escapeHtml(x) { return String(x ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function normalizeName(x) { return String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g,' ').toLocaleLowerCase('es'); }
function signedCookie(payload) {
  const msg = Buffer.from(JSON.stringify({...payload, exp:Date.now() + 4*60*60*1000})).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(msg).digest('base64url');
  return `${msg}.${sig}`;
}
function decodeCookie(req) {
  const entry = String(req.headers.cookie || '').split(';').map(x=>x.trim()).find(x=>x.startsWith('uocra_session='));
  if (!entry) return null;
  const token = entry.slice('uocra_session='.length);
  const [msg,sig] = token.split('.');
  if (!msg || !sig) return null;
  const expected = crypto.createHmac('sha256',SESSION_SECRET).update(msg).digest('base64url');
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a,b)) return null;
  try { const data = JSON.parse(Buffer.from(msg,'base64url').toString()); return data.exp > Date.now() ? data : null; } catch { return null; }
}
function cookieHeader(value,maxAge) { return `uocra_session=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${COOKIE_SECURE ? '; Secure' : ''}`; }
function csrf(session) { return crypto.createHmac('sha256', SESSION_SECRET).update(`csrf:${JSON.stringify(session)}`).digest('hex'); }
function goodCsrf(session, form) { const a=Buffer.from(String(form.csrf||'')); const b=Buffer.from(csrf(session)); return a.length===b.length && crypto.timingSafeEqual(a,b); }
function send(res,status,body,headers={}) { res.writeHead(status, {...SECURITY_HEADERS, 'Content-Type':'text/html; charset=utf-8', ...headers}); res.end(body); }
function sendJson(res,status,value) { send(res,status,JSON.stringify(value),{'Content-Type':'application/json; charset=utf-8'}); }
function redirect(res,to,headers={}) { res.writeHead(303,{...SECURITY_HEADERS, Location:to,...headers});res.end(); }
function formParse(body) { return Object.fromEntries(new URLSearchParams(body)); }
function readBody(req) {
  return new Promise((resolve,reject) => {
    let body='';
    req.on('data', chunk => {body+=chunk; if (body.length>30000) {reject(new Error('Formulario demasiado largo')); req.destroy();}});
    req.on('end', () => resolve(formParse(body)));
    req.on('error',reject);
  });
}
function layout(title,body,options={}) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#071323"><title>${escapeHtml(title)} · Juventud UOCRA</title><link rel="icon" href="/logo.png" type="image/png"><link rel="stylesheet" href="/app.css"></head>
  <body><div class="ambient ambient-a"></div><div class="ambient ambient-b"></div><main class="site ${options.wide?'wide':''}">${body}</main><footer class="site-footer">JUVENTUD UOCRA · BAHÍA BLANCA</footer>${options.script?'<script defer src="/app.js"></script>':''}</body></html>`;
}
function logoSmall() {return `<div class="brand"><img src="/logo.png" alt="Logo Juventud UOCRA Bahía Blanca"><div><span>JUVENTUD UOCRA</span><small>BAHÍA BLANCA</small></div></div>`;}
function errorNote(t) { return t ? `<div role="alert" class="notice warning">${escapeHtml(t)}</div>` : ''; }
function field(label,name,type='text',extra='') {return `<label class="field"><span>${escapeHtml(label)}</span><input name="${escapeHtml(name)}" type="${type}" ${extra}></label>`;}
function guest(req) {
  const session=decodeCookie(req);
  if (!session || session.role!=='guest' || !Number.isInteger(session.id)) return null;
  const row=db.prepare('SELECT * FROM invitaciones WHERE id=?').get(session.id);
  if (!row || row.confirmado_en) return null;
  return {session,row};
}
function requireGuest(req,res,step=0) {
  const g=guest(req);
  if (!g) {redirect(res,'/'); return null;}
  if (step>=1 && !g.session.normas) {redirect(res,'/bienvenida');return null;}
  if (step>=2 && !g.session.nombre) {redirect(res,'/identificacion');return null;}
  return g;
}
function requireAdmin(req,res) {
  const session=decodeCookie(req);
  if (!session || session.role!=='admin') {redirect(res,'/admin/ingresar');return null;}
  return session;
}
function guestHome(error='') {return layout('Acceso exclusivo',`
  <section class="entry"><div class="entry-hero"><img class="hero-logo" src="/logo.png" alt="Logo de Juventud UOCRA"></div>
  <div class="entry-content"><div class="eyebrow">INVITACIÓN PRIVADA</div><h1>Evento fin de año <em>JUVENTUD UOCRA</em></h1><p>Un encuentro para celebrar juntos. Ingresá con tu clave personal para confirmar tu lugar.</p>
  ${errorNote(error)}<form action="/acceso" method="post" class="stack"><label class="field"><span>Tu clave individual</span><input name="codigo" placeholder="JU-XXXX-XXXX-XXXX" maxlength="32" autocomplete="off" autocapitalize="characters" required autofocus></label><button class="button primary" type="submit">Ingresar con mi clave <span aria-hidden="true">→</span></button></form>
  <div class="muted-foot"><span class="dot"></span> Acceso exclusivo para invitados · 70 asientos</div><a class="admin-access" href="/admin/ingresar">Acceso para administradores</a></div></section>`);}
function welcomePage(session,error='') {
 return layout('Bienvenida y normas',`${logoSmall()}<div class="eyebrow top-gap">BIENVENIDOS</div><h1>Un año más, <em>juntos.</em></h1><p class="lead">Estas invitado al evento de fin de año, gracias por siempre acompañarnos y ser parte de esta familia</p>
 <section class="panel rules"><div class="eyebrow">NORMAS DEL EVENTO</div><h2>Un encuentro para disfrutar con respeto.</h2><div class="rule"><span class="rule-no">01</span><p>Prohibido el alcohol y las drogas durante el evento.</p></div><div class="rule"><span class="rule-no">02</span><p>Somos una familia, por lo tanto no se permite la violencia ni las agresiones.</p></div><div class="rule"><span class="rule-no">03</span><p>Disfruten del evento, esta hecho por y para ustedes.</p></div></section>
 ${errorNote(error)}<form action="/normas" method="post" class="stack"><input type="hidden" name="csrf" value="${csrf(session)}"><label class="checkline"><input type="checkbox" name="acepto" value="si" required><span>Leí las normas y me comprometo a respetarlas.</span></label><button class="button primary" type="submit">Aceptar y continuar <span aria-hidden="true">→</span></button></form>`);
}
function namePage(session,row,error='') {
 const prefilled=row.nombre_esperado ? `value="${escapeHtml(row.nombre_esperado)}"` : '';
 return layout('Tus datos',`${logoSmall()}<div class="step">PASO 1 DE 3</div><h1>¿Cómo te <em>llamás?</em></h1><p class="lead">Escribí tu nombre y apellido. Los demás invitados podrán ver el nombre en el asiento que elijas.</p>
 ${row.nombre_esperado?'<div class="notice">Esta clave está asociada a una invitación nominativa. Escribí el nombre indicado en la invitación.</div>':''}
 ${errorNote(error)}<section class="panel narrow"><form action="/identificacion" method="post" class="stack"><input type="hidden" name="csrf" value="${csrf(session)}">${field('Nombre y apellido','nombre','text',`${prefilled} minlength="3" maxlength="80" autocomplete="name" required`)}<button class="button primary" type="submit">Continuar al salón <span aria-hidden="true">→</span></button></form></section>`);
}
function seatsPage(session,error='') {
 return layout('Elegí tu asiento',`${logoSmall()}<div class="step">PASOS 2 Y 3 DE 3</div><div class="intro-row"><div><h1>Elegí dónde <em>sentarte.</em></h1><p class="lead small-lead">Tocá una silla para elegirla. Podés ver quién se sienta en los 70 lugares antes de confirmar.</p></div><div class="who-pill"><span>INVITADO/A</span><strong>${escapeHtml(session.nombre)}</strong></div></div>
 <section class="event-details" aria-label="Fecha y lugar del evento"><div class="eyebrow">FECHA Y LUGAR</div><p>El evento se realizará el <strong>18 de diciembre</strong> en <strong>Rincón 555</strong>.</p></section>
 ${errorNote(error)}<div class="legend"><span><i class="legend-dot free"></i> Libre</span><span><i class="legend-dot busy"></i> Ocupado</span><span><i class="legend-dot mine"></i> Mi elección</span></div>
 <div class="booking-layout"><section class="table-zone" aria-label="Selección gráfica de mesas"><div class="mobile-table-heading"><strong>Elegí tu mesa</strong><span>Deslizá para ver las 7 mesas</span></div><div class="table-switcher" id="table-switcher" role="group" aria-label="Elegir mesa"></div><div class="tables-grid" id="tables" aria-label="Plano de mesas y sillas"></div><p class="seat-detail" id="seat-detail" role="status" aria-live="polite">Tocá una silla para ver quién está sentado o para reservar tu lugar.</p><details class="panel list-panel" id="roster-details" open><summary class="roster-toggle"><span>Ver los nombres de los 70 asientos</span><span class="tiny" id="seat-count">Cargando...</span></summary><p class="muted">Consultá todos los nombres y lugares antes de confirmar tu reserva.</p><div id="seat-names"></div></details></section>
 <aside class="booking-sidebar"><form action="/confirmar" method="post" id="booking-form" class="panel form-panel"><input type="hidden" name="csrf" value="${csrf(session)}"><input type="hidden" name="asiento" id="selected-seat" value=""><div class="eyebrow">TU RESERVA</div><h2>Confirmá tu lugar</h2><p class="selected-summary" id="selection-label" aria-live="polite">Todavía no elegiste un asiento.</p><div class="divider"></div><div class="eyebrow">TU TEMA PARA EL DJ</div><p class="muted">Elegí una canción que te gustaría escuchar en el evento. Es obligatorio y no podrás cambiarla después.</p>
 ${field('Nombre de la canción *','cancion','text','required maxlength="120" placeholder="Ej.: Tu canción favorita"')}
 ${field('Artista o banda *','artista','text','required maxlength="120" placeholder="Ej.: Nombre del artista"')}
 ${field('Enlace de Spotify o YouTube (opcional)','enlace','url','maxlength="350" placeholder="https://..."')}
 <label class="checkline mini"><input type="checkbox" name="confirmo" value="si" required><span>Confirmo que los datos, el asiento y la canción son definitivos.</span></label>
 <button class="button primary full" type="submit" id="confirm-button" disabled>Confirmar mi asistencia <span aria-hidden="true">✓</span></button>
 <p class="security-note">Una vez confirmada tu asistencia, tu clave quedará inhabilitada y no podrás volver a ingresar.</p></form></aside></div>`,{wide:true,script:true});
}
function thanksPage(name,seat,song,artist) {
 const mesa=Math.ceil(seat/10);
 return layout('Asistencia confirmada',`${logoSmall()}<section class="success panel"><div class="success-icon">✓</div><div class="eyebrow">¡CONFIRMACIÓN RECIBIDA!</div><h1>¡Gracias por confirmar <em>asistencia!</em></h1><p class="lead">${escapeHtml(name)}, tu lugar quedó reservado. Te esperamos el <strong>18 de diciembre en Rincón 555</strong>.</p><div class="success-stats"><div><span>Tu mesa</span><strong>${mesa}</strong></div><div><span>Tu asiento</span><strong>${seat}</strong></div></div><div class="song-confirm"><span>Tema solicitado al DJ</span><strong>${escapeHtml(song)}</strong><small>${escapeHtml(artist)}</small></div><p class="muted">Tu clave ya fue utilizada y no permite volver a entrar. Guardá esta pantalla si querés recordar tu asiento. La canción quedó registrada como pedido para el DJ.</p></section>`);
}
function loginAdmin(error='') {
 return layout('Administración',`${logoSmall()}<section class="panel narrow"><div class="eyebrow">ÁREA PRIVADA</div><h1>Panel de <em>organización</em></h1>${errorNote(error)}<form class="stack" method="post" action="/admin/ingresar">${field('Contraseña de administrador','password','password','autocomplete="current-password" required')}<button class="button primary" type="submit">Entrar al panel</button></form></section>`);
}
function adminPage(session,feedback='') {
 const counts=db.prepare(`SELECT
 COUNT(*) AS total,
 SUM(CASE WHEN confirmado_en IS NOT NULL AND cancelado_en IS NULL THEN 1 ELSE 0 END) AS confirmados,
 SUM(CASE WHEN confirmado_en IS NULL THEN 1 ELSE 0 END) AS pendientes,
 SUM(CASE WHEN cancelado_en IS NOT NULL THEN 1 ELSE 0 END) AS cancelados
 FROM invitaciones`).get();
 const guests=db.prepare('SELECT id,nombre_esperado,nombre,asiento,cancion,artista,confirmado_en,cancelado_en FROM invitaciones WHERE confirmado_en IS NOT NULL ORDER BY cancelado_en ASC, asiento ASC').all();
 const rows=guests.map(g=>`<tr><td>${escapeHtml(g.nombre||g.nombre_esperado||'')}</td><td>${g.asiento||'—'}</td><td>${g.asiento?Math.ceil(g.asiento/10):'—'}</td><td>${escapeHtml(g.cancion||'—')}</td><td>${escapeHtml(g.artista||'—')}</td><td>${g.cancelado_en?'Cancelado':'Confirmado'}</td><td>${g.cancelado_en?'—':`<details><summary>Gestionar</summary><form method="post" action="/admin/mover" class="tiny-form"><input type="hidden" name="csrf" value="${csrf(session)}"><input type="hidden" name="id" value="${g.id}"><label>Nuevo asiento <input aria-label="Nuevo asiento" name="asiento" type="number" min="1" max="70" required></label><button type="submit">Mover</button></form><form method="post" action="/admin/cancelar" data-confirm="¿Cancelar esta reserva y liberar el asiento?"><input type="hidden" name="csrf" value="${csrf(session)}"><input type="hidden" name="id" value="${g.id}"><button class="danger" type="submit">Cancelar reserva</button></form></details>`}</td></tr>`).join('');
 return layout('Panel de administrador',`${logoSmall()}<div class="intro-row"><div><div class="step">GESTIÓN PRIVADA</div><h1>Panel del <em>evento</em></h1><p class="muted">Supervisá cuántas personas confirmaron, sus mesas y los pedidos musicales.</p></div><div class="admin-actions"><a class="button secondary small" href="/admin">Actualizar confirmaciones</a><form method="post" action="/admin/salir"><input type="hidden" name="csrf" value="${csrf(session)}"><button class="button secondary small" type="submit">Cerrar sesión</button></form></div></div>${errorNote(feedback)}
 <div class="stats-grid"><div class="stat"><span>Asientos confirmados</span><strong>${counts.confirmados||0} / 70</strong></div><div class="stat"><span>Asientos libres</span><strong>${70-(counts.confirmados||0)}</strong></div><div class="stat"><span>Claves sin usar</span><strong>${counts.pendientes||0}</strong></div><div class="stat"><span>Reservas canceladas</span><strong>${counts.cancelados||0}</strong></div></div>
 <section class="panel admin-progress" aria-label="Avance de confirmaciones"><div class="between"><h2>Avance de asistencias</h2><strong>${Math.round(100*(counts.confirmados||0)/70)}% confirmado</strong></div><div class="progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="70" aria-valuenow="${counts.confirmados||0}" aria-label="Asientos confirmados"><div class="progress-fill" style="width:${(counts.confirmados||0)/70*100}%"></div></div><p class="muted">${counts.confirmados||0} personas confirmadas de 70 asientos. Actualizá el panel para ver los últimos ingresos.</p><div class="table-progress">${Array.from({length:7},(_,i)=>{const n=db.prepare('SELECT COUNT(*) AS n FROM invitaciones WHERE asiento BETWEEN ? AND ? AND cancelado_en IS NULL').get(i*10+1,i*10+10).n;return `<div class="table-progress-item"><span>Mesa ${i+1}</span><b>${n}/10</b><div class="mini-track"><div style="width:${n*10}%"></div></div></div>`;}).join('')}</div></section>
 <section class="panel admin-generation"><div><h2>Generar claves individuales</h2><p class="muted">Podés pegar una lista de invitados (un nombre por línea) para crear códigos nominativos; o indicar una cantidad sin nombres. El archivo CSV se descarga una única vez. Máximo 70 invitaciones activas.</p></div><form method="post" action="/admin/generar" class="stack"><input type="hidden" name="csrf" value="${csrf(session)}"><label class="field"><span>Nombres de invitados (opcional; uno por línea)</span><textarea name="nombres" rows="5" placeholder="María Pérez&#10;Juan Gómez&#10;..."></textarea></label>${field('Cantidad de códigos (solo si no cargaste nombres)','cantidad','number','min="1" max="70" value="10"')}<button class="button primary" type="submit">Generar y descargar claves (CSV)</button></form></section>
 <section class="panel admin-table"><div class="between"><h2>Asistentes y canciones</h2><a href="/admin/exportar" class="button secondary small">Exportar lista CSV</a></div><div class="table-scroll"><table><thead><tr><th>Nombre</th><th>Asiento</th><th>Mesa</th><th>Canción</th><th>Artista</th><th>Estado</th><th>Acción</th></tr></thead><tbody>${rows||'<tr><td colspan="7">Todavía no hay confirmaciones.</td></tr>'}</tbody></table></div></section>`,{wide:true,script:true});
}
function rowsCSV(arr) {
 return '\ufeff'+arr.map(row=>row.map(value=>{const cell=String(value??'');const safe=/^[\s]*[=+@\-\t\r]/.test(cell)?'\''+cell:cell;return `"${safe.replace(/"/g,'""')}"`}).join(',')).join('\r\n')+'\r\n';
}
function csvResponse(res,filename,content) {res.writeHead(200,{...SECURITY_HEADERS,'Content-Type':'text/csv; charset=utf-8','Content-Disposition':`attachment; filename="${filename}"`});res.end(content);}
function freshCode() {
 const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
 const groups=Array.from({length:3},()=>Array.from({length:4},()=>alphabet[crypto.randomInt(alphabet.length)]).join(''));
 return 'JU-'+groups.join('-');
}
function badRequest(res,message) { send(res,400,layout('Aviso',`${logoSmall()}<section class="panel narrow">${errorNote(message)}<a class="button secondary" href="/">Volver al inicio</a></section>`)); }
function renderConflict(res,message) {send(res,409,layout('Asiento no disponible',`${logoSmall()}<section class="panel narrow"><h1>Ese asiento ya está <em>ocupado.</em></h1>${errorNote(message)}<p>Podés volver al plano y elegir otra silla disponible.</p><a class="button primary" href="/asientos">Ver asientos disponibles</a></section>`));}

async function route(req,res) {
 const url = new URL(req.url, 'http://localhost');
 const pathname=url.pathname;
 const method=req.method;
 if (method==='GET' && pathname==='/healthz') {
  try { db.prepare('SELECT 1 AS ok').get(); sendJson(res,200,{ok:true}); }
  catch { sendJson(res,503,{ok:false}); }
  return;
 }
 if (method==='GET' && (pathname==='/logo.png' || pathname==='/app.css' || pathname==='/app.js')) {
  const name={'/logo.png':'logo.png','/app.css':'app.css','/app.js':'app.js'}[pathname];
  const file=path.join(ROOT,'public',name);
  res.writeHead(200,{...SECURITY_HEADERS,'Content-Type':name.endsWith('.png')?'image/png':name.endsWith('.css')?'text/css; charset=utf-8':'application/javascript; charset=utf-8', 'Cache-Control':'public, max-age=3600'});
  fs.createReadStream(file).pipe(res);return;
 }
 if (method==='GET' && pathname==='/') {const g=guest(req); if (g) {redirect(res,'/bienvenida');return;}send(res,200,guestHome(url.searchParams.has('usada')?'Esa clave ya fue utilizada o no es válida.':''));return;}
 if (method==='POST' && pathname==='/acceso') {
  if (blocked(getIp(req),'guest')) {send(res,429,guestHome('Demasiados intentos. Probá de nuevo en 15 minutos.'));return;}
  const form=await readBody(req); const code=String(form.codigo||'');
  if (!/^JU-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/i.test(code.replace(/\s/g,''))) {blocked(getIp(req),'guest',true);send(res,400,guestHome('Clave incorrecta o ya utilizada.'));return;}
  const row=db.prepare('SELECT id FROM invitaciones WHERE codigo_hash=? AND confirmado_en IS NULL').get(hashCode(code));
  if (!row) {blocked(getIp(req),'guest',true);send(res,403,guestHome('Clave incorrecta o ya utilizada.'));return;}
  const session=signedCookie({role:'guest',id:row.id,normas:false});
  redirect(res,'/bienvenida',{'Set-Cookie':cookieHeader(session,4*60*60)});return;
 }
 if (method==='GET' && pathname==='/bienvenida') {const g=requireGuest(req,res);if (!g)return;send(res,200,welcomePage(g.session));return;}
 if (method==='POST' && pathname==='/normas') {
  const g=requireGuest(req,res);if (!g)return;
  const form=await readBody(req);
  if (!goodCsrf(g.session,form) || form.acepto!=='si') {send(res,400,welcomePage(g.session,'Tenés que aceptar las normas para continuar.'));return;}
  const session=signedCookie({role:'guest',id:g.row.id,normas:true});
  redirect(res,'/identificacion',{'Set-Cookie':cookieHeader(session,4*60*60)});return;
 }
 if (method==='GET' && pathname==='/identificacion') {const g=requireGuest(req,res,1);if(!g)return;send(res,200,namePage(g.session,g.row));return;}
 if (method==='POST' && pathname==='/identificacion') {
  const g=requireGuest(req,res,1);if(!g)return;
  const form=await readBody(req);const name=String(form.nombre||'').trim().replace(/\s+/g,' ');
  if (!goodCsrf(g.session,form) || name.length<3 || name.length>80 || (g.row.nombre_esperado && normalizeName(name)!==normalizeName(g.row.nombre_esperado))) {
   send(res,400,namePage(g.session,g.row,'Revisá tu nombre y apellido. En invitaciones nominativas debe coincidir con el registrado.'));return;
  }
  const session=signedCookie({role:'guest',id:g.row.id,normas:true,nombre:name});
  redirect(res,'/asientos',{'Set-Cookie':cookieHeader(session,4*60*60)});return;
 }
 if (method==='GET' && pathname==='/asientos') {const g=requireGuest(req,res,2);if(!g)return;send(res,200,seatsPage(g.session));return;}
 if (method==='GET' && pathname==='/api/asientos') {
  const g=requireGuest(req,res,2);if(!g)return;
  const taken=db.prepare('SELECT asiento,nombre FROM invitaciones WHERE asiento IS NOT NULL AND cancelado_en IS NULL').all();
  sendJson(res,200,{asientos:taken,libres:70-taken.length});return;
 }
 if (method==='POST' && pathname==='/confirmar') {
  const g=requireGuest(req,res,2);if(!g)return;
  const form=await readBody(req);
  const seat=Number(form.asiento), song=String(form.cancion||'').trim(), artist=String(form.artista||'').trim(), link=String(form.enlace||'').trim();
  if (!goodCsrf(g.session,form) || form.confirmo!=='si' || !Number.isInteger(seat) || seat<1 || seat>70 || !song || song.length>120 || !artist || artist.length>120 || link.length>350 || (link && !/^https:\/\//i.test(link))) {send(res,400,seatsPage(g.session,'Elegí un asiento y completá el nombre de la canción y el artista.'));return;}
  try {
   db.exec('BEGIN IMMEDIATE');
   const row=db.prepare('SELECT confirmado_en FROM invitaciones WHERE id=?').get(g.row.id);
   if (!row || row.confirmado_en) {db.exec('ROLLBACK');redirect(res,'/?usada=1',{'Set-Cookie':cookieHeader('',0)});return;}
   if (db.prepare('SELECT 1 FROM invitaciones WHERE asiento=? AND cancelado_en IS NULL').get(seat)) {db.exec('ROLLBACK');renderConflict(res,'Otra persona acaba de reservar este asiento.');return;}
   const updated=db.prepare('UPDATE invitaciones SET nombre=?, asiento=?, cancion=?, artista=?, enlace=?, confirmado_en=datetime(\'now\') WHERE id=? AND confirmado_en IS NULL').run(g.session.nombre,seat,song,artist,link,g.row.id);
   if (updated.changes!==1) {db.exec('ROLLBACK');renderConflict(res,'La clave ya fue utilizada.');return;}
   db.exec('COMMIT');
  } catch(e) {try{db.exec('ROLLBACK');}catch{};console.error('Error al confirmar:',e.message);renderConflict(res,'No fue posible completar la reserva. Verificá que el asiento siga disponible.');return;}
  send(res,200,thanksPage(g.session.nombre,seat,song,artist),{'Set-Cookie':cookieHeader('',0)});return;
 }
 if (method==='GET' && pathname==='/admin/ingresar') {send(res,200,loginAdmin());return;}
 if (method==='POST' && pathname==='/admin/ingresar') {
  if (!ADMIN_PASSWORD) {send(res,503,loginAdmin('El administrador todavía no configuró la contraseña en el servidor.'));return;}
  if (blocked(getIp(req),'admin')) {send(res,429,loginAdmin('Demasiados intentos. Intentá más tarde.'));return;}
  const form=await readBody(req);const a=Buffer.from(String(form.password||''));const b=Buffer.from(ADMIN_PASSWORD);
  if (a.length!==b.length || !crypto.timingSafeEqual(a,b)) {blocked(getIp(req),'admin',true);send(res,403,loginAdmin('Contraseña incorrecta.'));return;}
  const session=signedCookie({role:'admin'});
  redirect(res,'/admin',{'Set-Cookie':cookieHeader(session,4*60*60)});return;
 }
 if (method==='GET' && pathname==='/admin') {const admin=requireAdmin(req,res);if(!admin)return;send(res,200,adminPage(admin,url.searchParams.get('aviso')||''));return;}
 if (method==='POST' && pathname==='/admin/salir') {const admin=requireAdmin(req,res);if(!admin)return;const form=await readBody(req);if(!goodCsrf(admin,form))return badRequest(res,'Operación no permitida.');redirect(res,'/',{'Set-Cookie':cookieHeader('',0)});return;}
 if (method==='POST' && pathname==='/admin/generar') {
  const admin=requireAdmin(req,res);if(!admin)return;const form=await readBody(req);if(!goodCsrf(admin,form))return badRequest(res,'Operación no permitida.');
  const names=String(form.nombres||'').split(/\r?\n/).map(x=>x.trim().replace(/\s+/g,' ')).filter(Boolean);
  const n=names.length || Number(form.cantidad);
  if (!Number.isInteger(n) || n<1 || n>70 || names.some(x=>x.length>80)) return badRequest(res,'Cantidad o nombres inválidos.');
  const result=[];
  try {
   db.exec('BEGIN IMMEDIATE');
   const active=db.prepare('SELECT COUNT(*) AS total FROM invitaciones WHERE cancelado_en IS NULL').get().total;
   if (n+active>70) {db.exec('ROLLBACK');return badRequest(res,`Solo podés generar ${70-active} claves adicionales. Las 70 plazas tienen un máximo de 70 invitaciones activas.`);}
   for (let i=0;i<n;i++) {
    let code;let hash;
    do {code=freshCode();hash=hashCode(code);} while (db.prepare('SELECT 1 FROM invitaciones WHERE codigo_hash=?').get(hash));
    db.prepare('INSERT INTO invitaciones (codigo_hash,nombre_esperado) VALUES (?,?)').run(hash,names.length?names[i]:null);
    result.push([i+1,names.length?names[i]:'',code]);
   }
   db.exec('COMMIT');
  } catch (e) {try{db.exec('ROLLBACK')}catch{};console.error(e);return badRequest(res,'No se pudieron generar los códigos.');}
  return csvResponse(res,'claves_individuales_juventud_uocra.csv',rowsCSV([['Número','Invitado','Código personal'],...result]));
 }
 if (method==='GET' && pathname==='/admin/exportar') {
  const admin=requireAdmin(req,res);if(!admin)return;
  const rows=db.prepare('SELECT nombre,asiento,cancion,artista,enlace,confirmado_en,cancelado_en FROM invitaciones WHERE confirmado_en IS NOT NULL ORDER BY asiento').all().map(x=>[x.nombre,x.asiento||'',x.asiento?Math.ceil(x.asiento/10):'',x.cancion,x.artista,x.enlace,x.confirmado_en,x.cancelado_en?'CANCELADA':'CONFIRMADA']);
  return csvResponse(res,'asistentes_y_canciones_uocra.csv',rowsCSV([['Nombre','Asiento','Mesa','Canción','Artista','Enlace','Confirmación','Estado'],...rows]));
 }
 if (method==='POST' && pathname==='/admin/mover') {
  const admin=requireAdmin(req,res);if(!admin)return;const form=await readBody(req);if(!goodCsrf(admin,form))return badRequest(res,'Operación no permitida.');
  const id=Number(form.id), seat=Number(form.asiento);
  if (!Number.isInteger(id)|| !Number.isInteger(seat)||seat<1||seat>70)return badRequest(res,'Asiento inválido.');
  try{db.exec('BEGIN IMMEDIATE');const target=db.prepare('SELECT id FROM invitaciones WHERE asiento=? AND cancelado_en IS NULL').get(seat);if(target){db.exec('ROLLBACK');return redirect(res,'/admin?aviso=El%20asiento%20elegido%20ya%20est%C3%A1%20ocupado');}const up=db.prepare('UPDATE invitaciones SET asiento=? WHERE id=? AND confirmado_en IS NOT NULL AND cancelado_en IS NULL').run(seat,id);db.exec('COMMIT');if(!up.changes)return redirect(res,'/admin?aviso=Reserva%20no%20encontrada');}catch(e){try{db.exec('ROLLBACK')}catch{};console.error(e);return redirect(res,'/admin?aviso=No%20se%20pudo%20mover%20el%20asiento');}
  return redirect(res,'/admin?aviso=Asiento%20actualizado');
 }
 if (method==='POST' && pathname==='/admin/cancelar') {
  const admin=requireAdmin(req,res);if(!admin)return;const form=await readBody(req);if(!goodCsrf(admin,form))return badRequest(res,'Operación no permitida.');
  const id=Number(form.id);if (!Number.isInteger(id))return badRequest(res,'Reserva inválida.');
  db.prepare("UPDATE invitaciones SET asiento=NULL, cancelado_en=datetime('now') WHERE id=? AND confirmado_en IS NOT NULL AND cancelado_en IS NULL").run(id);
  return redirect(res,'/admin?aviso=Reserva%20cancelada%20y%20asiento%20liberado');
 }
 send(res,404,layout('No encontrada',`${logoSmall()}<section class="panel narrow"><h1>Página no encontrada</h1><a href="/" class="button secondary">Volver al inicio</a></section>`));
}
const server=http.createServer((req,res)=>{route(req,res).catch(err=>{console.error(err);if(!res.headersSent)send(res,500,layout('Error',`${logoSmall()}<section class="panel narrow">Ocurrió un problema. Volvé a intentar.</section>`));else res.end();});});
server.listen(PORT,'0.0.0.0',()=>console.log(`Evento UOCRA funcionando en http://localhost:${PORT}`));
