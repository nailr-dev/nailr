// The theme switch for the pages without the demo (About, Privacy, 404). The same two skins and storage key as the
// workbench and the landing page. The skin is chosen before first paint by the inline line in each page's head.
(() => {
  const SKINS = { default: { label: 'Obsidian', next: 'alabaster', light: false, sw: '#050507' }, alabaster: { label: 'Paper', next: 'default', light: true, sw: '#F3F2EE' } };
  const $ = s => document.querySelector(s);
  let skin = document.documentElement.classList.contains('light') ? 'alabaster' : 'default';
  function useSkin(name, save) {
    if (!SKINS[name]) return;
    skin = name;
    $('#skin').href = `/demo/skins/${name}.css`;
    document.documentElement.classList.toggle('light', SKINS[name].light);
    $('#theme-lab').textContent = SKINS[name].label; $('#theme-sq').style.background = SKINS[name].sw;
    $('#theme').setAttribute('aria-label', `Theme: ${SKINS[name].label}. Switch to ${SKINS[SKINS[name].next].label}`);
    if (save) try { localStorage.setItem('pq.skin', name); } catch {}
  }
  $('#theme').onclick = () => useSkin(SKINS[skin].next, true);
  addEventListener('storage', e => { if (e.key === 'pq.skin' && e.newValue && e.newValue !== skin) useSkin(e.newValue, false); });
  useSkin(skin, false);
})();
