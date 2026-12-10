/* Preferência local exclusiva do portal de teste (independente do experimento). */
(() => {
  const root = document.documentElement;
  const btn = document.getElementById('tema-portal');
  if (!btn) return;
  const apply = (dark) => {
    root.dataset.portalTheme = dark ? 'dark' : 'light';
    btn.setAttribute('aria-pressed', String(dark));
    btn.title = dark ? 'Ativar modo claro' : 'Ativar modo escuro';
    btn.setAttribute('aria-label', btn.title);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = dark ? '#141b21' : '#263b46';
  };
  apply(root.dataset.portalTheme === 'dark');
  btn.addEventListener('click', () => {
    const dark = root.dataset.portalTheme !== 'dark';
    apply(dark);
    try { localStorage.setItem('eb-portal-tema', dark ? 'dark' : 'light'); } catch {}
  });
  addEventListener('pageshow', () => {
    try { apply(localStorage.getItem('eb-portal-tema') === 'dark'); } catch {}
  });
})();
