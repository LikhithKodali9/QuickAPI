/* ==========================================================================
   viewer.js: show a response nicely.
     - JSON as a colour-coded, collapsible tree
     - a path filter, like  books[0].title  or  books[*].author
     - raw text and a headers table
   Everything from the server is escaped with QA.esc() before it touches HTML.
   ========================================================================== */
(function (QA) {
  'use strict';

  const CHEVRON = '<svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>';
  const MAX_NODES = 4000; // past this, deep levels start collapsed so huge responses stay fast

  /** Colour one plain value (string, number, true/false/null). */
  function scalar(v) {
    if (v === null) return '<span class="j-null">null</span>';
    if (typeof v === 'string') return '<span class="j-s">' + QA.esc(JSON.stringify(v)) + '</span>';
    if (typeof v === 'number') return '<span class="j-n">' + v + '</span>';
    return '<span class="j-b">' + v + '</span>';
  }

  /**
   * Turn any JSON value into HTML, one line per entry.
   * Objects and arrays get a ▾ toggle and a "3 items" summary when folded.
   */
  QA.renderJsonTree = (value) => {
    let count = 0;
    function node(v, key, last, depth) {
      count++;
      const comma = last ? '' : '<span class="j-p">,</span>';
      const label = key === null ? '' : (typeof key === 'number' ? '' : '<span class="j-k">' + QA.esc(JSON.stringify(key)) + '</span><span class="j-p">: </span>');
      const isArr = Array.isArray(v);
      if (v === null || typeof v !== 'object') return '<div>' + label + scalar(v) + comma + '</div>';
      const entries = isArr ? v.map((x, i) => [i, x]) : Object.entries(v);
      const [open, close] = isArr ? ['[', ']'] : ['{', '}'];
      if (!entries.length) return '<div>' + label + '<span class="j-p">' + open + close + '</span>' + comma + '</div>';
      const summary = isArr ? entries.length + (entries.length === 1 ? ' item' : ' items') : entries.length + (entries.length === 1 ? ' key' : ' keys');
      const startClosed = count > MAX_NODES && depth > 1;
      const kids = entries.map(([k, x], i) => node(x, isArr ? i : k, i === entries.length - 1, depth + 1)).join('');
      return (
        '<div class="jn' + (startClosed ? ' closed' : '') + '">' +
        '<button class="jt" aria-label="Fold or unfold" aria-expanded="' + !startClosed + '">' + CHEVRON + '</button>' +
        label + '<span class="j-p">' + open + '</span>' +
        '<span class="jsum">' + summary + '</span>' +
        '<div class="jc">' + kids + '</div>' +
        '<span class="j-p">' + close + '</span>' + comma +
        '</div>'
      );
    }
    return '<div class="out json-root">' + node(value, null, true, 0) + '</div>';
  };

  /** Clicking ▾ (or the "3 items" text) folds/unfolds. Alt+click folds all children too. */
  QA.wireJsonTree = (container) => {
    container.addEventListener('click', (e) => {
      const btn = e.target.closest('.jt, .jsum');
      if (!btn) return;
      const n = btn.closest('.jn');
      const closed = n.classList.toggle('closed');
      n.querySelector('.jt').setAttribute('aria-expanded', String(!closed));
      if (e.altKey) n.querySelectorAll('.jn').forEach((c) => { c.classList.toggle('closed', closed); });
    });
  };

  /**
   * Follow a path into JSON data.
   *   "books[0].title"   -> one value
   *   "books[*].title"   -> a list with the title of every book
   *   "$.count" or ".count" also work.
   */
  QA.queryJson = (data, path) => {
    const p = path.trim().replace(/^\$/, '');
    if (!p) return data;
    const tokens = [];
    const re = /\.?([A-Za-z_$][\w$-]*)|\[(\d+|\*|-\d+)\]|\[["']([^"']+)["']\]/gy;
    let m;
    let pos = 0;
    while (pos < p.length) {
      re.lastIndex = pos;
      m = re.exec(p);
      if (!m) throw new Error('Could not read the path at "' + p.slice(pos) + '"');
      tokens.push(m[1] ?? m[3] ?? m[2]);
      pos = re.lastIndex;
    }
    let results = [data];
    let spread = false;
    for (const t of tokens) {
      const next = [];
      for (const cur of results) {
        if (cur == null || typeof cur !== 'object') continue;
        if (t === '*') { (Array.isArray(cur) ? cur : Object.values(cur)).forEach((x) => next.push(x)); spread = true; }
        else if (Array.isArray(cur) && /^-?\d+$/.test(t)) { const i = Number(t); const v = cur[i < 0 ? cur.length + i : i]; if (v !== undefined) next.push(v); }
        else if (Object.prototype.hasOwnProperty.call(cur, t)) next.push(cur[t]);
      }
      results = next;
    }
    if (!results.length) throw new Error('Nothing matches that path');
    return spread ? results : results[0];
  };

  /** Response headers as a small table. */
  QA.renderHeaders = (headers) => {
    const rows = Object.entries(headers).sort(([a], [b]) => a.localeCompare(b));
    if (!rows.length) return '<div class="no-content">No headers to show.</div>';
    return (
      '<table class="headers-table"><tbody>' +
      rows.map(([k, v]) => '<tr><th scope="row">' + QA.esc(k) + '</th><td>' + QA.esc(v) + '</td></tr>').join('') +
      '</tbody></table>' +
      '<p class="res-note">Browsers only let pages read some headers from other websites. A server can show more by sending <code>Access-Control-Expose-Headers</code>.</p>'
    );
  };
})(window.QA);
