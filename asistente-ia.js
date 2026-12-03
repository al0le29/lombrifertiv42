/* Asistente con IA (Miguel Angel): conecta el chat del Asistente con la IA a traves de nuestro servidor.
   Es un archivo independiente: NO cambia app.js. Se carga despues de app.js y chat.js.
     Pagina  ->  POST /api/asistente  ->  servidor  ->  IA
   - Barra de chat como en otras apps de IA: boton "+" con el menu de herramientas (Camara y Fotos) y flecha para enviar.
     (Pegar o arrastrar una imagen ya lo resuelve chat.js: pone la foto en el campo de "Fotos".)
   - Conversaciones guardadas: lista a la izquierda (como un chat normal) con "Nueva conversacion", para abrir
     una anterior o borrarla. En el celular es una barra lateral que se abre con el boton de menu (☰) de la barra superior.
     Se guardan en este navegador, por cuenta (solo texto, hasta 30 conversaciones).
   - Se mandan a la IA los ultimos 12 mensajes de la conversacion abierta (la foto solo va donde se subio).
   - Si la IA no responde (o la pagina esta en modo local), usa las reglas de plantas de siempre (asistente.buscar).
   Si app.js se reemplaza por una version nueva, este archivo sigue funcionando mientras exista el formulario #aForm y el contenedor #chat. */
(() => {
  const MAX_MSG = 40, MAX_CHATS = 30;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = s => esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/(^|[^*\w])\*(?!\s)([^*\n]+?)\*(?![*\w])/g, '$1<i>$2</i>')
    .replace(/\n/g, '<br>');
  const estado = new WeakMap();   // por cada chat dibujado: conversacion abierta y foto pendiente
  const st = chat => { let s = estado.get(chat); if (!s) estado.set(chat, s = { hist: [], foto: null, act: null }); return s; };
  const base = () => String((window.LF_CONFIG || {}).apiUrl || '').trim().replace(/\/+$/, '');
  const svg = d => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICON = {
    mas: svg('<path d="M12 5v14M5 12h14"/>'),
    enviar: svg('<path d="M12 19V5M5 12l7-7 7 7"/>'),
    camara: svg('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>'),
    fotos: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>'),
    menu: svg('<path d="M4 7h16M4 12h16M4 17h16"/>'),
    cerrar: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  };

  /* ---------- Conversaciones guardadas en el navegador (una lista por cuenta) ---------- */
  const correo = () => { try { const s = JSON.parse(localStorage.getItem('lf_session') || 'null'); return (s && s.email) || 'anon'; } catch { return 'anon'; } };
  const K1 = () => 'lf_asistente_' + correo(), K2 = () => 'lf_asistente2_' + correo();
  const limpiarMsgs = l => (Array.isArray(l) ? l : []).filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string')
    .slice(-MAX_MSG).map(m => ({ role: m.role, text: m.text, foto: m.foto ? 1 : undefined }));
  function leer() {
    try {
      const j = JSON.parse(localStorage.getItem(K2()) || 'null');
      if (j && Array.isArray(j.chats)) return { act: j.act || null, chats: j.chats.filter(c => c && c.id).map(c => ({ id: String(c.id), t: String(c.t || 'Conversación'), f: c.f || 0, msgs: limpiarMsgs(c.msgs) })).slice(0, MAX_CHATS) };
    } catch { }
    // la version anterior guardaba una sola conversacion: se conserva como la primera de la lista
    try {
      const v = limpiarMsgs(JSON.parse(localStorage.getItem(K1()) || '[]'));
      if (v.length) return { act: null, chats: [{ id: 'c0', t: titulo(v), f: Date.now(), msgs: v }] };
    } catch { }
    return { act: null, chats: [] };
  }
  const escribir = d => { try { localStorage.setItem(K2(), JSON.stringify(d)); } catch { } };
  const titulo = msgs => {
    const u = msgs.find(m => m.role === 'user'); let t = (u ? u.text : 'Conversación').replace(/\s+/g, ' ').trim();
    if (/^Mira la foto de mi planta/.test(t)) t = '📷 Foto de mi planta';
    return t.length > 38 ? t.slice(0, 36) + '…' : t;
  };

  const say = (chat, html, me) => {
    const d = document.createElement('div'); d.className = 'bub' + (me ? ' me' : ''); d.dataset.h = '1'; d.innerHTML = html; chat.append(d); return d;
  };
  const mostrar = d => requestAnimationFrame(() => d.scrollIntoView({ block: d.offsetHeight > innerHeight * 0.55 ? 'start' : 'end', behavior: 'smooth' }));
  const pintar = (chat, m) => say(chat, m.role === 'user' ? esc(m.text) + (m.foto ? '<br><small>📷 foto adjunta</small>' : '') : fmt(m.text), m.role === 'user');
  const vaciar = chat => chat.querySelectorAll('.bub[data-h]').forEach(d => d.remove());

  /* Reduce la foto a ~1500 px (JPG) para que pese poco; devuelve base64 sin el prefijo data:image/... */
  const reducir = file => new Promise((ok, mal) => {
    const img = new Image(), u = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, 1500 / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
      ok(c.toDataURL('image/jpeg', 0.8).split(',')[1]);
    };
    img.onerror = () => { URL.revokeObjectURL(u); mal(new Error('imagen')); };
    img.src = u;
  });

  /* Respaldo: las reglas de plantas de app.js (si existen) */
  const reglas = texto => {
    try {
      const p = asistente.buscar(texto);
      return p ? asistente.respuesta(p) : null;
    } catch { return null; }
  };
  const enlazarCatalogo = d => {
    const b = d.querySelector('[data-cat]');
    if (b) b.onclick = () => { try { cat.tipo = b.dataset.cat; cat.kg = b.dataset.kg || 'all'; cat.q = ''; cat.disp = true; } catch { } location.hash = '#/tienda'; };
  };

  /* ---------- Lista de conversaciones (a la izquierda) ---------- */
  function estilos() {
    if (document.getElementById('ah-css')) return;
    const s = document.createElement('style'); s.id = 'ah-css';
    s.textContent = `.ah-wrap{display:grid;grid-template-columns:230px minmax(0,1fr);gap:18px;align-items:start}
.ah-col{min-width:0}
.ah-list{position:sticky;top:84px;background:var(--card);border:1px solid var(--line);border-radius:var(--r,12px);padding:12px;max-height:calc(100vh - 110px);overflow:auto}
.ah-dh{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 0 8px}
.ah-h{font-weight:700;margin:0}
.ah-new{width:100%;margin-bottom:8px}
.ah-item{display:flex;align-items:center;gap:6px;border-radius:8px;padding:7px 8px;cursor:pointer}
.ah-item:hover,.ah-item.on{background:var(--gl)}
.ah-item .t{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:14px}
.ah-item .x{border:0;background:none;color:var(--mut);cursor:pointer;font-size:14px;padding:2px 4px;border-radius:6px}
.ah-item .x:hover{color:var(--ink)}
.ah-vacio{color:var(--mut);font-size:13px;margin:6px 2px}
.ah-todo{border:0;background:none;color:var(--mut);cursor:pointer;font-size:12px;margin-top:8px;padding:2px;text-decoration:underline}
header.top .ah-burger{margin-right:auto;width:40px;height:40px}
.ah-burger,.ah-x,.ah-back{display:none}
.ah-burger,.ah-x{border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:12px;width:42px;height:42px;place-items:center;cursor:pointer;flex:none;padding:0}
.ah-x{border:0;width:36px;height:36px;border-radius:50%;background:none}
@media(max-width:900px){
.ah-wrap{display:block}
.ah-burger,.ah-x{display:inline-grid}
.ah-list{position:fixed;top:0;left:0;bottom:0;z-index:210;width:min(84vw,320px);max-height:none;border-radius:0 18px 18px 0;border-left:0;padding:16px 12px calc(16px + env(safe-area-inset-bottom));overflow:auto;overscroll-behavior:contain;transform:translateX(-105%);transition:transform .25s ease;box-shadow:6px 0 24px rgba(0,0,0,.25)}
.ah-list.open{transform:none}
.ah-back{display:block;position:fixed;inset:0;z-index:209;background:rgba(0,0,0,.45);opacity:0;pointer-events:none;transition:opacity .25s}
.ah-back.open{opacity:1;pointer-events:auto}
html.ah-lock,html.ah-lock body{overflow:hidden}}
@media(max-width:760px){header.top .ah-burger{margin-right:0}}
@media(max-width:440px){header.top:has(.ah-burger) .mlogo .wm{display:none}}
@media(prefers-reduced-motion:reduce){.ah-list,.ah-back{transition:none}}
/* Barra de chat: + (herramientas) | pregunta | flecha */
form.ah-comp{position:relative;display:flex;flex-wrap:wrap;align-items:center;gap:4px;margin:0;background:var(--card);border:1px solid var(--line);border-radius:26px;padding:5px}
form.ah-comp:focus-within{border-color:var(--g)}
form.ah-comp #aQ{flex:1;min-width:0;margin:0;border:0;background:transparent;box-shadow:none;outline:none;padding:10px 6px;font-size:16px;color:var(--ink)}
.ah-plus,.ah-send{width:40px;height:40px;border-radius:50%;border:0;display:grid;place-items:center;cursor:pointer;flex:none;padding:0}
.ah-plus{background:transparent;color:var(--ink)}
.ah-plus:hover,.ah-plus[aria-expanded="true"]{background:var(--gl)}
.ah-plus svg{transition:transform .2s}.ah-plus[aria-expanded="true"] svg{transform:rotate(45deg)}
/* Flecha: gris mientras no hay nada que enviar; al escribir se llena de verde desde el centro */
.ah-send{position:relative;overflow:hidden;background:var(--chip);color:var(--mut);transition:color .2s,transform .15s}
.ah-send::before{content:"";position:absolute;inset:0;border-radius:50%;background:var(--g);transform:scale(0);transition:transform .28s cubic-bezier(.2,.9,.3,1.25)}
.ah-send svg{position:relative;z-index:1;transition:transform .28s}
.ah-send:not(:disabled){color:#fff}
.ah-send:not(:disabled)::before{transform:scale(1)}
.ah-send:not(:disabled) svg{transform:translateY(-1px)}
.ah-send:not(:disabled):active{transform:scale(.9)}
.ah-send:disabled{cursor:default}
@media(prefers-reduced-motion:reduce){.ah-send,.ah-send::before,.ah-send svg{transition:none}}
.ah-menu{position:absolute;left:4px;bottom:calc(100% + 8px);z-index:20;min-width:200px;background:var(--card);border:1px solid var(--line);border-radius:18px;padding:6px;box-shadow:0 12px 32px rgba(0,0,0,.25)}
.ah-menu[hidden]{display:none}
.ah-menu button{display:flex;align-items:center;gap:12px;width:100%;border:0;background:none;color:var(--ink);font:inherit;font-size:15px;padding:8px 10px;border-radius:12px;cursor:pointer;text-align:left}
.ah-menu button:hover,.ah-menu button:focus-visible{background:var(--gl)}
.ah-mi{width:36px;height:36px;border-radius:50%;background:var(--gl);display:grid;place-items:center}
.ah-chip{flex-basis:100%;display:flex;align-items:center;gap:8px;padding:4px 8px 2px;font-size:13px;color:var(--mut)}
.ah-chip[hidden]{display:none}
.ah-chip img{width:44px;height:44px;object-fit:cover;border-radius:10px;border:1px solid var(--line)}
.ah-chip button{border:0;background:var(--line);color:var(--ink);width:24px;height:24px;border-radius:50%;cursor:pointer;display:grid;place-items:center;padding:0}`;
    document.head.append(s);
  }

  /* Pinta la lista y deja listas las acciones; "ui" guarda los elementos de la lista de esta pantalla */
  function pintarLista(chat, ui) {
    const d = leer(), s = st(chat);
    ui.tog.setAttribute('aria-label', 'Conversaciones (' + d.chats.length + ')'); ui.tog.title = 'Conversaciones (' + d.chats.length + ')';
    ui.items.replaceChildren();
    if (!d.chats.length) { const p = document.createElement('p'); p.className = 'ah-vacio'; p.textContent = 'Aún no hay conversaciones guardadas.'; ui.items.append(p); }
    d.chats.forEach(c => {
      const it = document.createElement('div'); it.className = 'ah-item' + (c.id === s.act ? ' on' : ''); it.title = c.t;
      const t = document.createElement('span'); t.className = 't'; t.textContent = c.t;
      const x = document.createElement('button'); x.type = 'button'; x.className = 'x'; x.title = 'Borrar esta conversación'; x.setAttribute('aria-label', 'Borrar conversación'); x.textContent = '🗑';
      it.append(t, x);
      it.onclick = e => {
        if (e.target === x) {
          const n = leer(); n.chats = n.chats.filter(z => z.id !== c.id); if (n.act === c.id) n.act = null; escribir(n);
          if (s.act === c.id) { s.act = null; s.hist = []; vaciar(chat); }
          return pintarLista(chat, ui);
        }
        s.act = c.id; s.hist = c.msgs.map(m => ({ ...m })); vaciar(chat); s.hist.forEach(m => pintar(chat, m));
        const n = leer(); n.act = c.id; escribir(n); pintarLista(chat, ui); ui.cerrar();
        requestAnimationFrame(() => chat.lastElementChild && chat.lastElementChild.scrollIntoView({ block: 'end' }));
      };
      ui.items.append(it);
    });
    ui.todo.style.display = d.chats.length ? '' : 'none';
  }

  /* Guarda la conversacion abierta (la crea si es nueva) y la sube al inicio de la lista */
  function guardar(chat, s) {
    const d = leer(), msgs = limpiarMsgs(s.hist);
    if (!msgs.length) return;
    if (!s.act) s.act = 'c' + Date.now().toString(36);
    const ant = d.chats.find(c => c.id === s.act);
    const c = { id: s.act, t: ant ? ant.t : titulo(msgs), f: Date.now(), msgs };
    d.chats = [c, ...d.chats.filter(z => z.id !== s.act)].slice(0, MAX_CHATS); d.act = s.act; escribir(d);
    if (s.ui) pintarLista(chat, s.ui);
  }

  async function preguntar(chat, form, texto) {
    const s = st(chat), msg = { role: 'user', text: texto }, conFoto = !!s.foto;
    if (conFoto) { msg.imageBase64 = s.foto; msg.foto = true; }
    s.foto = null; actualizarFoto(form);
    mostrar(say(chat, esc(texto) + (conFoto ? '<br><small>📷 foto adjunta</small>' : ''), true));
    s.hist.push(msg);
    const espera = say(chat, 'Pensando… 🌱 <small>(la primera respuesta puede tardar hasta un minuto)</small>');
    mostrar(espera);
    const sinIA = () => {
      delete msg.imageBase64;
      const r = reglas(texto);
      if (r) {
        espera.innerHTML = r; enlazarCatalogo(espera);
        s.hist.push({ role: 'assistant', text: espera.innerText || espera.textContent }); guardar(chat, s);
      } else {
        s.hist.pop();
        espera.innerHTML = 'Ahora mismo no puedo consultar a la IA. Elige una de las plantas de arriba o inténtalo en un momento.';
      }
      mostrar(espera);
    };
    const url = base();
    if (!url) return sinIA();
    try {
      const mensajes = s.hist.slice(-12).map(m => m.imageBase64 ? { role: m.role, text: m.text, imageBase64: m.imageBase64 } : { role: m.role, text: m.text });
      const r = await fetch(url + '/asistente', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: mensajes }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.reply) {
        if (j.reply) { s.hist.pop(); espera.innerHTML = fmt(j.reply); mostrar(espera); return; }   // error de la IA: se muestra su mensaje
        return sinIA();
      }
      delete msg.imageBase64;   // la foto ya se envio; no se reenvia en los mensajes siguientes ni se guarda
      s.hist.push({ role: 'assistant', text: j.reply });
      guardar(chat, s);
      espera.innerHTML = fmt(j.reply); mostrar(espera);
    } catch { sinIA(); }
  }

  function actualizarFoto(form) {
    const chat = document.querySelector('#chat'), chip = form.querySelector('.ah-chip');
    if (!chat || !chip) return;
    const f = st(chat).foto;
    chip.hidden = !f;
    const img = chip.querySelector('img'); if (f && img) img.src = 'data:image/jpeg;base64,' + f;
    const env = form.querySelector('.ah-send'), q = form.querySelector('#aQ');
    if (env) env.disabled = !f && !(q && q.value.trim());
  }

  /* Anade los botones Foto y Camara y la lista de conversaciones cada vez que la seccion se dibuja */
  function montar() {
    if (!/^#\/asistente/.test(location.hash)) return;
    const form = document.querySelector('#aForm'), chat = document.querySelector('#chat');
    if (!form || !chat || form.dataset.ia) return;
    form.dataset.ia = '1';
    const enviar = form.querySelector('button:not([type]), button[type="submit"]'), q = form.querySelector('#aQ');
    form.classList.add('ah-comp');
    /* "+" con el menu de herramientas (Camara y Fotos), como en otras apps de IA */
    const mas = document.createElement('button'); mas.type = 'button'; mas.className = 'ah-plus'; mas.id = 'aMas';
    mas.title = 'Adjuntar foto'; mas.setAttribute('aria-label', 'Adjuntar foto'); mas.setAttribute('aria-haspopup', 'menu'); mas.setAttribute('aria-expanded', 'false'); mas.innerHTML = ICON.mas;
    const menu = document.createElement('div'); menu.className = 'ah-menu'; menu.hidden = true; menu.setAttribute('role', 'menu');
    const opcion = (ico, t) => { const x = document.createElement('button'); x.type = 'button'; x.setAttribute('role', 'menuitem'); x.innerHTML = `<span class="ah-mi">${ico}</span>${t}`; return x; };
    const c = opcion(ICON.camara, 'Cámara'), b = opcion(ICON.fotos, 'Fotos');
    menu.append(c, b);
    const f = document.createElement('input'); f.type = 'file'; f.accept = 'image/*'; f.hidden = true;
    const g = document.createElement('input'); g.type = 'file'; g.accept = 'image/*'; g.setAttribute('capture', 'environment'); g.hidden = true;   // en el celular abre la camara trasera
    const chip = document.createElement('div'); chip.className = 'ah-chip'; chip.hidden = true;
    chip.innerHTML = `<img alt="Foto adjunta"><span>Foto lista para enviar</span><button type="button" aria-label="Quitar foto" title="Quitar foto">${ICON.cerrar}</button>`;
    form.prepend(chip);
    (q || form.firstChild).before(mas, menu);
    form.append(f, g);
    if (enviar) { enviar.className = 'ah-send'; enviar.title = 'Enviar'; enviar.setAttribute('aria-label', 'Enviar'); enviar.innerHTML = ICON.enviar; enviar.disabled = true; }
    if (q) { q.placeholder = 'Pregunta lo que quieras…'; q.addEventListener('input', () => actualizarFoto(form)); }
    const abrirMenu = si => { menu.hidden = !si; mas.setAttribute('aria-expanded', si ? 'true' : 'false'); };
    mas.onclick = () => abrirMenu(menu.hidden);
    document.addEventListener('click', e => { if (!menu.hidden && !menu.contains(e.target) && !mas.contains(e.target)) abrirMenu(false); });
    form.addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) { abrirMenu(false); mas.focus(); } });
    const leerFoto = async inp => {
      const file = inp.files[0]; inp.value = ''; if (!file) return;
      try { st(chat).foto = await reducir(file); actualizarFoto(form); if (q) q.focus(); }
      catch { mostrar(say(chat, 'No pude leer esa foto. Prueba con otra imagen (JPG o PNG).')); }
    };
    c.onclick = () => { abrirMenu(false); g.click(); };
    b.onclick = () => { abrirMenu(false); f.click(); };
    chip.querySelector('button').onclick = () => { st(chat).foto = null; actualizarFoto(form); };
    f.onchange = () => leerFoto(f);
    g.onchange = () => leerFoto(g);

    /* Lista de conversaciones: se envuelve el contenido de la pagina en dos columnas (lista | asistente) */
    estilos();
    const s = st(chat), vista = chat.parentElement;
    const wrap = document.createElement('div'); wrap.className = 'ah-wrap';
    const col = document.createElement('div'); col.className = 'ah-col';
    const lista = document.createElement('aside'); lista.className = 'ah-list'; lista.setAttribute('aria-label', 'Conversaciones guardadas');
    const fondo = document.createElement('div'); fondo.className = 'ah-back';
    const tog = document.createElement('button'); tog.type = 'button'; tog.className = 'ah-burger'; tog.innerHTML = ICON.menu;   // abre la barra lateral (celular)
    const dh = document.createElement('div'); dh.className = 'ah-dh';
    const h = document.createElement('div'); h.className = 'ah-h'; h.textContent = 'Conversaciones';
    const x = document.createElement('button'); x.type = 'button'; x.className = 'ah-x'; x.setAttribute('aria-label', 'Cerrar'); x.innerHTML = ICON.cerrar;
    dh.append(h, x);
    const nueva = document.createElement('button'); nueva.type = 'button'; nueva.className = 'pill ah-new'; nueva.id = 'aNueva'; nueva.textContent = '➕ Nueva conversación';
    const items = document.createElement('div');
    const todo = document.createElement('button'); todo.type = 'button'; todo.className = 'ah-todo'; todo.textContent = 'Borrar todo el historial';
    lista.append(dh, nueva, items, todo);
    const abrir = () => { lista.classList.add('open'); fondo.classList.add('open'); document.documentElement.classList.add('ah-lock'); x.focus(); };
    const cerrar = () => { lista.classList.remove('open'); fondo.classList.remove('open'); document.documentElement.classList.remove('ah-lock'); };
    tog.onclick = abrir; x.onclick = cerrar; fondo.onclick = cerrar;
    lista.addEventListener('keydown', e => { if (e.key === 'Escape') { cerrar(); tog.focus(); } });
    let x0 = null;   // deslizar hacia la izquierda la cierra
    lista.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
    lista.addEventListener('touchend', e => { if (x0 !== null && e.changedTouches[0].clientX - x0 < -60) cerrar(); x0 = null; });
    addEventListener('hashchange', cerrar);
    const ui = s.ui = { lista, tog, items, todo, cerrar };
    nueva.onclick = () => {
      s.act = null; s.hist = []; s.foto = null; actualizarFoto(form); vaciar(chat);
      const n = leer(); n.act = null; escribir(n); pintarLista(chat, ui); cerrar();
      if (q) q.focus();
    };
    todo.onclick = () => { try { localStorage.removeItem(K2()); localStorage.removeItem(K1()); } catch { } s.act = null; s.hist = []; vaciar(chat); pintarLista(chat, ui); };
    [...vista.childNodes].forEach(n => col.append(n));
    wrap.append(lista, fondo, col); vista.append(wrap);
    /* El boton de menu (☰) va en la barra superior, que en el celular siempre esta visible: asi la lista se abre
       sin tener que subir hasta arriba, como en otras apps de chat */
    document.querySelectorAll('header.top .ah-burger').forEach(z => z.remove());
    const barra = document.querySelector('header.top');
    if (barra) barra.prepend(tog); else col.prepend(tog);

    /* se reabre la conversacion que estaba abierta */
    const d = leer(), ab = d.chats.find(z => z.id === d.act);
    if (ab) { s.act = ab.id; s.hist = ab.msgs.map(m => ({ ...m })); s.hist.forEach(m => pintar(chat, m)); requestAnimationFrame(() => chat.lastElementChild && chat.lastElementChild.scrollIntoView({ block: 'end' })); }
    pintarLista(chat, ui);

    document.querySelectorAll('p.mut').forEach(p => {
      if (/no analiza fotos/i.test(p.textContent)) p.textContent = 'Escribe tu pregunta o adjunta una foto de tu planta y la IA te responde. Las recomendaciones son orientativas.';
    });
  }

  /* Envio del formulario: se atiende aqui, antes que el asistente de reglas */
  document.addEventListener('submit', e => {
    const form = e.target;
    if (!form || form.id !== 'aForm' || !form.dataset.ia) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const chat = document.querySelector('#chat'), inp = form.querySelector('input:not([type]), input[type="text"]');
    if (!chat || !inp) return;
    let t = inp.value.trim();
    if (!t && st(chat).foto) t = 'Mira la foto de mi planta: ¿qué le pasa y qué abono me recomiendas?';
    if (!t) return;
    inp.value = '';
    preguntar(chat, form, t); actualizarFoto(form);
  }, true);

  addEventListener('hashchange', () => {   // al salir del asistente se quita el boton de la barra superior
    if (!/^#\/asistente/.test(location.hash)) document.querySelectorAll('header.top .ah-burger').forEach(z => z.remove());
  });

  let pend = false;
  new MutationObserver(() => { if (pend) return; pend = true; requestAnimationFrame(() => { pend = false; montar(); }); })
    .observe(document.body, { childList: true, subtree: true });
  addEventListener('hashchange', () => setTimeout(montar, 0));
  montar();
})();
