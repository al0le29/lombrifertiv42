/* Chat del asistente: la caja para escribir queda siempre abajo y visible, y los mensajes se recorren hacia arriba
   (como en WhatsApp), asi el usuario no tiene que volver a subir para escribir otra pregunta.
   Es un archivo independiente: no cambia app.js. Funciona con el asistente original y con el de la IA mientras
   la pagina tenga un contenedor de mensajes #chat (o .chat) y una caja de texto con su boton para enviar. */
(() => {
  const ENVIAR = /consultar|enviar|preguntar|mandar/i;

  /* Lo que se baja: la caja de texto con sus botones (Foto...) y el boton para enviar (Consultar) */
  function cajaDe(chat) {
    const scope = chat.parentElement;
    const input = [...scope.querySelectorAll('textarea, input:not([type]), input[type="text"], input[type="search"]')]
      .find(i => !chat.contains(i) && i.offsetParent !== null);
    if (!input) return null;
    const form = input.closest('form');
    if (form && !form.contains(chat)) return [form];                 // con <form>: se baja el formulario completo
    const fila = input.parentElement, partes = [fila];
    const esEnviar = b => b.getAttribute('type') === 'submit' || ENVIAR.test(b.textContent || b.value || '');
    if ([...fila.querySelectorAll('button, input[type="submit"]')].some(esEnviar)) return partes;
    let el = fila.parentElement;                                       // sin <form>: busca el boton de enviar cerca de la caja
    while (el && !el.contains(chat)) {
      const btn = [...el.querySelectorAll('button, input[type="submit"]')].find(b => !fila.contains(b) && esEnviar(b));
      if (btn) { partes.push(btn); break; }
      if (el === scope) break;
      el = el.parentElement;
    }
    return partes;
  }

  /* Altura del menu inferior del celular, para que la caja quede justo encima */
  function ajustar(dock) {
    const side = document.querySelector('.side');
    const abajo = side && getComputedStyle(side).position === 'fixed' ? side.offsetHeight : 0;
    document.documentElement.style.setProperty('--dock-b', abajo + 'px');
    document.documentElement.style.setProperty('--dock-h', dock.offsetHeight + 'px');
  }

  function montar() {
    if (!/^#\/asistente/.test(location.hash)) return;
    const chat = document.querySelector('#chat, .chat');
    if (!chat || chat.dataset.dock) return;
    const caja = cajaDe(chat);
    if (!caja) return;
    chat.dataset.dock = '1';
    const dock = document.createElement('div');
    dock.className = 'chat-dock';
    chat.after(dock);
    dock.append(...caja);   // se mueven los mismos elementos: sus botones siguen funcionando igual
    ajustar(dock);
    if (window.ResizeObserver) new ResizeObserver(() => ajustar(dock)).observe(dock);
    /* cada mensaje nuevo se muestra completo, justo encima de la caja */
    new MutationObserver(ms => {
      if (!ms.some(m => [...m.addedNodes].some(n => n.nodeType === 1))) return;
      requestAnimationFrame(() => {
        const ult = chat.lastElementChild; if (!ult) return;
        const libre = innerHeight - dock.offsetHeight - (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dock-b')) || 0);
        ult.scrollIntoView({ block: ult.offsetHeight > libre - 90 ? 'start' : 'end', behavior: 'smooth' });   // si es muy largo, se ve desde el inicio
      });
    }).observe(chat, { childList: true });
  }

  /* La seccion se dibuja de nuevo al cambiar de pagina: se revisa cada vez que cambia el contenido */
  let pend = false;
  new MutationObserver(() => { if (pend) return; pend = true; requestAnimationFrame(() => { pend = false; montar(); }); })
    .observe(document.body, { childList: true, subtree: true });
  addEventListener('hashchange', () => setTimeout(montar, 0));
  addEventListener('resize', () => { const d = document.querySelector('.chat-dock'); if (d) ajustar(d); });

  /* ---- Foto con Ctrl+V o arrastrandola: se pone en el mismo campo del boton "Foto",
     como si el usuario la hubiera elegido desde la carpeta ---- */
  function campoFoto() {
    if (!/^#\/asistente/.test(location.hash)) return null;
    return [...document.querySelectorAll('main input[type="file"], .chat-dock input[type="file"], input[type="file"]')]
      .find(i => !i.disabled && (!i.accept || /image/i.test(i.accept))) || null;
  }
  function ponerFoto(f) {
    const inp = campoFoto(); if (!inp) return false;
    const ext = (f.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
    const foto = new File([f], f.name && f.name !== 'image.png' ? f.name : 'foto-pegada.' + ext, { type: f.type, lastModified: Date.now() });
    const dt = new DataTransfer(); dt.items.add(foto);
    inp.files = dt.files;
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    inp.dispatchEvent(new Event('change', { bubbles: true }));   // el codigo del chat la recibe igual que con el boton
    if (typeof toast === 'function') toast('📷 Foto agregada. Escribe tu pregunta y toca la flecha para enviar.');
    return true;
  }
  const imagen = lista => [...(lista || [])].find(f => /^image\//.test(f.type));
  addEventListener('paste', e => {
    const f = imagen(e.clipboardData && e.clipboardData.files); if (!f) return;   // si es texto, se pega normal
    if (ponerFoto(f)) e.preventDefault();
  });
  addEventListener('dragover', e => { if (campoFoto() && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); document.body.classList.add('foto-drop'); } });
  addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('foto-drop'); });
  addEventListener('drop', e => {
    document.body.classList.remove('foto-drop');
    const f = imagen(e.dataTransfer && e.dataTransfer.files); if (!f || !campoFoto()) return;
    e.preventDefault(); ponerFoto(f);
  });
})();
