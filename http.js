/* ==========================================================================
   http.js: turns the request you built in the editor into a real HTTP call.
     1. replace {{variables}} with values from the active environment
     2. add query params, auth and headers
     3. send it with fetch() (or the built-in sandbox) and time it
   ========================================================================== */
(function (QA) {
  'use strict';

  const VAR_RE = /\{\{\s*([\w.-]+)\s*\}\}/g;

  /** Replace every {{name}} in text. Unknown names are left as they are. */
  QA.resolveVars = (text, vars) =>
    String(text ?? '').replace(VAR_RE, (whole, name) => (name in vars ? vars[name] : whole));

  /** List the {{names}} used in some text. */
  QA.findVars = (text) => Array.from(String(text || '').matchAll(VAR_RE), (m) => m[1]);

  /** decodeURIComponent that never throws on a stray "%". */
  const safeDecode = (s) => { try { return decodeURIComponent(s.replace(/\+/g, ' ')); } catch (e) { return s; } };

  /* ---------- Keep URL and Params tab in sync ---------- */

  /** "https://x.com/a?q=1&b" -> { base: 'https://x.com/a', pairs: [['q','1'],['b','']] } */
  QA.splitUrl = (url) => {
    const hashless = url.split('#')[0];
    const i = hashless.indexOf('?');
    if (i === -1) return { base: hashless, pairs: [] };
    const pairs = hashless.slice(i + 1).split('&').filter(Boolean).map((part) => {
      const eq = part.indexOf('=');
      return eq === -1 ? [part, ''] : [part.slice(0, eq), part.slice(eq + 1)];
    });
    return { base: hashless.slice(0, i), pairs };
  };

  /** Build "base?key=value&..." from the enabled params (not encoded yet: we show it as you typed it). */
  QA.joinUrl = (base, params) => {
    const on = params.filter((p) => p.on && p.key);
    return on.length ? base + '?' + on.map((p) => (p.value === '' ? p.key : p.key + '=' + p.value)).join('&') : base;
  };

  /* ---------- Build the final request ---------- */

  /**
   * Returns everything needed to send the request, with variables filled in:
   *   { method, url, headers: {..}, body, missingVars: [...] }
   * Also used by the code generator, so the code matches what's sent.
   */
  QA.buildRequest = (draft, vars = QA.activeVars()) => {
    const missing = new Set();
    const fill = (text) => {
      QA.findVars(text).forEach((n) => { if (!(n in vars)) missing.add(n); });
      return QA.resolveVars(text, vars);
    };

    // URL: fill variables, add "https://" if the protocol is missing, encode each query value.
    let raw = fill(draft.url.trim());
    if (raw && !/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = (/^(localhost|127\.)/.test(raw) ? 'http://' : 'https://') + raw;
    const { base, pairs } = QA.splitUrl(raw);
    const query = pairs.map(([k, v]) => [safeDecode(k), safeDecode(v)]);

    const headers = {};
    draft.headers.forEach((h) => { if (h.on && h.key.trim()) headers[fill(h.key.trim())] = fill(h.value); });

    // Authentication
    const a = draft.auth;
    if (a.type === 'bearer' && a.token) headers.Authorization = 'Bearer ' + fill(a.token);
    if (a.type === 'basic' && (a.username || a.password)) {
      // btoa only handles Latin-1, so encode UTF-8 first.
      const bytes = new TextEncoder().encode(fill(a.username) + ':' + fill(a.password));
      headers.Authorization = 'Basic ' + btoa(String.fromCharCode(...bytes));
    }
    if (a.type === 'apikey' && a.key) {
      if (a.addTo === 'query') query.push([fill(a.key), fill(a.value)]);
      else headers[fill(a.key)] = fill(a.value);
    }

    // Body
    let body = null;
    const canHaveBody = !['GET', 'HEAD'].includes(draft.method);
    const hasHeader = (name) => Object.keys(headers).some((k) => k.toLowerCase() === name.toLowerCase());
    if (canHaveBody && draft.bodyType === 'json' && draft.body.trim()) {
      body = fill(draft.body);
      if (!hasHeader('Content-Type')) headers['Content-Type'] = 'application/json';
    } else if (canHaveBody && draft.bodyType === 'text' && draft.body) {
      body = fill(draft.body);
      if (!hasHeader('Content-Type')) headers['Content-Type'] = 'text/plain';
    } else if (canHaveBody && draft.bodyType === 'form') {
      const pairsF = draft.form.filter((f) => f.on && f.key).map((f) => encodeURIComponent(fill(f.key)) + '=' + encodeURIComponent(fill(f.value)));
      if (pairsF.length) {
        body = pairsF.join('&');
        if (!hasHeader('Content-Type')) headers['Content-Type'] = 'application/x-www-form-urlencoded';
      }
    }

    const qs = query.map(([k, v]) => encodeURIComponent(k) + (v === '' ? '' : '=' + encodeURIComponent(v))).join('&');
    return { method: draft.method, url: qs ? base + '?' + qs : base, headers, body, missingVars: [...missing] };
  };

  /* ---------- Send ---------- */

  let controller = null;

  /** Cancel the request that is running (if any). */
  QA.cancelRequest = () => { if (controller) controller.abort('cancelled'); };

  /**
   * Send the request. Always resolves (never throws) with:
   *   { ok, status, statusText, headers, timeMs, size, bodyText, blobUrl, contentType, error }
   */
  QA.send = async (built) => {
    controller = new AbortController();
    const timeout = setTimeout(() => controller.abort('timeout'), 30000);
    const start = performance.now();
    try {
      // 1. Built-in sandbox
      if (QA.isMockUrl(built.url)) {
        let res;
        if (built.method === 'OPTIONS') {
          res = { status: 204, statusText: 'No Content', headers: { allow: 'GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS' }, bodyText: '' };
        } else {
          res = await QA.mockFetch(Object.assign({}, built, { method: built.method === 'HEAD' ? 'GET' : built.method }), controller.signal);
          if (built.method === 'HEAD') res.bodyText = '';
        }
        const timeMs = performance.now() - start;
        return Object.assign({ ok: true, timeMs, size: new TextEncoder().encode(res.bodyText).length, contentType: res.headers['content-type'] || '' }, res);
      }

      // 2. A real network request
      const res = await fetch(built.url, {
        method: built.method,
        headers: built.headers,
        body: built.body,
        signal: controller.signal,
      });
      const blob = await res.blob();
      const timeMs = performance.now() - start;
      const headers = {};
      res.headers.forEach((v, k) => { headers[k] = v; });
      const contentType = headers['content-type'] || blob.type || '';
      const isImage = /^image\//.test(contentType);
      return {
        ok: true,
        status: res.status,
        statusText: res.statusText,
        headers,
        timeMs,
        size: blob.size,
        contentType,
        bodyText: isImage ? '' : await blob.text(),
        blobUrl: isImage ? URL.createObjectURL(blob) : null,
      };
    } catch (err) {
      const reason = controller.signal.reason;
      return { ok: false, timeMs: performance.now() - start, error: reason === 'timeout' ? 'timeout' : err.name === 'AbortError' || reason === 'cancelled' ? 'cancelled' : 'network', message: err.message };
    } finally {
      clearTimeout(timeout);
      controller = null;
    }
  };

  /* ---------- Human-friendly status codes ---------- */
  QA.STATUS_TEXT = {
    200: ['OK', 'Success. The server sent back what you asked for.'],
    201: ['Created', 'Success. A new item was created on the server.'],
    202: ['Accepted', 'The server accepted the request and will finish it later.'],
    204: ['No Content', 'Success, and there is nothing to send back. Common after a DELETE.'],
    301: ['Moved Permanently', 'This address has moved for good. Look at the Location header.'],
    302: ['Found', 'Temporarily redirected to another address.'],
    304: ['Not Modified', 'Nothing changed since last time, so use your cached copy.'],
    400: ['Bad Request', 'The server could not understand the request. Check the body and params.'],
    401: ['Unauthorized', 'You need to log in. Add a token or key in the Auth tab.'],
    403: ['Forbidden', 'The server knows who you are, but you are not allowed to do this.'],
    404: ['Not Found', 'Nothing exists at this address. Check the URL and the id.'],
    405: ['Method Not Allowed', 'This URL exists, but not with this method. Try another one.'],
    408: ['Request Timeout', 'The server got tired of waiting for the request.'],
    409: ['Conflict', 'The request clashes with the current state, for example a duplicate.'],
    415: ['Unsupported Media Type', 'Wrong body format. Usually you need Content-Type: application/json.'],
    418: ["I'm a teapot", 'A joke status from 1998. The server refuses to brew coffee.'],
    422: ['Unprocessable Entity', 'The JSON was valid but some values were wrong. Read the error message.'],
    429: ['Too Many Requests', 'Slow down: you hit a rate limit. Wait a bit and try again.'],
    500: ['Internal Server Error', 'Something broke on the server. It is not your fault (probably).'],
    502: ['Bad Gateway', 'A server in the middle got a bad answer from the next one.'],
    503: ['Service Unavailable', 'The server is down or overloaded right now.'],
    504: ['Gateway Timeout', 'A server in the middle waited too long for an answer.'],
  };
  QA.describeStatus = (code, fallbackText) => {
    const known = QA.STATUS_TEXT[code];
    if (known) return { name: known[0], explain: known[1] };
    const family = { 2: 'Success.', 3: 'Redirect.', 4: 'Something is wrong with the request.', 5: 'Something went wrong on the server.' }[String(code)[0]] || '';
    return { name: fallbackText || '', explain: family };
  };
})(window.QA);
