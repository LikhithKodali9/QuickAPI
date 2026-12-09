/* ==========================================================================
   store.js: everything QuickAPI remembers, saved in localStorage.
     - the request you're editing (so a refresh doesn't lose it)
     - history (last 60 requests you sent)
     - collections (folders of saved requests)
     - environments (sets of {{variables}})
   ========================================================================== */
(function (QA) {
  'use strict';

  const KEYS = {
    draft: 'quickapi-draft',
    history: 'quickapi-history',
    collections: 'quickapi-collections',
    envs: 'quickapi-envs',
    activeEnv: 'quickapi-active-env',
    seeded: 'quickapi-seeded',
  };
  const HISTORY_LIMIT = 60;

  /** A blank request. Every request in the app has this shape. */
  QA.blankRequest = () => ({
    name: 'Untitled request',
    method: 'GET',
    url: '',
    params: [],   // [{ on: true, key: 'q', value: 'java' }]
    headers: [],
    bodyType: 'none', // none | json | text | form
    body: '',
    form: [],
    auth: { type: 'none', token: '', username: '', password: '', key: 'X-API-Key', value: '', addTo: 'header' },
  });

  /** Make sure an object loaded from storage or a file has every field. */
  QA.normalizeRequest = (r = {}) => {
    const base = QA.blankRequest();
    const out = Object.assign(base, r);
    out.auth = Object.assign(QA.blankRequest().auth, r.auth || {});
    ['params', 'headers', 'form'].forEach((k) => {
      out[k] = Array.isArray(out[k]) ? out[k].map((p) => ({ on: p.on !== false, key: String(p.key || ''), value: String(p.value ?? '') })) : [];
    });
    out.method = String(out.method || 'GET').toUpperCase();
    return out;
  };

  /* ---------- Default data shown on first visit ---------- */
  function defaultEnvs() {
    return [
      {
        id: 'env-sandbox', name: 'Sandbox (in browser)',
        vars: [
          { on: true, key: 'baseUrl', value: 'mock://practice' },
          { on: true, key: 'token', value: 'quickapi-secret-token' },
        ],
      },
      {
        id: 'env-local', name: 'Local Flask API',
        vars: [
          { on: true, key: 'baseUrl', value: 'http://127.0.0.1:5000' },
          { on: true, key: 'token', value: 'quickapi-secret-token' },
        ],
      },
    ];
  }

  function defaultCollections() {
    const r = (name, method, url, extra = {}) => Object.assign(QA.blankRequest(), { id: QA.uid(), name, method, url }, extra);
    return [
      {
        id: QA.uid(), name: 'Practice API: Books', open: true,
        requests: [
          r('List all books', 'GET', '{{baseUrl}}/api/books'),
          r('Search books', 'GET', '{{baseUrl}}/api/books?q=java&limit=5', { params: [{ on: true, key: 'q', value: 'java' }, { on: true, key: 'limit', value: '5' }] }),
          r('Get one book', 'GET', '{{baseUrl}}/api/books/1'),
          r('Add a book', 'POST', '{{baseUrl}}/api/books', {
            headers: [{ on: true, key: 'Content-Type', value: 'application/json' }],
            bodyType: 'json',
            body: '{\n  "title": "Dune",\n  "author": "Frank Herbert",\n  "year": 1965,\n  "genre": "Science fiction"\n}',
          }),
          r('Replace a book', 'PUT', '{{baseUrl}}/api/books/2', {
            headers: [{ on: true, key: 'Content-Type', value: 'application/json' }],
            bodyType: 'json',
            body: '{\n  "title": "Clean Code",\n  "author": "Robert C. Martin",\n  "year": 2008,\n  "genre": "Programming",\n  "read": true\n}',
          }),
          r('Mark as read', 'PATCH', '{{baseUrl}}/api/books/3', {
            headers: [{ on: true, key: 'Content-Type', value: 'application/json' }],
            bodyType: 'json', body: '{\n  "read": true\n}',
          }),
          r('Delete a book', 'DELETE', '{{baseUrl}}/api/books/5'),
        ],
      },
      {
        id: QA.uid(), name: 'Practice API: Playground', open: false,
        requests: [
          r('Echo my request', 'POST', '{{baseUrl}}/api/echo?hello=world', {
            params: [{ on: true, key: 'hello', value: 'world' }],
            headers: [{ on: true, key: 'X-Demo', value: 'QuickAPI' }],
            bodyType: 'json', body: '{\n  "message": "Hi there"\n}',
          }),
          r('Secret (needs a token)', 'GET', '{{baseUrl}}/api/secret', {
            auth: Object.assign(QA.blankRequest().auth, { type: 'bearer', token: '{{token}}' }),
          }),
          r('Slow response (2 s)', 'GET', '{{baseUrl}}/api/slow?seconds=2', { params: [{ on: true, key: 'seconds', value: '2' }] }),
          r('Pretend error 500', 'GET', '{{baseUrl}}/api/status/500'),
          r('Not found 404', 'GET', '{{baseUrl}}/api/books/999'),
        ],
      },
    ];
  }

  /* ---------- Load everything (or create defaults) ---------- */
  QA.state = {
    draft: null,       // the request in the editor
    source: null,      // { colId, reqId } if the draft came from a collection
    history: [],
    collections: [],
    envs: [],
    activeEnvId: null,
  };

  QA.loadState = () => {
    const s = QA.state;
    const seeded = QA.storage.get(KEYS.seeded, false);
    s.envs = QA.storage.get(KEYS.envs, null) || defaultEnvs();
    s.collections = QA.storage.get(KEYS.collections, null) || (seeded ? [] : defaultCollections());
    s.history = QA.storage.get(KEYS.history, []);
    s.activeEnvId = QA.storage.get(KEYS.activeEnv, s.envs[0] && s.envs[0].id);
    const draft = QA.storage.get(KEYS.draft, null);
    s.draft = QA.normalizeRequest(draft ? draft.request : s.collections[0] ? s.collections[0].requests[0] : {});
    s.source = draft ? draft.source : s.collections[0] ? { colId: s.collections[0].id, reqId: s.collections[0].requests[0].id } : null;
    s.isFirstVisit = !seeded;
    if (!seeded) { QA.storage.set(KEYS.seeded, true); QA.saveAll(); }
  };

  QA.saveDraft = () => QA.storage.set(KEYS.draft, { request: QA.state.draft, source: QA.state.source });
  QA.saveCollections = () => QA.storage.set(KEYS.collections, QA.state.collections);
  QA.saveHistory = () => QA.storage.set(KEYS.history, QA.state.history);
  QA.saveEnvs = () => { QA.storage.set(KEYS.envs, QA.state.envs); QA.storage.set(KEYS.activeEnv, QA.state.activeEnvId); };
  QA.saveAll = () => { QA.saveDraft(); QA.saveCollections(); QA.saveHistory(); QA.saveEnvs(); };

  /* ---------- History ---------- */
  QA.addHistory = (request, result) => {
    QA.state.history.unshift({
      id: QA.uid(),
      at: Date.now(),
      request: QA.clone(request),
      status: result.status || 0,
      timeMs: Math.round(result.timeMs || 0),
    });
    QA.state.history.length = Math.min(QA.state.history.length, HISTORY_LIMIT);
    QA.saveHistory();
  };

  /* ---------- Collections ---------- */
  QA.findCollection = (id) => QA.state.collections.find((c) => c.id === id);
  QA.findSaved = (colId, reqId) => {
    const col = QA.findCollection(colId);
    return col ? col.requests.find((r) => r.id === reqId) : null;
  };

  /* ---------- Environments ---------- */
  QA.activeEnv = () => QA.state.envs.find((e) => e.id === QA.state.activeEnvId) || null;

  /** All enabled variables of the active environment as { name: value }. */
  QA.activeVars = () => {
    const env = QA.activeEnv();
    const vars = {};
    if (env) env.vars.forEach((v) => { if (v.on && v.key.trim()) vars[v.key.trim()] = v.value; });
    return vars;
  };

  /* ---------- Export / import ---------- */
  QA.exportData = () => ({
    app: 'QuickAPI',
    version: 1,
    exportedAt: new Date().toISOString(),
    collections: QA.state.collections,
    environments: QA.state.envs,
  });
})(window.QA);
