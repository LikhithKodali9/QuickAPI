/* ==========================================================================
   importers.js: bring requests in from other places.
     - cURL commands (paste one into the URL box!)
     - Postman collections (v2.0 / v2.1 JSON)
     - QuickAPI's own export files
   ========================================================================== */
(function (QA) {
  'use strict';

  /**
   * Split a shell command into words, respecting quotes and backslashes.
   *   curl -H 'A: b' "x y"  ->  ['curl', '-H', 'A: b', 'x y']
   */
  function shellWords(cmd) {
    const words = [];
    let cur = '';
    let quote = null;
    let has = false;
    const s = cmd.replace(/\\\r?\n/g, ' '); // join "line \" continuations
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (quote) {
        if (c === quote) quote = null;
        else if (c === '\\' && quote === '"' && i + 1 < s.length) cur += s[++i];
        else cur += c;
      } else if (c === "'" || c === '"') { quote = c; has = true; }
      else if (c === '\\' && i + 1 < s.length) { cur += s[++i]; has = true; }
      else if (/\s/.test(c)) { if (has || cur) { words.push(cur); cur = ''; has = false; } }
      else { cur += c; has = true; }
    }
    if (has || cur) words.push(cur);
    return words;
  }

  QA.looksLikeCurl = (text) => /^\s*curl\s/i.test(text);

  /** Turn a cURL command into a QuickAPI request. Throws if it can't. */
  QA.parseCurl = (cmd) => {
    const w = shellWords(cmd.trim());
    if (!w.length || w[0].toLowerCase() !== 'curl') throw new Error('That does not start with "curl".');
    const req = QA.blankRequest();
    req.name = 'Imported from cURL';
    let method = null;
    const data = [];
    let isJsonFlag = false;
    for (let i = 1; i < w.length; i++) {
      const a = w[i];
      const next = () => w[++i] ?? '';
      if (a === '-X' || a === '--request') method = next().toUpperCase();
      else if (a === '-H' || a === '--header') {
        const h = next();
        const c = h.indexOf(':');
        if (c > 0) req.headers.push({ on: true, key: h.slice(0, c).trim(), value: h.slice(c + 1).trim() });
      } else if (['-d', '--data', '--data-raw', '--data-binary', '--data-ascii', '--data-urlencode'].includes(a)) data.push(next());
      else if (a === '--json') { data.push(next()); isJsonFlag = true; }
      else if (a === '-u' || a === '--user') {
        const [u, ...p] = next().split(':');
        req.auth = Object.assign(req.auth, { type: 'basic', username: u, password: p.join(':') });
      } else if (a === '--url') req.url = next();
      else if (a === '-A' || a === '--user-agent') req.headers.push({ on: true, key: 'User-Agent', value: next() });
      else if (a === '-I' || a === '--head') method = 'HEAD';
      else if (/^-X[A-Z]+$/.test(a)) method = a.slice(2);
      else if (['-o', '--output', '-e', '--referer', '-b', '--cookie', '-m', '--max-time', '--connect-timeout'].includes(a)) next();
      else if (!a.startsWith('-') && !req.url) req.url = a;
    }
    if (!req.url) throw new Error('No URL found in the cURL command.');

    // Pull "Authorization: Bearer x" out into the Auth tab, it's nicer to edit.
    const authIdx = req.headers.findIndex((h) => /^authorization$/i.test(h.key) && /^bearer\s/i.test(h.value));
    if (authIdx > -1) {
      req.auth = Object.assign(req.auth, { type: 'bearer', token: req.headers[authIdx].value.replace(/^bearer\s+/i, '') });
      req.headers.splice(authIdx, 1);
    }

    if (data.length) {
      const body = data.join('&');
      const ctype = (req.headers.find((h) => /^content-type$/i.test(h.key)) || {}).value || '';
      let isJson = isJsonFlag || /json/i.test(ctype);
      if (!isJson) { try { JSON.parse(body); isJson = /^\s*[[{]/.test(body); } catch (e) { /* not json */ } }
      if (isJson) {
        req.bodyType = 'json';
        try { req.body = JSON.stringify(JSON.parse(body), null, 2); } catch (e) { req.body = body; }
        if (!ctype) req.headers.push({ on: true, key: 'Content-Type', value: 'application/json' });
      } else if (/x-www-form-urlencoded/i.test(ctype) || (!ctype && /^[^=\s]+=/.test(body))) {
        req.bodyType = 'form';
        req.form = body.split('&').map((p) => { const [k, ...v] = p.split('='); return { on: true, key: decodeURIComponent(k), value: decodeURIComponent(v.join('=')) }; });
        req.headers = req.headers.filter((h) => !/^content-type$/i.test(h.key));
      } else {
        req.bodyType = 'text';
        req.body = body;
      }
    }
    req.method = method || (data.length ? 'POST' : 'GET');
    req.params = QA.splitUrl(req.url).pairs.map(([k, v]) => ({ on: true, key: k, value: v }));
    return req;
  };

  /* ---------- Postman ---------- */
  function fromPostmanItem(item) {
    const r = item.request || {};
    const req = QA.blankRequest();
    req.id = QA.uid();
    req.name = item.name || 'Request';
    req.method = (r.method || 'GET').toUpperCase();
    req.url = typeof r.url === 'string' ? r.url : (r.url && r.url.raw) || '';
    req.params = QA.splitUrl(req.url).pairs.map(([k, v]) => ({ on: true, key: k, value: v }));
    req.headers = (r.header || []).map((h) => ({ on: !h.disabled, key: h.key || '', value: h.value || '' }));
    const b = r.body || {};
    if (b.mode === 'raw' && b.raw) {
      const lang = b.options && b.options.raw && b.options.raw.language;
      req.bodyType = lang === 'json' || /^\s*[[{]/.test(b.raw) ? 'json' : 'text';
      req.body = b.raw;
    } else if (b.mode === 'urlencoded') {
      req.bodyType = 'form';
      req.form = (b.urlencoded || []).map((f) => ({ on: !f.disabled, key: f.key || '', value: f.value || '' }));
    }
    const a = r.auth;
    const val = (list, key) => ((list || []).find((x) => x.key === key) || {}).value || '';
    if (a && a.type === 'bearer') req.auth = Object.assign(req.auth, { type: 'bearer', token: val(a.bearer, 'token') });
    if (a && a.type === 'basic') req.auth = Object.assign(req.auth, { type: 'basic', username: val(a.basic, 'username'), password: val(a.basic, 'password') });
    if (a && a.type === 'apikey') req.auth = Object.assign(req.auth, { type: 'apikey', key: val(a.apikey, 'key'), value: val(a.apikey, 'value'), addTo: val(a.apikey, 'in') === 'query' ? 'query' : 'header' });
    return req;
  }
  function flattenPostman(items, prefix, out) {
    (items || []).forEach((it) => {
      if (it.item) flattenPostman(it.item, prefix + (it.name || 'Folder') + ' / ', out);
      else if (it.request) { const r = fromPostmanItem(it); r.name = prefix + r.name; out.push(r); }
    });
    return out;
  }

  /**
   * Work out what kind of text was imported and convert it.
   * Returns { collections: [...], envs: [...], request: obj|null, kind: 'text' }
   */
  QA.importText = (text) => {
    const trimmed = text.trim();
    if (!trimmed) throw new Error('Nothing to import.');
    if (QA.looksLikeCurl(trimmed)) return { kind: 'cURL command', request: QA.parseCurl(trimmed), collections: [], envs: [] };

    let data;
    try { data = JSON.parse(trimmed); } catch (e) { throw new Error('This is not valid JSON or a cURL command.'); }

    // QuickAPI export
    if (data && data.app === 'QuickAPI') {
      const collections = (data.collections || []).map((c) => ({
        id: QA.uid(), name: String(c.name || 'Imported'), open: true,
        requests: (c.requests || []).map((r) => Object.assign(QA.normalizeRequest(r), { id: QA.uid() })),
      }));
      const envs = (data.environments || []).map((e) => ({
        id: QA.uid(), name: String(e.name || 'Imported env'),
        vars: (e.vars || []).map((v) => ({ on: v.on !== false, key: String(v.key || ''), value: String(v.value ?? '') })),
      }));
      return { kind: 'QuickAPI export', collections, envs, request: null };
    }

    // Postman collection
    if (data && data.info && Array.isArray(data.item)) {
      const requests = flattenPostman(data.item, '', []);
      const collection = { id: QA.uid(), name: data.info.name || 'Postman import', open: true, requests };
      const envs = Array.isArray(data.variable) && data.variable.length
        ? [{ id: QA.uid(), name: (data.info.name || 'Postman') + ' variables', vars: data.variable.map((v) => ({ on: true, key: v.key, value: String(v.value ?? '') })) }]
        : [];
      return { kind: 'Postman collection', collections: [collection], envs, request: null };
    }

    throw new Error('Unknown format. Use a QuickAPI export, a Postman collection or a cURL command.');
  };
})(window.QA);
