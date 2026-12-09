/* ==========================================================================
   utils.js: small helpers used everywhere.
   Every file adds its functions to one shared object called QA ("QuickAPI"),
   so we don't need a build tool or ES modules (and index.html also works
   when you just double-click it).
   ========================================================================== */
window.QA = window.QA || {};

(function (QA) {
  'use strict';

  /** Shortcut for document.querySelector / querySelectorAll. */
  QA.$ = (sel, root = document) => root.querySelector(sel);
  QA.$$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  /**
   * Escape text before putting it inside HTML.
   * IMPORTANT: responses come from other servers, so we NEVER insert them
   * as raw HTML. This stops a malicious API from injecting scripts.
   */
  QA.esc = (value) =>
    String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /** Short random id, good enough for local data. */
  QA.uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

  /** Deep copy plain data (objects, arrays, strings, numbers). */
  QA.clone = (obj) => JSON.parse(JSON.stringify(obj));

  /** 1234 -> "1.21 KB" */
  QA.formatBytes = (bytes) => {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(bytes < 10240 ? 2 : 1) + ' KB';
    return (bytes / 1024 / 1024).toFixed(2) + ' MB';
  };

  /** 842.3 -> "842 ms", 2310 -> "2.31 s" */
  QA.formatMs = (ms) => (ms < 1000 ? Math.round(ms) + ' ms' : (ms / 1000).toFixed(2) + ' s');

  /** "3 min ago", "yesterday"... using the browser's built-in formatter. */
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
  QA.timeAgo = (ts) => {
    const sec = Math.round((ts - Date.now()) / 1000);
    const abs = Math.abs(sec);
    if (abs < 45) return 'just now';
    if (abs < 3600) return rtf.format(Math.round(sec / 60), 'minute');
    if (abs < 86400) return rtf.format(Math.round(sec / 3600), 'hour');
    return rtf.format(Math.round(sec / 86400), 'day');
  };

  /** Wait until the user stops typing before running fn. */
  QA.debounce = (fn, ms = 250) => {
    let t;
    return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
  };

  /**
   * Safe localStorage. Some browsers (private mode, sandboxed previews) throw
   * when you touch storage, so every call is wrapped in try/catch.
   */
  QA.storage = {
    get(key, fallback) {
      try {
        const raw = localStorage.getItem(key);
        return raw == null ? fallback : JSON.parse(raw);
      } catch (e) { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
    },
  };

  /* ---------- Toast notifications ---------- */
  const ICONS = {
    ok: '<svg viewBox="0 0 24 24"><path d="m5 12 5 5L20 7"/></svg>',
    bad: '<svg viewBox="0 0 24 24"><path d="M12 8v5m0 3h.01M10.3 3.9 2 18a2 2 0 0 0 1.7 3h16.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/></svg>',
  };
  QA.toast = (message, kind = 'ok') => {
    const box = document.getElementById('toasts');
    const el = document.createElement('div');
    el.className = 'toast ' + kind;
    el.innerHTML = (ICONS[kind] || ICONS.ok) + '<span></span>';
    el.querySelector('span').textContent = message;
    box.appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 260); }, 2400);
  };

  /** Copy text. Falls back to the old execCommand trick if needed. */
  QA.copy = async (text, label = 'Copied to clipboard') => {
    try {
      await navigator.clipboard.writeText(text);
    } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (err) { /* ignore */ }
      ta.remove();
      if (!ok) { QA.toast('Copy was blocked by the browser', 'bad'); return; }
    }
    QA.toast(label);
  };

  /** Save text as a file. Some embedded previews block downloads. */
  QA.download = (filename, text, type = 'application/json') => {
    try {
      const url = URL.createObjectURL(new Blob([text], { type }));
      const a = document.createElement('a');
      a.href = url; a.download = filename;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      QA.toast('Downloading ' + filename);
    } catch (e) {
      QA.toast('Download blocked here. Use Copy instead.', 'bad');
    }
  };

  /* ---------- Dialog helpers ---------- */

  /** Open a <dialog> and close it when any [data-close] button inside is clicked. */
  QA.openDialog = (dlg) => {
    if (!dlg.dataset.wired) {
      dlg.dataset.wired = '1';
      dlg.addEventListener('click', (e) => {
        if (e.target.closest('[data-close]')) dlg.close('cancel');
        // Clicking the dark backdrop (outside the box) closes it too.
        if (e.target === dlg) {
          const r = dlg.getBoundingClientRect();
          const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
          if (!inside) dlg.close('cancel');
        }
      });
    }
    if (!dlg.open) dlg.showModal();
  };

  /**
   * Our own version of prompt()/confirm(), returning a Promise.
   *   await QA.ask({ title: 'Rename', value: 'Old' })   -> new text or null
   *   await QA.ask({ title: 'Delete?', confirm: true }) -> true or false
   */
  QA.ask = ({ title, text = '', value = '', confirm = false, okLabel = 'OK', danger = false }) =>
    new Promise((resolve) => {
      const dlg = document.getElementById('askDialog');
      const input = document.getElementById('askInput');
      const ok = document.getElementById('askOk');
      document.getElementById('askTitle').textContent = title;
      document.getElementById('askText').textContent = text;
      document.getElementById('askText').hidden = !text;
      document.getElementById('askField').hidden = confirm;
      ok.textContent = okLabel;
      ok.classList.toggle('danger', danger);
      ok.style.background = danger ? 'var(--bad)' : '';
      ok.style.borderColor = danger ? 'var(--bad)' : '';
      ok.style.color = danger ? '#fff' : '';
      input.value = value;
      input.required = !confirm;
      dlg.returnValue = '';
      QA.openDialog(dlg);
      if (!confirm) { input.focus(); input.select(); } else ok.focus();
      dlg.addEventListener('close', function done() {
        dlg.removeEventListener('close', done);
        if (dlg.returnValue !== 'ok') return resolve(confirm ? false : null);
        resolve(confirm ? true : input.value.trim() || null);
      });
    });
})(window.QA);
