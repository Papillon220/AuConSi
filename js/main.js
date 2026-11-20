/* ==========================================================================
   AutoConSim – Einstieg: Reiter, helle/dunkle Darstellung, Kopfzeile, Demo
   ========================================================================== */
(function () {
  'use strict';
  const ACS = window.ACS;
  let current = 'overview';

  // Datum der letzten Änderung (Server-Header „Last-Modified“, sonst Datum der HTML-Datei)
  function showLastModified() {
    const set = (t) => document.querySelectorAll('.last-modified').forEach((el) => (el.textContent = new Date(t).toLocaleDateString('de-DE')));
    set(Date.parse(document.lastModified) || Date.now());
    if (!location.protocol.startsWith('http')) return;
    const urls = [location.href, ...[...document.scripts].map((s) => s.src), ...[...document.querySelectorAll('link[rel=stylesheet]')].map((l) => l.href)]
      .filter((u) => u && new URL(u).origin === location.origin);
    Promise.all(urls.map((u) => fetch(u, { method: 'HEAD', cache: 'no-store' }).then((r) => Date.parse(r.headers.get('Last-Modified')) || 0, () => 0)))
      .then((ts) => { const t = Math.max(...ts); if (t) set(t); });
  }

  function showTab(name) {
    current = name;
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.id === 'tab-' + name));
    ACS.SimTab.setActive(name === 'sim');
    if (name === 'overview') ACS.OverviewTab.onShow();
    ACS.store.set('tab', name);
  }

  const THEMES = [['auto', '◐ Auto'], ['light', '☀ Hell'], ['dark', '☾ Dunkel']];
  const darkQuery = matchMedia('(prefers-color-scheme: dark)');
  const isDark = () => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : darkQuery.matches; };
  function applyTheme(t) {
    if (t === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
    document.getElementById('themeBtn').textContent = THEMES.find((x) => x[0] === t)[1];
    themeChanged();
  }
  function themeChanged() { ACS.SimTab.onTheme(isDark()); if (current === 'overview') ACS.OverviewTab.onShow(); }

  window.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('.version').forEach((el) => (el.textContent = ACS.VERSION));
    showLastModified();
    ACS.OverviewTab.init();
    ACS.SimTab.init();
    document.querySelectorAll('.tab-btn').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
    // Direktlinks: #overview, #sim, #sim3 (Stufe 3), #demo (Gesamtdemo), #demo4 (Demo Stufe 4)
    const h = location.hash.slice(1), m = /^(sim|demo)(\d)?$/.exec(h);
    const saved = ACS.store.get('tab', 'overview');
    showTab(m ? 'sim' : h === 'overview' ? 'overview' : saved === 'sim' ? 'sim' : 'overview');
    if (m && m[2] && Number(m[2]) >= 1 && Number(m[2]) <= 5) ACS.SimTab.gotoStage(Number(m[2]));
    if (m && m[1] === 'demo') ACS.SimTab.startDemo(!m[2]);
    applyTheme(document.documentElement.dataset.theme || 'auto');
    document.getElementById('themeBtn').addEventListener('click', () => {
      const cur = document.documentElement.dataset.theme || 'auto';
      const next = THEMES[(THEMES.findIndex((x) => x[0] === cur) + 1) % THEMES.length][0];
      ACS.store.set('theme', next);
      applyTheme(next);
    });
    darkQuery.addEventListener('change', () => { if (!document.documentElement.dataset.theme) themeChanged(); });
    document.getElementById('demoBtn').addEventListener('click', () => { showTab('sim'); ACS.SimTab.startDemo(true); });
    ACS.bus.on('goto-sim', (s) => { showTab('sim'); ACS.SimTab.gotoStage(s); });
  });
})();
