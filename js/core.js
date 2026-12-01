/* ==========================================================================
   AutoConSim – Grundlagen: Namensraum, Hilfsfunktionen, Speicher, Ereignisse
   ========================================================================== */
(function () {
  'use strict';
  const ACS = (window.ACS = window.ACS || {});
  ACS.VERSION = 'V1.3'; // Programmversion (Kopfzeile, Demo-Banner)

  // Partner, die eine Komponente / ein Teilprojekt / eine Ausbaustufe verantworten
  ACS.LEADS = [
    { id: 'dhbw', name: 'DHBW', long: 'Duale Hochschule Baden-Württemberg', cssVar: '--lead-dhbw' },
    { id: 'partner', name: 'Duale Partner', long: 'Duale Partner (Industrieunternehmen der Studierenden)', cssVar: '--lead-partner' },
    { id: 'other', name: 'weitere', long: 'weitere Partner (Hersteller, Sponsoren, Hochschulen)', cssVar: '--lead-other' },
  ];
  ACS.leadName = (id) => (ACS.LEADS.find((l) => l.id === id) || ACS.LEADS[0]).name;
  ACS.leadColor = (id) => ACS.cssVar((ACS.LEADS.find((l) => l.id === id) || ACS.LEADS[0]).cssVar);

  ACS.$ = (sel, root) => (root || document).querySelector(sel);
  ACS.$$ = (sel, root) => [...(root || document).querySelectorAll(sel)];
  ACS.cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  ACS.esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const eur = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
  ACS.fmtEUR = (n) => eur.format(Math.round(n || 0));
  ACS.fmtK = (n) => (Math.abs(n) >= 1000 ? (n / 1000).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' T€' : Math.round(n) + ' €');
  ACS.fmtNum = (n, d = 1) => Number(n).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
  ACS.fmtDate = (d) => d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
  ACS.fmtMonth = (d) => d.toLocaleDateString('de-DE', { month: 'short', year: '2-digit' });
  ACS.addDays = (d, n) => { const r = new Date(d.getTime()); r.setDate(r.getDate() + n); return r; };
  ACS.isoDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  ACS.parseDate = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };

  ACS.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  ACS.lerp = (a, b, t) => a + (b - a) * t;
  ACS.wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  ACS.hypot = Math.hypot;
  ACS.smooth = (t) => t * t * (3 - 2 * t);

  // Browser-Speicher (fehlertolerant: privater Modus, gesperrte Website-Daten)
  ACS.store = {
    get(k, def) { try { const v = localStorage.getItem('acs-' + k); return v == null ? def : JSON.parse(v); } catch (e) { return def; } },
    set(k, v) { try { localStorage.setItem('acs-' + k, JSON.stringify(v)); } catch (e) { /* ignorieren */ } },
    del(k) { try { localStorage.removeItem('acs-' + k); } catch (e) { /* ignorieren */ } },
  };

  // Einfacher Ereignisbus
  ACS.makeEmitter = () => {
    const map = {};
    return {
      on(ev, fn) { (map[ev] = map[ev] || []).push(fn); },
      off(ev, fn) { if (map[ev]) map[ev] = map[ev].filter((f) => f !== fn); },
      emit(ev, data) { (map[ev] || []).forEach((f) => f(data)); (map['*'] || []).forEach((f) => f(ev, data)); },
    };
  };
  ACS.bus = ACS.makeEmitter();

  // Gemeinsamer Tooltip (Diagramme)
  ACS.tooltip = {
    el: null,
    show(html, x, y) {
      if (!this.el) { this.el = document.createElement('div'); this.el.className = 'tooltip'; document.body.appendChild(this.el); }
      this.el.innerHTML = html; this.el.hidden = false;
      const w = this.el.offsetWidth, h = this.el.offsetHeight;
      let left = x + 14, top = y + 14;
      if (left + w > innerWidth - 8) left = x - w - 14;
      if (top + h > innerHeight - 8) top = y - h - 14;
      this.el.style.left = Math.max(8, left) + 'px'; this.el.style.top = Math.max(8, top) + 'px';
    },
    hide() { if (this.el) this.el.hidden = true; },
  };

  ACS.toast = (msg, ms = 2600) => {
    let el = document.getElementById('toast');
    if (!el) { el = document.createElement('div'); el.id = 'toast'; el.className = 'toast'; document.body.appendChild(el); }
    el.textContent = msg; el.classList.add('show');
    clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('show'), ms);
  };

  ACS.download = (name, text, type = 'application/json') => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  };
})();
