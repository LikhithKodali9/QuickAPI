/* ==========================================================================
   mock.js: the built-in "Sandbox" server.
   Any URL that starts with mock://practice is answered right here in the
   browser instead of going over the network. It behaves exactly like the
   Flask practice API in backend/app.py, so you can:
     - try QuickAPI with zero setup, and
     - switch the environment to "Local Flask API" later and get the same results.
   Data lives in memory, so it resets when you reload the page.
   ========================================================================== */
(function (QA) {
  'use strict';

  const SECRET_TOKEN = 'quickapi-secret-token';

  const SEED = [
    { id: 1, title: 'The Pragmatic Programmer', author: 'Andrew Hunt and David Thomas', year: 1999, genre: 'Programming', read: true },
    { id: 2, title: 'Clean Code', author: 'Robert C. Martin', year: 2008, genre: 'Programming', read: false },
    { id: 3, title: 'Eloquent JavaScript', author: 'Marijn Haverbeke', year: 2011, genre: 'JavaScript', read: false },
    { id: 4, title: 'Automate the Boring Stuff with Python', author: 'Al Sweigart', year: 2015, genre: 'Python', read: true },
    { id: 5, title: 'Head First Java', author: 'Kathy Sierra and Bert Bates', year: 2003, genre: 'Java', read: false },
  ];
  let books = QA.clone(SEED);
  let nextId = 6;

  const REASONS = { 200: 'OK', 201: 'Created', 204: 'No Content', 400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 405: 'Method Not Allowed', 409: 'Conflict', 415: 'Unsupported Media Type', 418: "I'm a teapot", 422: 'Unprocessable Entity', 429: 'Too Many Requests', 500: 'Internal Server Error', 502: 'Bad Gateway', 503: 'Service Unavailable' };

  /** Build a response object like a real server would send. */
  function reply(status, data, extraHeaders = {}) {
    const body = data === undefined ? '' : JSON.stringify(data, null, 2);
    const headers = Object.assign(
      { 'content-type': 'application/json', 'x-powered-by': 'QuickAPI Sandbox', date: new Date().toUTCString() },
      body ? { 'content-length': String(new TextEncoder().encode(body).length) } : {},
      extraHeaders
    );
    if (!body) delete headers['content-type'];
    return { status, statusText: REASONS[status] || '', headers, bodyText: body };
  }
  const error = (status, message) => reply(status, { error: message });

  /** Check the fields of a book. partial=true is for PATCH. */
  function validate(data, partial) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return 'Send a JSON object in the body.';
    if (!partial) {
      for (const f of ['title', 'author']) {
        if (typeof data[f] !== 'string' || !data[f].trim()) return `"${f}" is required and must be text.`;
      }
    }
    if ('title' in data && (typeof data.title !== 'string' || !data.title.trim())) return '"title" must be non-empty text.';
    if ('author' in data && (typeof data.author !== 'string' || !data.author.trim())) return '"author" must be non-empty text.';
    if ('year' in data && !Number.isInteger(data.year)) return '"year" must be a whole number, like 2008.';
    if ('read' in data && typeof data.read !== 'boolean') return '"read" must be true or false.';
    return null;
  }
  function pick(data) {
    const out = {};
    ['title', 'author', 'year', 'genre', 'read'].forEach((k) => { if (k in data) out[k] = typeof data[k] === 'string' ? data[k].trim() : data[k]; });
    return out;
  }

  /** Parse "?a=1&b=2" into { a: '1', b: '2' }. */
  function parseQuery(qs) {
    const out = {};
    new URLSearchParams(qs).forEach((v, k) => { out[k] = v; });
    return out;
  }

  /**
   * Handle one request.
   * req = { method, url, headers: { name: value }, body: string|null }
   */
  QA.mockFetch = async (req, signal) => {
    const rest = req.url.replace(/^mock:\/\/[^/?#]*/i, '');
    const [pathPart, queryPart = ''] = rest.split('?');
    const path = (pathPart || '/').replace(/\/+$/, '') || '/';
    const query = parseQuery(queryPart);
    const method = req.method;
    const lower = {};
    Object.keys(req.headers).forEach((k) => { lower[k.toLowerCase()] = req.headers[k]; });

    // A small, realistic delay so the loading state is visible.
    let delay = 90 + Math.random() * 180;
    if (path === '/api/slow') delay = Math.min(Math.max(parseFloat(query.seconds) || 2, 0), 10) * 1000;
    await new Promise((resolve, reject) => {
      const t = setTimeout(resolve, delay);
      if (signal) signal.addEventListener('abort', () => { clearTimeout(t); reject(new DOMException('Aborted', 'AbortError')); });
    });

    // Read the JSON body (if any)
    let json;
    const needsBody = ['POST', 'PUT', 'PATCH'].includes(method) && path.startsWith('/api/books');
    if (needsBody) {
      if (!(lower['content-type'] || '').includes('application/json')) {
        return error(415, 'Set the header Content-Type: application/json and send a JSON body.');
      }
      try { json = JSON.parse(req.body || ''); } catch (e) { return error(400, 'The body is not valid JSON.'); }
    }

    // ---------- Routes (same as backend/app.py) ----------
    if (path === '/' || path === '/api') {
      return reply(200, {
        name: 'QuickAPI Practice API',
        message: 'Welcome! Try the endpoints below.',
        endpoints: [
          'GET    /api/health',
          'GET    /api/books?q=&genre=&limit=',
          'GET    /api/books/<id>',
          'POST   /api/books',
          'PUT    /api/books/<id>',
          'PATCH  /api/books/<id>',
          'DELETE /api/books/<id>',
          'ANY    /api/echo',
          'GET    /api/slow?seconds=2',
          'ANY    /api/status/<code>',
          'GET    /api/secret  (needs Authorization: Bearer <token>)',
        ],
      });
    }

    if (path === '/api/health') return reply(200, { status: 'ok', books: books.length, time: new Date().toISOString() });

    if (path === '/api/books') {
      if (method === 'GET') {
        let list = books.slice();
        if (query.q) {
          const q = query.q.toLowerCase();
          list = list.filter((b) => b.title.toLowerCase().includes(q) || b.author.toLowerCase().includes(q) || (b.genre || '').toLowerCase().includes(q));
        }
        if (query.genre) list = list.filter((b) => (b.genre || '').toLowerCase() === query.genre.toLowerCase());
        const total = list.length;
        if (query.limit) {
          const n = parseInt(query.limit, 10);
          if (Number.isNaN(n) || n < 1) return error(400, '"limit" must be a positive number.');
          list = list.slice(0, n);
        }
        return reply(200, { count: list.length, total, books: list }, { 'x-total-count': String(total) });
      }
      if (method === 'POST') {
        const problem = validate(json, false);
        if (problem) return error(422, problem);
        const book = Object.assign({ id: nextId++, genre: '', read: false, year: null }, pick(json));
        books.push(book);
        return reply(201, book, { location: '/api/books/' + book.id });
      }
      return error(405, `${method} is not allowed on /api/books. Use GET or POST.`);
    }

    const m = path.match(/^\/api\/books\/(\d+)$/);
    if (m) {
      const id = Number(m[1]);
      const i = books.findIndex((b) => b.id === id);
      if (i === -1) return error(404, `No book with id ${id}.`);
      if (method === 'GET') return reply(200, books[i]);
      if (method === 'PUT') {
        const problem = validate(json, false);
        if (problem) return error(422, problem);
        books[i] = Object.assign({ id, genre: '', read: false, year: null }, pick(json));
        return reply(200, books[i]);
      }
      if (method === 'PATCH') {
        const problem = validate(json, true);
        if (problem) return error(422, problem);
        Object.assign(books[i], pick(json));
        return reply(200, books[i]);
      }
      if (method === 'DELETE') { books.splice(i, 1); return reply(204); }
      return error(405, `${method} is not allowed here.`);
    }

    if (path === '/api/echo') {
      let parsed = null;
      try { parsed = req.body ? JSON.parse(req.body) : null; } catch (e) { /* not JSON */ }
      return reply(200, { method, path, query, headers: req.headers, json: parsed, body: parsed ? null : req.body || null });
    }

    if (path === '/api/slow') return reply(200, { message: `Sorry for the wait! That took ${Math.round(delay / 100) / 10} seconds.` });

    const s = path.match(/^\/api\/status\/(\d{3})$/);
    if (s) {
      const code = Number(s[1]);
      if (code < 200 || code > 599) return error(400, 'Pick a status code between 200 and 599.');
      if (code === 204) return reply(204);
      return reply(code, { status: code, message: `You asked for a ${code}, so here it is.` });
    }

    if (path === '/api/secret') {
      const auth = lower.authorization || '';
      if (!auth.startsWith('Bearer ')) return error(401, 'Missing token. Add the header Authorization: Bearer <token> (use the Auth tab).');
      if (auth.slice(7) !== SECRET_TOKEN) return error(403, 'That token is wrong. Try {{token}} from the environment.');
      return reply(200, { secret: 'You found it! Tokens prove who you are without sending a password every time.' });
    }

    return error(404, `Nothing lives at ${path}. Try GET /api to see every endpoint.`);
  };

  QA.isMockUrl = (url) => /^mock:\/\//i.test(url);
})(window.QA);
