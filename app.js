/* ==========================================================================
   app.js: connects the page to everything else.
   Reading order (top to bottom):
     1. Key/value editor (used for params, headers, form body, env variables)
     2. The request editor (method, URL, tabs)
     3. Sending and showing the response
     4. Sidebar: collections and history
     5. Dialogs: save, code, environments, samples, import, export
     6. Theme, keyboard shortcuts and start-up
   ========================================================================== */
(function (QA) {
  'use strict';
  const { $, $$, esc } = QA;
  const S = QA.state;

  const ICON = {
    trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>',
    edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
    copy: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/></svg>',
    chev: '<svg class="chev" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>',
    folder: '<svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
    clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    alert: '<svg viewBox="0 0 24 24"><path d="M12 8v5m0 3h.01"/><circle cx="12" cy="12" r="9"/></svg>',
  };

  /* =====================================================================
     1. KEY / VALUE EDITOR
     A list of rows: [✓] [key] [value] [🗑]. There's always one empty
     "ghost" row at the bottom: start typing in it and it becomes real.
     ===================================================================== */
  function KeyValueEditor(el, { get, onChange, keyPh = 'Key', valuePh = 'Value', keyList = '' }) {
    const rowHtml = (r, i) => `
      <div class="kv-row${r.on ? '' : ' off'}" data-i="${i}">
        <input type="checkbox" ${r.on ? 'checked' : ''} aria-label="Enable row ${i + 1}" />
        <input type="text" data-f="key" value="${esc(r.key)}" placeholder="${keyPh}" aria-label="${keyPh} ${i + 1}" ${keyList ? `list="${keyList}"` : ''} spellcheck="false" />
        <input type="text" data-f="value" value="${esc(r.value)}" placeholder="${valuePh}" aria-label="${valuePh} ${i + 1}" spellcheck="false" />
        <button type="button" class="icon-btn" data-del aria-label="Remove row ${i + 1}" title="Remove">${ICON.trash}</button>
      </div>`;
    const ghostHtml = () => `
      <div class="kv-row ghost-row" data-ghost>
        <input type="checkbox" checked disabled aria-hidden="true" tabindex="-1" />
        <input type="text" data-f="key" placeholder="${keyPh}" aria-label="New ${keyPh.toLowerCase()}" ${keyList ? `list="${keyList}"` : ''} spellcheck="false" />
        <input type="text" data-f="value" placeholder="${valuePh}" aria-label="New ${valuePh.toLowerCase()}" spellcheck="false" />
        <button type="button" class="icon-btn" tabindex="-1" aria-hidden="true">${ICON.trash}</button>
      </div>`;

    function render() { el.innerHTML = get().map(rowHtml).join('') + ghostHtml(); }

    el.addEventListener('input', (e) => {
      const row = e.target.closest('.kv-row');
      const field = e.target.dataset.f;
      if (!row || !field) return;
      const rows = get();
      if (row.hasAttribute('data-ghost')) {
        // The ghost row becomes a real row; add a fresh ghost under it.
        rows.push({ on: true, key: '', value: '' });
        const i = rows.length - 1;
        rows[i][field] = e.target.value;
        row.removeAttribute('data-ghost');
        row.classList.remove('ghost-row');
        row.dataset.i = i;
        const cb = row.querySelector('input[type=checkbox]');
        cb.disabled = false; cb.removeAttribute('aria-hidden'); cb.tabIndex = 0;
        const del = row.querySelector('button');
        del.setAttribute('data-del', ''); del.removeAttribute('aria-hidden'); del.tabIndex = 0; del.setAttribute('aria-label', 'Remove row ' + (i + 1));
        el.insertAdjacentHTML('beforeend', ghostHtml());
      } else {
        rows[row.dataset.i][field] = e.target.value;
      }
      onChange();
    });
    el.addEventListener('change', (e) => {
      if (e.target.type !== 'checkbox') return;
      const row = e.target.closest('.kv-row');
      get()[row.dataset.i].on = e.target.checked;
      row.classList.toggle('off', !e.target.checked);
      onChange();
    });
    el.addEventListener('click', (e) => {
      const del = e.target.closest('[data-del]');
      if (!del) return;
      const i = Number(del.closest('.kv-row').dataset.i);
      get().splice(i, 1);
      render();
      const next = el.querySelectorAll('.kv-row')[i];
      if (next) next.querySelector('[data-f=key]').focus();
      onChange();
    });
    return { render };
  }

  /* =====================================================================
     2. THE REQUEST EDITOR
     ===================================================================== */
  const el = {
    name: $('#reqName'), method: $('#method'), url: $('#url'), hint: $('#urlHint'), form: $('#reqForm'),
    send: $('#sendBtn'), dirty: $('#dirtyDot'), body: $('#bodyEditor'), jsonStatus: $('#jsonStatus'),
    authType: $('#authType'), authFields: $('#authFields'), resBody: $('#resBody'),
  };

  const changed = QA.debounce(() => QA.saveDraft(), 300);
  /** Call after any edit: updates counters, dirty dot, URL hint, and saves the draft. */
  function touch() {
    updateCounts();
    updateDirty();
    updateHint();
    changed();
  }

  const paramsKv = KeyValueEditor($('#paramsKv'), {
    get: () => S.draft.params,
    keyPh: 'Parameter', valuePh: 'Value',
    onChange: () => {
      // Params changed -> rebuild the URL
      S.draft.url = QA.joinUrl(QA.splitUrl(S.draft.url).base, S.draft.params);
      el.url.value = S.draft.url;
      touch();
    },
  });
  const headersKv = KeyValueEditor($('#headersKv'), { get: () => S.draft.headers, keyPh: 'Header', valuePh: 'Value', keyList: 'headerNames', onChange: touch });
  const formKv = KeyValueEditor($('#bodyForm'), { get: () => S.draft.form, keyPh: 'Field', valuePh: 'Value', onChange: touch });

  /** Put the draft request into every input on the page. */
  function loadEditor() {
    const d = S.draft;
    el.name.value = d.name;
    el.method.value = d.method;
    el.method.dataset.m = d.method;
    el.url.value = d.url;
    paramsKv.render();
    headersKv.render();
    formKv.render();
    el.body.value = d.body;
    $$('input[name=bodyType]').forEach((r) => { r.checked = r.value === d.bodyType; });
    showBodyType();
    el.authType.value = d.auth.type;
    renderAuth();
    touch();
    highlightActiveItem();
  }

  function updateCounts() {
    const d = S.draft;
    const n = (list) => list.filter((x) => x.on && x.key).length || '';
    $('#cParams').textContent = n(d.params);
    $('#cHeaders').textContent = n(d.headers);
    $('#cBody').classList.toggle('on', d.bodyType !== 'none');
    $('#cAuth').classList.toggle('on', d.auth.type !== 'none');
  }

  /** Show an orange dot when the request differs from its saved copy. */
  function updateDirty() {
    const saved = S.source && QA.findSaved(S.source.colId, S.source.reqId);
    if (!saved) { el.dirty.hidden = true; return; }
    const strip = (r) => JSON.stringify(Object.assign({}, QA.normalizeRequest(r), { id: 0 }));
    el.dirty.hidden = strip(saved) === strip(S.draft);
  }

  /** The line under the URL: shows what {{variables}} turn into. */
  function updateHint() {
    const url = S.draft.url;
    const vars = QA.activeVars();
    el.hint.classList.remove('err');
    if (!url.trim()) {
      el.hint.innerHTML = 'Tip: paste a <b>cURL</b> command into the URL box to import it.';
      return;
    }
    if (!QA.findVars(url).length) {
      el.hint.textContent = QA.isMockUrl(url) ? 'Answered by the built-in sandbox, no internet needed.' : '';
      return;
    }
    let html = '→ ';
    let last = 0;
    url.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (m, name, idx) => {
      html += esc(url.slice(last, idx));
      html += name in vars
        ? `<span class="var-ok" title="{{${esc(name)}}} from ${esc((QA.activeEnv() || {}).name || '')}">${esc(vars[name])}</span>`
        : `<span class="var-bad" title="Not defined in the active environment">{{${esc(name)}}}</span>`;
      last = idx + m.length;
      return m;
    });
    el.hint.innerHTML = html + esc(url.slice(last));
  }

  // Name
  el.name.addEventListener('input', () => { S.draft.name = el.name.value; touch(); });
  el.name.addEventListener('blur', () => { if (!el.name.value.trim()) { el.name.value = S.draft.name = 'Untitled request'; touch(); } });
  el.name.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); el.url.focus(); } });

  // Method
  el.method.addEventListener('change', () => {
    S.draft.method = el.method.value;
    el.method.dataset.m = el.method.value;
    touch();
  });

  // URL: parse query params as you type, or import a pasted cURL command.
  el.url.addEventListener('input', () => {
    const v = el.url.value;
    if (QA.looksLikeCurl(v)) {
      try {
        const req = QA.parseCurl(v);
        S.draft = req; S.source = null;
        loadEditor();
        QA.toast('Imported cURL command');
        return;
      } catch (err) { /* not finished typing yet */ }
    }
    S.draft.url = v;
    const disabled = S.draft.params.filter((p) => !p.on);
    S.draft.params = QA.splitUrl(v).pairs.map(([k, val]) => ({ on: true, key: k, value: val })).concat(disabled);
    if (!$('#paramsKv').contains(document.activeElement)) paramsKv.render();
    touch();
  });

  // Request tabs (Params / Headers / Body / Auth)
  function wireTabs(listEl, attr, onSelect) {
    const tabs = $$('[role=tab]', listEl);
    tabs.forEach((t) => t.addEventListener('click', () => select(t)));
    listEl.addEventListener('keydown', (e) => {
      // Arrow keys move between tabs (accessible tab pattern)
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      const i = tabs.indexOf(document.activeElement);
      if (i === -1) return;
      const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
      next.focus(); select(next);
    });
    function select(t) {
      tabs.forEach((x) => { x.setAttribute('aria-selected', String(x === t)); x.tabIndex = x === t ? 0 : -1; });
      onSelect(t.dataset[attr]);
    }
    return select;
  }
  wireTabs($('#reqTabs'), 'tab', (name) => {
    ['params', 'headers', 'body', 'auth'].forEach((n) => { $('#p-' + n).hidden = n !== name; });
  });

  // Body
  function showBodyType() {
    const t = S.draft.bodyType;
    $('#bodyNone').hidden = t !== 'none';
    $('#bodyEditorWrap').hidden = !(t === 'json' || t === 'text');
    $('#bodyForm').hidden = t !== 'form';
    $('#beautifyBtn').hidden = t !== 'json';
    el.body.placeholder = t === 'json' ? '{ "title": "Dune", "author": "Frank Herbert" }' : 'Any text you want to send';
    checkJson();
  }
  $$('input[name=bodyType]').forEach((r) => r.addEventListener('change', () => {
    S.draft.bodyType = r.value;
    // Sending JSON? Add the Content-Type header for the user (if missing).
    if (r.value === 'json' && !S.draft.headers.some((h) => /^content-type$/i.test(h.key))) {
      S.draft.headers.push({ on: true, key: 'Content-Type', value: 'application/json' });
      headersKv.render();
    }
    if (r.value !== 'none' && ['GET', 'HEAD'].includes(S.draft.method)) {
      QA.toast(S.draft.method + ' requests usually have no body. Switch to POST?');
    }
    showBodyType();
    touch();
  }));

  function checkJson() {
    const s = el.jsonStatus;
    s.className = 'json-status';
    s.textContent = '';
    if (S.draft.bodyType !== 'json' || !S.draft.body.trim()) return;
    // {{variables}} make the text invalid JSON before they're filled in, so fill them first.
    const text = QA.resolveVars(S.draft.body, QA.activeVars());
    try {
      JSON.parse(text);
      s.classList.add('ok'); s.textContent = '✓ Valid JSON';
    } catch (err) {
      s.classList.add('bad'); s.textContent = '✕ ' + err.message.replace(/^JSON\.parse: /, '');
    }
  }
  const checkJsonSoon = QA.debounce(checkJson, 350);
  el.body.addEventListener('input', () => { S.draft.body = el.body.value; checkJsonSoon(); touch(); });
  el.body.addEventListener('keydown', (e) => {
    // Tab inserts two spaces instead of leaving the box (Esc then Tab to leave).
    if (e.key === 'Tab' && !e.shiftKey && !el.body.dataset.escaped) {
      e.preventDefault();
      el.body.setRangeText('  ', el.body.selectionStart, el.body.selectionEnd, 'end');
      el.body.dispatchEvent(new Event('input'));
    }
    if (e.key === 'Escape') el.body.dataset.escaped = '1';
  });
  el.body.addEventListener('blur', () => { delete el.body.dataset.escaped; });
  $('#beautifyBtn').addEventListener('click', () => {
    try {
      el.body.value = S.draft.body = JSON.stringify(JSON.parse(S.draft.body), null, 2);
      checkJson(); touch();
    } catch (e) { QA.toast('Fix the JSON first, then beautify', 'bad'); }
  });

  // Auth
  function renderAuth() {
    const a = S.draft.auth;
    const f = (id, label, value, ph, type = 'text') =>
      `<div class="field"><label for="${id}">${label}</label><input id="${id}" type="${type}" value="${esc(value)}" placeholder="${ph}" spellcheck="false" autocomplete="off" /></div>`;
    let html = '';
    if (a.type === 'none') html = '<p class="auth-tip">No authentication will be sent. Many public APIs don\'t need any.</p>';
    if (a.type === 'bearer') html = f('aToken', 'Token', a.token, '{{token}} or paste a token') + '<p class="auth-tip">Sent as <code>Authorization: Bearer &lt;token&gt;</code>. Tip: the practice API accepts <code>{{token}}</code>.</p>';
    if (a.type === 'basic') html = f('aUser', 'Username', a.username, 'username') + f('aPass', 'Password', a.password, 'password', 'password') + '<p class="auth-tip">Sent as <code>Authorization: Basic</code> plus base64 of <code>username:password</code>. Base64 is not encryption, so only use it over HTTPS.</p>';
    if (a.type === 'apikey') {
      html = f('aKey', 'Key name', a.key, 'X-API-Key') + f('aVal', 'Value', a.value, 'your key') +
        `<div class="field"><label for="aTo">Add to</label><select id="aTo"><option value="header"${a.addTo === 'header' ? ' selected' : ''}>Header</option><option value="query"${a.addTo === 'query' ? ' selected' : ''}>Query params</option></select></div>`;
    }
    el.authFields.innerHTML = html;
  }
  el.authType.addEventListener('change', () => { S.draft.auth.type = el.authType.value; renderAuth(); touch(); });
  el.authFields.addEventListener('input', (e) => {
    const map = { aToken: 'token', aUser: 'username', aPass: 'password', aKey: 'key', aVal: 'value', aTo: 'addTo' };
    if (map[e.target.id]) { S.draft.auth[map[e.target.id]] = e.target.value; touch(); }
  });
  el.authFields.addEventListener('change', (e) => { if (e.target.id === 'aTo') { S.draft.auth.addTo = e.target.value; touch(); } });

  /* =====================================================================
     3. SENDING AND SHOWING THE RESPONSE
     ===================================================================== */
  let last = null;      // the last response
  let resTab = 'pretty';
  let sending = false;

  async function send() {
    if (sending) { QA.cancelRequest(); return; }
    if (!S.draft.url.trim()) return flagUrl('Type a URL first, for example {{baseUrl}}/api/books');
    const built = QA.buildRequest(S.draft);
    if (built.missingVars.length) {
      return flagUrl(`Unknown variable ${built.missingVars.map((v) => '{{' + v + '}}').join(', ')}. Add it in Environments (Alt+E) or pick another environment.`);
    }
    if (!QA.isMockUrl(built.url)) {
      try { new URL(built.url); } catch (e) { return flagUrl('That URL doesn\'t look right. Check for typos.'); }
    }

    setLoading(true);
    $('#jsonFilter').value = ''; // a filter from the last response rarely fits the next one
    const result = await QA.send(built);
    setLoading(false);
    last = Object.assign(result, { built });
    if (result.ok || result.error === 'network' || result.error === 'timeout') QA.addHistory(S.draft, result);
    if (sideView === 'history') renderSidebar();
    renderResponse();
  }

  function flagUrl(message) {
    el.hint.innerHTML = `<span class="err">${esc(message)}</span>`;
    el.form.classList.remove('shake');
    void el.form.offsetWidth; // restart the animation
    el.form.classList.add('shake');
    el.url.focus();
  }
  el.form.addEventListener('animationend', () => el.form.classList.remove('shake'));
  el.form.addEventListener('submit', (e) => { e.preventDefault(); send(); });

  function setLoading(on) {
    sending = on;
    el.send.classList.toggle('loading', on);
    $('.send-label', el.send).textContent = on ? 'Cancel' : 'Send';
    el.send.title = on ? 'Cancel (Esc)' : 'Send (Ctrl+Enter)';
    $('#progress').hidden = !on;
    if (on) {
      $('#resMeta').hidden = true; $('#resTools').hidden = true; $('#resTabs').hidden = true; $('#statusExplain').hidden = true;
      el.resBody.innerHTML = `<div class="loading-line"><span class="spinner"></span> Waiting for the server… <kbd>Esc</kbd> to cancel</div>
        <div class="skeleton" aria-hidden="true"><i style="width:30%"></i><i style="width:62%"></i><i style="width:48%"></i><i style="width:70%"></i><i style="width:38%"></i></div>`;
    }
  }

  function renderEmpty() {
    $('#resMeta').hidden = true; $('#resTools').hidden = true; $('#resTabs').hidden = true; $('#statusExplain').hidden = true;
    const quick = QA.SAMPLES[0].items.slice(1, 4);
    el.resBody.innerHTML = `
      <div class="empty">
        <svg class="empty-art" viewBox="0 0 340 120" aria-hidden="true">
          <rect x="8" y="30" width="104" height="60" rx="12" fill="var(--panel)" stroke="var(--line-strong)"/>
          <rect x="22" y="46" width="34" height="9" rx="4" fill="var(--post)" opacity=".85" stroke="none"/>
          <rect x="22" y="63" width="74" height="7" rx="3.5" fill="var(--line-strong)" stroke="none"/>
          <rect x="22" y="76" width="52" height="7" rx="3.5" fill="var(--line)" stroke="none"/>
          <path class="wire" d="M116 52 H224" stroke-width="2"/>
          <path class="wire" d="M224 70 H116" stroke-width="2"/>
          <circle cx="170" cy="52" r="5" fill="var(--accent)" stroke="none"/>
          <circle cx="160" cy="70" r="5" fill="var(--ok)" stroke="none"/>
          <rect x="228" y="22" width="104" height="76" rx="12" fill="var(--panel)" stroke="var(--line-strong)"/>
          <rect x="242" y="36" width="40" height="12" rx="6" fill="var(--ok-soft)" stroke="none"/>
          <text x="262" y="45.5" text-anchor="middle" font-family="var(--mono)" font-size="9" font-weight="700" fill="var(--ok)" stroke="none">200</text>
          <rect x="242" y="56" width="22" height="6" rx="3" fill="var(--j-key)" opacity=".7" stroke="none"/><rect x="268" y="56" width="44" height="6" rx="3" fill="var(--j-str)" opacity=".7" stroke="none"/>
          <rect x="250" y="68" width="22" height="6" rx="3" fill="var(--j-key)" opacity=".7" stroke="none"/><rect x="276" y="68" width="18" height="6" rx="3" fill="var(--j-num)" opacity=".7" stroke="none"/>
          <rect x="250" y="80" width="26" height="6" rx="3" fill="var(--j-key)" opacity=".7" stroke="none"/><rect x="280" y="80" width="30" height="6" rx="3" fill="var(--j-bool)" opacity=".7" stroke="none"/>
        </svg>
        <h3>Send a request to see the response</h3>
        <p>Pick a starter below, choose one from your collections, or type any URL and press <kbd>Send</kbd>.</p>
        <div class="quick">
          ${quick.map((s, i) => `<button data-quick="${i + 1}"><b><span class="mb ${s.method}">${s.method}</span>${esc(s.name)}</b><small>${esc(s.url)}</small></button>`).join('')}
        </div>
        <p class="tip-line">Press <kbd>Ctrl</kbd> <kbd>Enter</kbd> to send, <kbd>?</kbd> for all shortcuts.</p>
      </div>`;
  }
  el.resBody.addEventListener('click', (e) => {
    const q = e.target.closest('[data-quick]');
    if (q) { loadRequest(QA.sampleToRequest(QA.SAMPLES[0].items[Number(q.dataset.quick)]), null); send(); }
    if (e.target.closest('[data-retry]')) send();
    if (e.target.closest('[data-switch-env]')) { selectEnv('env-sandbox'); send(); }
  });

  function renderError() {
    $('#resMeta').hidden = true; $('#resTools').hidden = true; $('#resTabs').hidden = true; $('#statusExplain').hidden = true;
    const url = last.built.url;
    const local = /^https?:\/\/(localhost|127\.0\.0\.1)/i.test(url);
    let title = 'Could not reach the server';
    let text = 'The browser stopped this request before an answer came back. The usual reasons:';
    let tips = [
      'The address has a typo, or the server is offline.',
      'The server doesn\'t allow requests from web pages (this is called <b>CORS</b>). Try it with the cURL code instead (Alt+C).',
      'This page is on <code>https://</code> and the API is on <code>http://</code> (mixed content).',
      'You are inside a preview that blocks other websites. Open QuickAPI on its own page.',
    ];
    if (local) {
      title = 'Is your Flask server running?';
      text = 'Nothing answered at ' + esc(new URL(url).host) + '. To start the practice API:';
      tips = [
        'Open a terminal in the <code>backend</code> folder.',
        'Run <code>pip install -r requirements.txt</code> once, then <code>python app.py</code>.',
        'Leave it running and press Retry. Or switch back to the in-browser sandbox.',
      ];
    }
    if (last.error === 'timeout') { title = 'The request timed out'; text = 'No answer after 30 seconds. The server may be slow or down.'; tips = []; }
    if (last.error === 'cancelled') { title = 'Request cancelled'; text = 'You stopped it before the server answered. Press Send to try again.'; tips = []; }
    el.resBody.innerHTML = `
      <div class="error-card" role="alert">
        <h3>${ICON.alert} ${esc(title)}</h3>
        <p>${text}</p>
        ${tips.length ? '<ul>' + tips.map((t) => '<li>' + t + '</li>').join('') + '</ul>' : ''}
        <button class="btn small" data-retry>Retry</button>
        ${local ? '<button class="btn small ghost" data-switch-env>Use the sandbox instead</button>' : ''}
      </div>`;
  }

  function renderResponse() {
    if (!last) return renderEmpty();
    if (!last.ok) return renderError();
    const r = last;
    const fam = String(r.status)[0];
    const info = QA.describeStatus(r.status, r.statusText);
    const st = $('#resStatus');
    st.className = 'status s' + fam;
    st.textContent = r.status + ' ' + (r.statusText || info.name);
    st.title = info.explain;
    const speed = r.timeMs < 300 ? 'fast' : r.timeMs < 1000 ? 'mid' : 'slow';
    $('#resTime').innerHTML = `<i class="speed ${speed}"></i>${esc(QA.formatMs(r.timeMs))}`;
    $('#resTime').title = { fast: 'Fast', mid: 'OK speed', slow: 'Slow' }[speed] + ' response';
    $('#resSize').textContent = QA.formatBytes(r.size);
    $('#statusExplain').textContent = info.explain;
    $('#statusExplain').hidden = !info.explain;
    $('#cResHeaders').textContent = Object.keys(r.headers).length || '';
    $('#resMeta').hidden = false; $('#resTools').hidden = false; $('#resTabs').hidden = false;

    // Is the body JSON?
    r.json = undefined;
    if (r.bodyText) { try { r.json = JSON.parse(r.bodyText); } catch (e) { /* not JSON */ } }
    $('#filterWrap').hidden = r.json === undefined || resTab === 'headers';
    renderResponseBody();
  }

  function renderResponseBody() {
    const r = last;
    const filter = $('#jsonFilter').value;
    $('#filterWrap').classList.remove('bad');
    if (resTab === 'headers') { el.resBody.innerHTML = QA.renderHeaders(r.headers); return; }
    if (r.blobUrl) { el.resBody.innerHTML = `<img class="img-preview" src="${r.blobUrl}" alt="Image returned by the server" />`; return; }
    if (!r.bodyText) {
      el.resBody.innerHTML = `<div class="no-content">${r.status === 204 ? 'Success. The server sent back no body (204 No Content).' : 'The response has no body.'}</div>`;
      return;
    }
    let shown = r.json;
    if (r.json !== undefined && filter.trim()) {
      try { shown = QA.queryJson(r.json, filter); } catch (err) {
        $('#filterWrap').classList.add('bad');
        el.resBody.innerHTML = `<div class="no-content">${esc(err.message)}. Try <code>books[0]</code> or <code>books[*].title</code>.</div>`;
        return;
      }
    }
    if (resTab === 'pretty' && r.json !== undefined) {
      el.resBody.innerHTML = QA.renderJsonTree(shown);
    } else if (resTab === 'raw' && r.json !== undefined && filter.trim()) {
      el.resBody.innerHTML = `<pre class="out wrap">${esc(JSON.stringify(shown, null, 2))}</pre>`;
    } else {
      el.resBody.innerHTML = `<pre class="out wrap">${esc(r.bodyText)}</pre>`;
    }
  }
  QA.wireJsonTree(el.resBody);
  wireTabs($('#resTabs'), 'rtab', (name) => {
    resTab = name;
    if (last && last.ok) { $('#filterWrap').hidden = last.json === undefined || name === 'headers'; renderResponseBody(); }
  });
  $('#jsonFilter').addEventListener('input', QA.debounce(() => last && last.ok && renderResponseBody(), 200));
  $('#copyResBtn').addEventListener('click', () => last && QA.copy(last.bodyText || '', 'Response copied'));
  $('#downloadResBtn').addEventListener('click', () => {
    if (!last) return;
    const isJson = last.json !== undefined;
    QA.download('response.' + (isJson ? 'json' : 'txt'), isJson ? JSON.stringify(last.json, null, 2) : last.bodyText, isJson ? 'application/json' : 'text/plain');
  });

  /* =====================================================================
     4. SIDEBAR: COLLECTIONS AND HISTORY
     ===================================================================== */
  let sideView = 'collections';
  const sidePanel = $('#sidePanel');

  function renderSidebar() {
    const q = $('#sideSearch').value.trim().toLowerCase();
    const match = (r) => !q || (r.name + ' ' + r.url + ' ' + r.method).toLowerCase().includes(q);
    let html = '';

    if (sideView === 'collections') {
      if (!S.collections.length) {
        html = `<div class="side-empty">${ICON.folder}<p>No collections yet.<br />Save a request with <kbd>Ctrl</kbd> <kbd>S</kbd> to start one.</p></div>`;
      }
      S.collections.forEach((c) => {
        const items = c.requests.filter(match);
        if (q && !items.length) return;
        const open = q ? true : c.open !== false;
        html += `<div class="col" data-col="${c.id}" data-open="${open}">
          <div class="col-head" role="button" tabindex="0" data-toggle aria-expanded="${open}">
            ${ICON.chev}<span class="col-name">${esc(c.name)}</span><span class="col-count">${c.requests.length}</span>
            <span class="row-actions">
              <button class="icon-btn" data-act="rename-col" aria-label="Rename collection" title="Rename">${ICON.edit}</button>
              <button class="icon-btn" data-act="delete-col" aria-label="Delete collection" title="Delete">${ICON.trash}</button>
            </span>
          </div>
          <div class="col-items">
            ${items.map((r) => `
              <div class="item" role="button" tabindex="0" data-req="${r.id}">
                <span class="mb ${r.method}">${r.method}</span><span class="item-name">${esc(r.name)}</span>
                <span class="row-actions">
                  <button class="icon-btn" data-act="dup-req" aria-label="Duplicate request" title="Duplicate">${ICON.copy}</button>
                  <button class="icon-btn" data-act="rename-req" aria-label="Rename request" title="Rename">${ICON.edit}</button>
                  <button class="icon-btn" data-act="delete-req" aria-label="Delete request" title="Delete">${ICON.trash}</button>
                </span>
              </div>`).join('')}
            ${!items.length ? '<div class="item" style="cursor:default;color:var(--faint);font-size:13px">Empty. Save a request here.</div>' : ''}
          </div>
        </div>`;
      });
    } else {
      const list = S.history.filter((h) => match(h.request));
      if (!S.history.length) html = `<div class="side-empty">${ICON.clock}<p>Requests you send will show up here.</p></div>`;
      else if (!list.length) html = '<div class="side-empty"><p>No matches.</p></div>';
      let group = '';
      const today = new Date().toDateString();
      const yesterday = new Date(Date.now() - 864e5).toDateString();
      list.forEach((h) => {
        const d = new Date(h.at).toDateString();
        const g = d === today ? 'Today' : d === yesterday ? 'Yesterday' : 'Earlier';
        if (g !== group) { html += `<div class="group-label">${g}</div>`; group = g; }
        const fam = String(h.status)[0];
        const color = { 2: 'var(--ok)', 3: 'var(--info)', 4: 'var(--warn)', 5: 'var(--bad)' }[fam] || 'var(--bad)';
        html += `<div class="item" role="button" tabindex="0" data-hist="${h.id}" title="${esc(h.request.url)}">
          <span class="mb ${h.request.method}">${h.request.method}</span>
          <span class="item-main"><span class="item-name">${esc(h.request.name)}</span><span class="item-sub">${esc(h.request.url.replace(/^\{\{baseUrl\}\}/, ''))}</span></span>
          <span class="hist-meta"><span class="hist-code" style="color:${color}">${h.status || 'ERR'}</span>${esc(QA.timeAgo(h.at))}</span>
        </div>`;
      });
      if (S.history.length) html += '<div style="text-align:center;padding:12px"><button class="btn ghost small" data-act="clear-history">Clear history</button></div>';
    }
    sidePanel.innerHTML = html;
    highlightActiveItem();
  }

  function highlightActiveItem() {
    $$('.item.active', sidePanel).forEach((x) => x.classList.remove('active'));
    if (S.source && sideView === 'collections') {
      const it = sidePanel.querySelector(`[data-col="${S.source.colId}"] [data-req="${S.source.reqId}"]`);
      if (it) it.classList.add('active');
    }
  }

  function loadRequest(req, source) {
    S.draft = QA.normalizeRequest(QA.clone(req));
    delete S.draft.id;
    S.source = source;
    last = null;
    loadEditor();
    renderResponse();
    closeMobileSidebar();
  }

  sidePanel.addEventListener('click', async (e) => {
    const act = e.target.closest('[data-act]');
    const colEl = e.target.closest('[data-col]');
    const col = colEl && QA.findCollection(colEl.dataset.col);
    const reqEl = e.target.closest('[data-req]');
    const req = reqEl && col && col.requests.find((r) => r.id === reqEl.dataset.req);

    if (act) {
      e.stopPropagation();
      const a = act.dataset.act;
      if (a === 'clear-history') {
        if (await QA.ask({ title: 'Clear history?', text: 'This removes every request in your history. Saved collections are kept.', confirm: true, okLabel: 'Clear', danger: true })) {
          S.history = []; QA.saveHistory(); renderSidebar();
        }
      }
      if (a === 'rename-col') {
        const name = await QA.ask({ title: 'Rename collection', value: col.name, okLabel: 'Rename' });
        if (name) { col.name = name; QA.saveCollections(); renderSidebar(); }
      }
      if (a === 'delete-col') {
        if (await QA.ask({ title: `Delete "${col.name}"?`, text: `Its ${col.requests.length} saved request(s) will be removed. Tip: Export first if you want a backup.`, confirm: true, okLabel: 'Delete', danger: true })) {
          S.collections = S.collections.filter((c) => c !== col);
          if (S.source && S.source.colId === col.id) S.source = null;
          QA.saveCollections(); renderSidebar(); updateDirty(); QA.toast('Collection deleted');
        }
      }
      if (a === 'rename-req') {
        const name = await QA.ask({ title: 'Rename request', value: req.name, okLabel: 'Rename' });
        if (name) {
          req.name = name; QA.saveCollections(); renderSidebar();
          if (S.source && S.source.reqId === req.id) { S.draft.name = name; el.name.value = name; touch(); }
        }
      }
      if (a === 'dup-req') {
        const copy = Object.assign(QA.clone(req), { id: QA.uid(), name: req.name + ' (copy)' });
        col.requests.splice(col.requests.indexOf(req) + 1, 0, copy);
        QA.saveCollections(); renderSidebar(); QA.toast('Request duplicated');
      }
      if (a === 'delete-req') {
        col.requests = col.requests.filter((r) => r !== req);
        if (S.source && S.source.reqId === req.id) S.source = null;
        QA.saveCollections(); renderSidebar(); updateDirty(); QA.toast('Request deleted');
      }
      return;
    }

    if (req) return loadRequest(req, { colId: col.id, reqId: req.id });
    if (e.target.closest('[data-toggle]') && col) {
      col.open = !(colEl.dataset.open === 'true');
      QA.saveCollections(); renderSidebar();
      return;
    }
    const histEl = e.target.closest('[data-hist]');
    if (histEl) {
      const h = S.history.find((x) => x.id === histEl.dataset.hist);
      if (h) loadRequest(h.request, null);
    }
  });
  // Enter/Space on a focused row acts like a click (keyboard users).
  sidePanel.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role=button]')) { e.preventDefault(); e.target.click(); }
  });

  $$('.seg [role=tab]').forEach((b) => b.addEventListener('click', () => {
    sideView = b.dataset.side;
    $$('.seg [role=tab]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    renderSidebar();
  }));
  $('#sideSearch').addEventListener('input', QA.debounce(renderSidebar, 120));

  // Mobile: slide-in sidebar
  function closeMobileSidebar() { $('#sidebar').classList.remove('open'); $('#scrim').hidden = true; $('#menuBtn').setAttribute('aria-expanded', 'false'); }
  $('#menuBtn').addEventListener('click', () => {
    const open = !$('#sidebar').classList.contains('open');
    $('#sidebar').classList.toggle('open', open);
    $('#scrim').hidden = !open;
    $('#menuBtn').setAttribute('aria-expanded', String(open));
  });
  $('#scrim').addEventListener('click', closeMobileSidebar);

  /* =====================================================================
     5. DIALOGS
     ===================================================================== */

  // ---------- Save ----------
  function save(forceDialog) {
    const saved = S.source && QA.findSaved(S.source.colId, S.source.reqId);
    if (saved && !forceDialog) {
      Object.assign(saved, QA.clone(S.draft), { id: saved.id });
      QA.saveCollections(); renderSidebar(); updateDirty();
      QA.toast('Saved to ' + QA.findCollection(S.source.colId).name);
      return;
    }
    const sel = $('#saveCollection');
    sel.innerHTML = S.collections.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('') + '<option value="__new">+ New collection…</option>';
    if (!S.collections.length) sel.value = '__new';
    $('#newColField').hidden = sel.value !== '__new';
    $('#saveName').value = S.draft.name === 'Untitled request' ? '' : S.draft.name;
    $('#saveName').placeholder = S.draft.method + ' ' + (S.draft.url.split('/').pop() || 'request');
    QA.openDialog($('#saveDialog'));
    $('#saveName').focus();
  }
  $('#saveCollection').addEventListener('change', (e) => { $('#newColField').hidden = e.target.value !== '__new'; if (e.target.value === '__new') $('#saveNewCol').focus(); });
  $('#saveForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('#saveName').value.trim() || $('#saveName').placeholder;
    let colId = $('#saveCollection').value;
    if (colId === '__new') {
      const c = { id: QA.uid(), name: $('#saveNewCol').value.trim() || 'My collection', open: true, requests: [] };
      S.collections.push(c); colId = c.id;
    }
    const col = QA.findCollection(colId);
    S.draft.name = name; el.name.value = name;
    const copy = Object.assign(QA.clone(S.draft), { id: QA.uid() });
    col.requests.push(copy);
    col.open = true;
    S.source = { colId, reqId: copy.id };
    QA.saveCollections(); QA.saveDraft();
    $('#saveDialog').close();
    if (sideView !== 'collections') $('#tabCollections').click(); else renderSidebar();
    touch();
    QA.toast('Saved to ' + col.name);
  });
  $('#saveBtn').addEventListener('click', (e) => save(e.shiftKey)); // Shift+click = "Save as" a new copy
  $('#newCollectionBtn').addEventListener('click', async () => {
    const name = await QA.ask({ title: 'New collection', text: 'Collections group related requests, like one per API or project.', value: '', okLabel: 'Create' });
    if (!name) return;
    S.collections.push({ id: QA.uid(), name, open: true, requests: [] });
    QA.saveCollections();
    if (sideView !== 'collections') $('#tabCollections').click(); else renderSidebar();
  });

  function newRequest() {
    loadRequest(QA.blankRequest(), null);
    el.url.focus();
  }
  $('#newReqBtn').addEventListener('click', newRequest);

  // ---------- Code generator ----------
  let codeLang = QA.storage.get('quickapi-lang', 'curl');
  function renderCode() {
    const built = QA.buildRequest(S.draft);
    const code = QA.generateCode(codeLang, built);
    $('#codeOut').innerHTML = QA.highlightCode(code, codeLang);
    $('#codeOut').dataset.raw = code;
    const notes = [];
    if (QA.isMockUrl(built.url)) notes.push('This request uses the in-browser sandbox (mock://), which only exists inside QuickAPI. To run this code for real, start the Flask practice API and switch to the "Local Flask API" environment.');
    if (built.missingVars.length) notes.push('Unknown variables: ' + built.missingVars.map((v) => '{{' + v + '}}').join(', ') + '.');
    $('#codeNote').textContent = notes.join(' ');
    $('#codeNote').hidden = !notes.length;
  }
  const selectLang = wireTabs($('#codeTabs'), 'lang', (lang) => { codeLang = lang; QA.storage.set('quickapi-lang', lang); renderCode(); });
  function openCode() {
    const t = $(`#codeTabs [data-lang="${codeLang}"]`) || $('#codeTabs [data-lang]');
    selectLang(t);
    QA.openDialog($('#codeDialog'));
  }
  $('#codeBtn').addEventListener('click', openCode);
  $('#copyCodeBtn').addEventListener('click', () => QA.copy($('#codeOut').dataset.raw, 'Code copied'));

  // ---------- Environments ----------
  let editingEnvId = null;
  function renderEnvSelect() {
    const sel = $('#envSelect');
    sel.innerHTML = '<option value="">No environment</option>' + S.envs.map((e) => `<option value="${e.id}">${esc(e.name)}</option>`).join('');
    sel.value = S.activeEnvId || '';
    $('.env-dot').style.background = S.activeEnvId ? '' : 'var(--faint)';
  }
  function selectEnv(id) {
    S.activeEnvId = id || null;
    QA.saveEnvs(); renderEnvSelect(); updateHint(); checkJson();
  }
  $('#envSelect').addEventListener('change', (e) => {
    selectEnv(e.target.value);
    QA.toast(e.target.value ? 'Using ' + QA.activeEnv().name : 'No environment');
  });

  const envKv = KeyValueEditor($('#envKv'), {
    get: () => (S.envs.find((e) => e.id === editingEnvId) || { vars: [] }).vars,
    keyPh: 'Variable', valuePh: 'Value',
    onChange: () => { QA.saveEnvs(); updateHint(); },
  });
  function renderEnvDialog() {
    const env = S.envs.find((e) => e.id === editingEnvId);
    $('#envList').innerHTML = S.envs.map((e) => `<button role="option" data-env="${e.id}" aria-selected="${e.id === editingEnvId}">${esc(e.name)}${e.id === S.activeEnvId ? '<span class="active-tag">Active</span>' : ''}</button>`).join('') ||
      '<p class="dlg-sub">No environments yet.</p>';
    $('.env-edit').hidden = !env;
    if (env) { $('#envName').value = env.name; envKv.render(); }
  }
  function openEnvs() {
    editingEnvId = S.activeEnvId || (S.envs[0] && S.envs[0].id);
    renderEnvDialog();
    QA.openDialog($('#envDialog'));
  }
  $('#envManageBtn').addEventListener('click', openEnvs);
  $('#envList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-env]');
    if (b) { editingEnvId = b.dataset.env; renderEnvDialog(); }
  });
  $('#envName').addEventListener('input', (e) => {
    const env = S.envs.find((x) => x.id === editingEnvId);
    env.name = e.target.value || 'Untitled';
    QA.saveEnvs(); renderEnvSelect();
    const b = $(`#envList [data-env="${env.id}"]`);
    if (b) b.firstChild.textContent = env.name;
  });
  $('#envAddBtn').addEventListener('click', () => {
    const env = { id: QA.uid(), name: 'New environment', vars: [{ on: true, key: 'baseUrl', value: 'https://' }] };
    S.envs.push(env); editingEnvId = env.id;
    QA.saveEnvs(); renderEnvSelect(); renderEnvDialog();
    $('#envName').select();
  });
  $('#envDeleteBtn').addEventListener('click', async () => {
    const env = S.envs.find((x) => x.id === editingEnvId);
    if (!env) return;
    $('#envDialog').close();
    const ok = await QA.ask({ title: `Delete "${env.name}"?`, text: 'Requests that use its variables will show them in red until you pick another environment.', confirm: true, okLabel: 'Delete', danger: true });
    if (ok) {
      S.envs = S.envs.filter((x) => x !== env);
      if (S.activeEnvId === env.id) S.activeEnvId = S.envs[0] ? S.envs[0].id : null;
      QA.saveEnvs(); renderEnvSelect(); updateHint();
    }
    openEnvs();
  });

  // ---------- Samples ----------
  function openSamples() {
    $('#samplesList').innerHTML = QA.SAMPLES.map((g, gi) => `
      <section><h4>${esc(g.group)}</h4><div class="sample-grid">
        ${g.items.map((s, i) => `<button class="sample" data-s="${gi}-${i}"><b><span class="mb ${s.method}">${s.method}</span>${esc(s.name)}</b><span>${esc(s.about)}</span></button>`).join('')}
      </div></section>`).join('');
    QA.openDialog($('#samplesDialog'));
  }
  $('#samplesBtn').addEventListener('click', openSamples);
  $('#samplesList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-s]');
    if (!b) return;
    const [gi, i] = b.dataset.s.split('-').map(Number);
    const s = QA.SAMPLES[gi].items[i];
    if (gi === 0 && !QA.activeVars().baseUrl) selectEnv('env-sandbox');
    loadRequest(QA.sampleToRequest(s), null);
    $('#samplesDialog').close();
    QA.toast('Loaded "' + s.name + '". Press Send!');
    el.send.focus();
  });

  // ---------- Import ----------
  $('#importBtn').addEventListener('click', () => { $('#importText').value = ''; $('#importFile').value = ''; QA.openDialog($('#importDialog')); });
  function readFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => { $('#importText').value = reader.result; QA.toast('Loaded ' + file.name + '. Press Import.'); };
    reader.readAsText(file);
  }
  $('#importFile').addEventListener('change', (e) => readFile(e.target.files[0]));
  const drop = $('#dropZone');
  ['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, () => drop.classList.remove('over')));
  drop.addEventListener('drop', (e) => { e.preventDefault(); readFile(e.dataTransfer.files[0]); });
  $('#importGo').addEventListener('click', () => {
    try {
      const res = QA.importText($('#importText').value);
      if (res.request) {
        loadRequest(res.request, null);
      } else {
        S.collections.push(...res.collections);
        S.envs.push(...res.envs);
        QA.saveCollections(); QA.saveEnvs(); renderEnvSelect();
        if (sideView !== 'collections') $('#tabCollections').click(); else renderSidebar();
      }
      $('#importDialog').close();
      const n = res.collections.reduce((sum, c) => sum + c.requests.length, 0);
      QA.toast(res.request ? 'Imported cURL command' : `Imported ${res.kind}: ${n} request${n === 1 ? '' : 's'}${res.envs.length ? ', ' + res.envs.length + ' environment(s)' : ''}`);
    } catch (err) {
      QA.toast(err.message, 'bad');
    }
  });

  // ---------- Export ----------
  $('#exportBtn').addEventListener('click', () => {
    $('#exportOut').textContent = JSON.stringify(QA.exportData(), null, 2);
    QA.openDialog($('#exportDialog'));
  });
  $('#exportCopy').addEventListener('click', () => QA.copy($('#exportOut').textContent, 'Export copied'));
  $('#exportDownload').addEventListener('click', () => QA.download('quickapi-export.json', $('#exportOut').textContent));

  // ---------- Shortcuts ----------
  $('#shortcutsBtn').addEventListener('click', () => QA.openDialog($('#keysDialog')));

  /* =====================================================================
     6. THEME, KEYBOARD SHORTCUTS, START-UP
     ===================================================================== */
  function toggleTheme() {
    const root = document.documentElement;
    const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    try { localStorage.setItem('quickapi-theme', next); } catch (e) { /* ignore */ }
  }
  $('#themeBtn').addEventListener('click', toggleTheme);

  document.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    const dialogOpen = !!document.querySelector('dialog[open]');

    if (mod && e.key === 'Enter' && !dialogOpen) { e.preventDefault(); send(); return; }
    if (mod && e.key.toLowerCase() === 's' && !dialogOpen) { e.preventDefault(); save(e.shiftKey); return; }
    if (e.key === 'Escape' && sending) { e.preventDefault(); QA.cancelRequest(); return; }
    if (dialogOpen) return;
    if (e.altKey && !mod) {
      const k = e.code; // e.code works even when Alt changes the character (Mac)
      if (k === 'KeyN') { e.preventDefault(); newRequest(); }
      if (k === 'KeyC') { e.preventDefault(); openCode(); }
      if (k === 'KeyE') { e.preventDefault(); openEnvs(); }
      if (k === 'KeyT') { e.preventDefault(); toggleTheme(); }
      return;
    }
    if (typing) return;
    if (e.key === '/') { e.preventDefault(); el.url.focus(); el.url.select(); }
    if (e.key === '?') { e.preventDefault(); QA.openDialog($('#keysDialog')); }
  });

  // Refresh "3 minutes ago" labels every minute
  setInterval(() => { if (sideView === 'history') renderSidebar(); }, 60000);

  // ---------- Start ----------
  QA.loadState();
  if (!document.documentElement.getAttribute('data-theme')) {
    document.documentElement.setAttribute('data-theme', matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  }
  renderEnvSelect();
  loadEditor();
  renderSidebar();
  renderEmpty();
})(window.QA);
