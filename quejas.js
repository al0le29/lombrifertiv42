/* Quejas y sugerencias.
   - Cliente: seccion "Quejas" (abajo de Mis compras): envia una queja (opcionalmente sobre un pedido) y ve la respuesta.
   - Administrador: seccion "Quejas": ve todas, filtra por estado, las marca "en revision" y las responde.
   Modo servidor: GET/POST /quejas y PATCH /quejas/:id (ver API.quejas en api.js), se ven desde cualquier dispositivo.
   Modo local (demostracion): se guardan en el navegador (lf_quejas).
   Ademas, en modo servidor, el administrador recibe avisos de pedidos nuevos, cancelaciones y quejas nuevas
   aunque hayan ocurrido en otro dispositivo (la pagina revisa el servidor cada minuto). */
(function () {
  const QK = 'lf_quejas';
  const J = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || d); } catch (e) { return JSON.parse(d); } };
  const S = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const ETQ = { nueva: 'Nueva', 'en revisión': 'En revisión', resuelta: 'Resuelta' };
  const norm = e => { const t = String(e || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim(); return t === 'en revision' ? 'en revisión' : t === 'resuelta' ? 'resuelta' : 'nueva'; };
  const fecha = iso => iso ? new Date(iso).toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
  const tagQ = e => `<span class="tag qj-${norm(e) === 'en revisión' ? 'rev' : norm(e)}">${ETQ[norm(e)]}</span>`;
  const err = (m, s = 400) => { const e = new Error(m); e.status = s; return e; };

  /* ---------- Datos: mismas reglas que el servidor ---------- */
  function validar(d) {
    const a = String(d.asunto || '').trim(), m = String(d.mensaje || '').trim();
    if (a.length < 3 || a.length > 120) throw err('El asunto debe tener entre 3 y 120 caracteres.');
    if (m.length < 10 || m.length > 2000) throw err('El mensaje debe tener entre 10 y 2000 caracteres.');
    return { asunto: a, mensaje: m, pedido: String(d.pedido || '').trim() || null };
  }
  const local = {
    lista() {
      const l = J(QK, '[]').map(q => ({ ...q, estado: norm(q.estado) }));
      return (isClient ? l.filter(q => q.cliente && q.cliente.email === user.email) : l);
    },
    crear(d) {
      const v = validar(d), l = J(QK, '[]'), hora = Date.now() - 3600e3;
      if (l.filter(q => q.cliente && q.cliente.email === user.email && Date.parse(q.fecha) > hora).length >= 5) throw err('Ya enviaste 5 quejas en la última hora. Espera un momento antes de enviar otra.', 429);
      const y = new Date().getFullYear(), n = l.filter(q => (q.num || '').startsWith('QJ-' + y)).length + 1;
      const q = { id: 'Q' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), num: `QJ-${y}-${String(n).padStart(4, '0')}`, fecha: new Date().toISOString(), cliente: { id: user.email, nombre: user.name, email: user.email }, ...v, estado: 'nueva', respuesta: null, fechaRespuesta: null };
      S(QK, [q, ...l]);
      notify('admin', `📣 Nueva queja ${q.num} de ${user.name}: "${q.asunto}".`);
      return q;
    },
    responder(id, d) {
      const l = J(QK, '[]'), q = l.find(x => x.id === id); if (!q) throw err('No encontramos esa queja.', 404);
      if (d.respuesta !== undefined) {
        const r = String(d.respuesta || '').trim();
        if (!r) throw err('Escribe una respuesta.');
        if (r.length > 2000) throw err('La respuesta puede tener hasta 2000 caracteres.');
        q.respuesta = r; q.fechaRespuesta = new Date().toISOString(); if (!d.estado) q.estado = 'resuelta';
      }
      if (d.estado) q.estado = norm(d.estado);
      S(QK, l);
      return { ...q, estado: norm(q.estado) };
    },
  };
  const lista = async () => (API.online ? await API.quejas.lista() : local.lista())
    .map(q => ({ ...q, estado: norm(q.estado) })).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
  const crear = d => API.online ? API.quejas.crear(validar(d)) : local.crear(d);
  const responder = (id, d) => API.online ? API.quejas.responder(id, d) : local.responder(id, d);

  /* ---------- Pintar una queja ---------- */
  function item(q, admin) {
    const cli = q.cliente ? `${esc(q.cliente.nombre || '')}${q.cliente.email ? ` <small class="mut">· ${esc(q.cliente.email)}</small>` : ''}` : 'Cliente';
    const resp = q.respuesta ? `<div class="qj-resp"><b>Respuesta de Lombriferti</b>${q.fechaRespuesta ? ` <small class="mut">· ${fecha(q.fechaRespuesta)}</small>` : ''}<p>${esc(q.respuesta)}</p></div>` : '';
    const acciones = !admin || q.estado === 'resuelta' ? '' : `
      <form class="qj-form" data-q="${esc(q.id)}" novalidate>
        <label>Respuesta para el cliente<textarea rows="3" maxlength="2000" placeholder="Escribe la solución o lo que harán para resolverlo"></textarea></label>
        <p class="msg" role="alert"></p>
        <div class="actions">${q.estado === 'nueva' ? `<button type="button" class="btn ghost sm" data-rev="${esc(q.id)}">Marcar en revisión</button>` : ''}<button class="btn sm">Responder y resolver</button></div>
      </form>`;
    return `<div class="panel qj" id="q-${esc(q.id)}">
      <div class="qj-head"><span><b>Queja ${esc(q.num || '')}</b> <small class="mut">· ${fecha(q.fecha)}</small></span>${tagQ(q.estado)}</div>
      ${admin ? `<div class="qj-cli">${cli}</div>` : ''}
      <h3>${esc(q.asunto)}</h3>
      ${q.pedido ? `<small class="mut">Sobre el pedido ${esc(q.pedido)}</small>` : ''}
      <p class="qj-msg">${esc(q.mensaje)}</p>
      ${resp || (admin ? '' : '<small class="mut">Aún sin respuesta. Te avisaremos cuando te respondamos.</small>')}
      ${acciones}
    </div>`;
  }
  const cargando = '<div class="panel empty"><p>Cargando quejas…</p></div>';
  const fallo = e => `<div class="panel empty">⚠️<p>${esc(e.message || 'No se pudieron cargar las quejas.')}</p><button class="btn sm" type="button" id="qjRetry">Reintentar</button></div>`;

  /* Pedidos del cliente para elegir en la queja (con servidor, GET /pedidos ya regresa solo los suyos) */
  const misPedidos = () => (API.online ? orders() : orders().filter(o => o.email === user.email)).slice().sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));

  /* ---------- Vistas ---------- */
  window.quejasViews = {
    quejas: () => isClient
      ? `<h1>Quejas</h1><p class="sub">¿Algo salió mal con tu pedido o tienes una sugerencia? Escríbenos y te responderemos aquí.</p>
        <form class="panel qj-new" id="qjNew" novalidate style="max-width:720px">
          <h2>Nueva queja</h2>
          <label>Asunto<input id="qjA" maxlength="120" placeholder="Por ejemplo: el costal llegó roto"></label>
          ${misPedidos().length ? `<label>¿Es sobre un pedido? <small class="mut">(opcional)</small><select id="qjP"><option value="ninguno">No es sobre un pedido</option>${misPedidos().map(o => `<option value="${esc(o.num || o.id)}">Pedido ${esc(o.num || o.id)} · ${fmt(o.fecha)}</option>`).join('')}</select></label>` : ''}
          <label>Mensaje<textarea id="qjM" rows="4" maxlength="2000" placeholder="Cuéntanos qué pasó con el mayor detalle posible"></textarea><small class="mut" id="qjC">0 / 2000</small></label>
          <p class="msg" id="qjMsg" role="alert"></p>
          <div class="actions"><button class="btn" id="qjSend">Enviar queja</button></div>
        </form>
        <h2>Mis quejas</h2><div id="qjList">${cargando}</div>`
      : `<h1>Quejas</h1><p class="sub">Quejas y sugerencias de los clientes. Respóndelas para que les llegue la solución.</p>
        <div class="bar" id="qjF">${[['', 'Todas'], ['nueva', 'Nuevas'], ['en revisión', 'En revisión'], ['resuelta', 'Resueltas']].map(([v, t], i) => `<button type="button" class="pill${i ? '' : ' on'}" data-f="${v}">${t} <span class="qj-n" data-n="${v}"></span></button>`).join('')}</div>
        <div id="qjList">${cargando}</div>`,
  };

  window.quejasHooks = {
    async quejas() {
      let filtro = '', todas = [];
      const box = () => document.getElementById('qjList');
      const pintar = () => {
        const b = box(); if (!b) return;
        const l = filtro ? todas.filter(q => q.estado === filtro) : todas;
        document.querySelectorAll('#qjF .qj-n').forEach(s => { const n = s.dataset.n ? todas.filter(q => q.estado === s.dataset.n).length : todas.length; s.textContent = n ? '(' + n + ')' : ''; });
        b.innerHTML = l.length ? l.map(q => item(q, !isClient)).join('')
          : `<div class="panel empty">📣<p>${isClient ? 'No has enviado quejas.' : filtro ? 'No hay quejas en este estado.' : 'Todavía no hay quejas.'}</p></div>`;
      };
      const cargar = async () => {
        const b = box(); if (!b) return;
        try { todas = await lista(); pintar(); }
        catch (e) { b.innerHTML = fallo(e); const r = document.getElementById('qjRetry'); if (r) r.onclick = () => { b.innerHTML = cargando; cargar(); }; }
      };

      if (isClient) {
        const f = document.getElementById('qjNew'), m = document.getElementById('qjM'), msg = document.getElementById('qjMsg'), send = document.getElementById('qjSend');
        m.oninput = () => { document.getElementById('qjC').textContent = m.value.length + ' / 2000'; };
        f.onsubmit = async e => {
          e.preventDefault(); msg.textContent = '';
          send.disabled = true; send.textContent = 'Enviando…';
          try {
            const q = await crear({ asunto: document.getElementById('qjA').value, mensaje: m.value, pedido: (document.getElementById('qjP') || {}).value === 'ninguno' ? '' : (document.getElementById('qjP') || {}).value });
            route();   // se dibuja de nuevo: formulario limpio (tambien la lista de pedidos) y la queja en la lista
            const d = modal(`<div class="modal-ic">📣</div><h2 id="mdt">Queja enviada</h2><p>Tu folio es <b>${esc(q.num || '')}</b>. Te responderemos lo antes posible y verás la respuesta aquí mismo.</p><div class="actions"><button class="btn" type="button" data-ok>Entendido</button></div>`);
            d.el.querySelector('[data-ok]').onclick = () => d.close(); d.el.querySelector('[data-ok]').focus();
          } catch (x) { msg.textContent = x.message; }
          finally { send.disabled = false; send.textContent = 'Enviar queja'; }
        };
      } else {
        document.getElementById('qjF').onclick = e => {
          const c = e.target.closest('[data-f]'); if (!c) return;
          filtro = c.dataset.f;
          document.querySelectorAll('#qjF .pill').forEach(x => x.classList.toggle('on', x === c));
          pintar();
        };
        box().addEventListener('click', async e => {
          const b = e.target.closest('[data-rev]'); if (!b) return;
          b.disabled = true;
          try { await responder(b.dataset.rev, { estado: 'en revisión' }); toast('Queja marcada en revisión'); await cargar(); }
          catch (x) { b.disabled = false; toast(x.message); }
        });
        box().addEventListener('submit', async e => {
          const f = e.target.closest('.qj-form'); if (!f) return;
          e.preventDefault();
          const t = f.querySelector('textarea'), msg = f.querySelector('.msg'), btn = f.querySelector('button:not([type=button])');
          msg.textContent = '';
          if (!t.value.trim()) return msg.textContent = 'Escribe una respuesta para el cliente.';
          btn.disabled = true;
          try {
            const q = await responder(f.dataset.q, { respuesta: t.value.trim() });
            const cli = q.cliente && q.cliente.email;
            if (cli && !API.online) notify(cli, `📣 Respondimos tu queja ${q.num}: "${q.asunto}". Revísala en Quejas.`);
            toast('Respuesta enviada'); await cargar();
          } catch (x) { msg.textContent = x.message; btn.disabled = false; }
        });
      }
      cargar();
    },
  };

  /* ---------- Avisos entre dispositivos (modo servidor) ----------
     Las notificaciones viven en cada navegador, asi que lo que pasaba en otro dispositivo no avisaba.
     Cada minuto se revisan los pedidos y las quejas del servidor y se avisa de lo nuevo:
     - administrador: pedidos nuevos, cancelaciones y quejas nuevas;
     - cliente: cambios de estado de sus pedidos y respuestas a sus quejas. */
  const ETP = { pendiente: 'pendiente', preparando: 'en preparación', enviado: 'enviado', entregado: 'entregado', cancelado: 'cancelado' };
  async function revisar() {
    if (!API.online || guest || !user || !user.email) return;
    const K = 'lf_visto_' + user.email, antes = J(K, 'null'), para = isClient ? user.email : 'admin';
    let ps, qs;
    try { ps = await API.pedidos.listar(); } catch (e) { return; }
    try { qs = (await API.quejas.lista()) || []; } catch (e) { qs = null; }   // si el servidor aun no tiene quejas, solo pedidos
    const ahora = {
      p: Object.fromEntries(ps.map(o => [o.id, o.estado])),
      q: qs ? Object.fromEntries(qs.map(q => [String(q.id), q.respuesta ? 1 : 0])) : (antes && antes.q) || {},
    };
    if (antes) {
      let n = 0;
      const av = t => { notify(para, t); n++; };
      ps.forEach(o => {
        const num = '#' + (o.num || o.id), viejo = antes.p[o.id];
        if (isClient) { if (viejo && viejo !== o.estado) av(o.estado === 'cancelado' ? `❌ Tu pedido ${num} fue cancelado.` : `📦 Tu pedido ${num} ahora está: ${ETP[o.estado] || o.estado}.`); }
        else if (viejo === undefined) { if (o.email) av(`🛒 Nuevo pedido ${num} de ${o.name || o.email} (${money(o.total)}).`); }
        else if (o.estado === 'cancelado' && viejo !== 'cancelado') av(`❌ Se canceló el pedido ${num} de ${o.name || o.email}.`);
      });
      if (qs) qs.forEach(q => {
        const id = String(q.id);
        if (isClient) { if (q.respuesta && antes.q[id] !== 1) av(`📣 Respondimos tu queja ${q.num || ''}: "${q.asunto}". Revísala en Quejas.`); }
        else if (!(id in antes.q)) av(`📣 Nueva queja ${q.num || ''} de ${(q.cliente && q.cliente.nombre) || 'un cliente'}: "${q.asunto}".`);
      });
      if (n) {
        badge(); toast(n === 1 ? '🔔 Tienes una notificación nueva' : `🔔 Tienes ${n} notificaciones nuevas`);
        if (/^#\/(notificaciones|pedidos|compras)\b/.test(location.hash)) route();
      }
    }
    S(K, ahora);
  }
  addEventListener('load', () => {
    if (!API.online) return;
    setTimeout(revisar, 2500);
    setInterval(revisar, 60000);
    addEventListener('focus', revisar);
  });
})();
