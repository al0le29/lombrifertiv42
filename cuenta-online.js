/* Cambiar contraseña desde Perfil cuando la pagina esta conectada al servidor (POST /api/auth/cambiar-password).
   Es un archivo independiente: NO cambia app.js. En modo demostracion (sin servidor) sigue funcionando el formulario original. */
(() => {
  const base = () => String((window.LF_CONFIG || {}).apiUrl || '').trim().replace(/\/+$/, '');
  const sesion = () => { try { return JSON.parse(localStorage.getItem('lf_session') || 'null'); } catch (e) { return null; } };

  document.addEventListener('submit', async (e) => {
    const f = e.target;
    if (!f || f.id !== 'pw' || !base()) return;       // sin servidor: lo atiende app.js
    e.preventDefault(); e.stopImmediatePropagation();
    const m = document.querySelector('#pwmsg'), cur = document.querySelector('#pw0').value, nw = document.querySelector('#pw1').value, cf = document.querySelector('#pw2').value;
    const msg = (t, ok) => { m.className = ok ? 'msg good' : 'msg'; m.textContent = t; };
    msg('');
    if (!cur) return msg('Escribe tu contraseña actual.');
    if (nw.length < 6) return msg('La nueva contraseña debe tener al menos 6 caracteres.');
    if (nw !== cf) return msg('La confirmación no coincide con la nueva contraseña.');
    if (nw === cur) return msg('La nueva contraseña debe ser distinta de la actual.');
    const s = sesion();
    const btn = f.querySelector('button'); if (btn) btn.disabled = true;
    try {
      const r = await fetch(base() + '/auth/cambiar-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(s && s.token ? { Authorization: 'Bearer ' + s.token } : {}) },
        body: JSON.stringify({ actual: cur, nueva: nw }),
      });
      if (r.status === 204) { f.reset(); return msg('Contraseña actualizada.', true); }
      if (r.status === 401) return msg('Tu sesión venció. Vuelve a iniciar sesión.');
      const d = await r.json().catch(() => ({}));
      msg(d.error || 'No se pudo cambiar la contraseña. Inténtalo de nuevo.');
    } catch (err) {
      msg('No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.');
    } finally { if (btn) btn.disabled = false; }
  }, true);
})();
