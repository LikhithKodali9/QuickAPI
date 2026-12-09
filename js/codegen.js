/* ==========================================================================
   codegen.js: write the current request as code you can paste anywhere.
   Languages: cURL, JavaScript (fetch), Python (requests), Java (HttpClient).
   ========================================================================== */
(function (QA) {
  'use strict';

  /** Try to read the body as JSON (returns undefined if it isn't). */
  function jsonBody(built) {
    if (!built.body) return undefined;
    const ct = Object.keys(built.headers).find((k) => k.toLowerCase() === 'content-type');
    if (ct && !/json/i.test(built.headers[ct])) return undefined;
    try { return JSON.parse(built.body); } catch (e) { return undefined; }
  }
  const indent = (text, pad) => text.split('\n').map((l, i) => (i ? pad + l : l)).join('\n');
  const dq = (s) => JSON.stringify(String(s)); // a safe "double quoted" string

  /* ---------- cURL ---------- */
  function curl(b) {
    const sq = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";
    const lines = [`curl -X ${b.method} ${sq(b.url)}`];
    if (b.method === 'GET') lines[0] = `curl ${sq(b.url)}`;
    if (b.method === 'HEAD') lines[0] = `curl -I ${sq(b.url)}`;
    Object.entries(b.headers).forEach(([k, v]) => lines.push(`  -H ${sq(k + ': ' + v)}`));
    if (b.body) {
      const j = jsonBody(b);
      lines.push(`  --data-raw ${sq(j !== undefined ? JSON.stringify(j) : b.body)}`);
    }
    return lines.join(' \\\n');
  }

  /* ---------- JavaScript (fetch) ---------- */
  function js(b) {
    const opts = [`  method: ${dq(b.method)},`];
    const hs = Object.entries(b.headers);
    if (hs.length) opts.push('  headers: {\n' + hs.map(([k, v]) => `    ${dq(k)}: ${dq(v)},`).join('\n') + '\n  },');
    const j = jsonBody(b);
    if (j !== undefined) opts.push(`  body: JSON.stringify(${indent(JSON.stringify(j, null, 2), '  ')}),`);
    else if (b.body) opts.push(`  body: ${dq(b.body)},`);
    const reads = b.method === 'HEAD' ? '' : '// Use response.json() for JSON, or response.text() for anything else.\nconst text = await response.text();\nconsole.log(text);';
    return `// Works in the browser console and in Node.js 18+ (save as .mjs for top-level await).
const response = await fetch(${dq(b.url)}, {
${opts.join('\n')}
});

console.log(response.status, response.statusText);
${reads}`;
  }

  /* ---------- Python (requests) ---------- */
  function toPython(v, pad = '') {
    if (v === null) return 'None';
    if (v === true) return 'True';
    if (v === false) return 'False';
    if (typeof v === 'number') return String(v);
    if (typeof v === 'string') return JSON.stringify(v);
    const inner = pad + '    ';
    if (Array.isArray(v)) return v.length ? '[\n' + v.map((x) => inner + toPython(x, inner)).join(',\n') + '\n' + pad + ']' : '[]';
    const keys = Object.keys(v);
    return keys.length ? '{\n' + keys.map((k) => inner + JSON.stringify(k) + ': ' + toPython(v[k], inner)).join(',\n') + '\n' + pad + '}' : '{}';
  }
  function python(b) {
    const out = ['# pip install requests', 'import requests', '', `url = ${dq(b.url)}`];
    const args = ['url'];
    const hs = { ...b.headers };
    const j = jsonBody(b);
    // requests sets Content-Type for json= automatically, so we can drop it.
    if (j !== undefined) Object.keys(hs).forEach((k) => { if (k.toLowerCase() === 'content-type' && /application\/json/i.test(hs[k])) delete hs[k]; });
    if (Object.keys(hs).length) { out.push(`headers = ${toPython(hs)}`); args.push('headers=headers'); }
    if (j !== undefined) { out.push(`payload = ${toPython(j)}`); args.push('json=payload'); }
    else if (b.body) { out.push(`data = ${dq(b.body)}`); args.push('data=data'); }
    args.push('timeout=30');
    const fn = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].includes(b.method) ? b.method.toLowerCase() : null;
    out.push('');
    out.push(fn ? `response = requests.${fn}(${args.join(', ')})` : `response = requests.request(${dq(b.method)}, ${args.join(', ')})`);
    out.push('', 'print(response.status_code, response.reason)', "print(response.text)  # or response.json() for JSON");
    return out.join('\n');
  }

  /* ---------- Java (java.net.http, Java 11+) ---------- */
  function java(b) {
    const j = jsonBody(b);
    const bodyText = j !== undefined ? JSON.stringify(j, null, 2) : b.body;
    const lines = [];
    lines.push('import java.net.URI;', 'import java.net.http.HttpClient;', 'import java.net.http.HttpRequest;', 'import java.net.http.HttpResponse;', '');
    lines.push('public class Main {', '    public static void main(String[] args) throws Exception {', '        HttpClient client = HttpClient.newHttpClient();', '');
    if (bodyText) {
      // A text block (Java 15+) keeps JSON readable without escaping every quote.
      const safe = bodyText.replace(/\\/g, '\\\\').replace(/"""/g, '\\"""');
      lines.push('        String body = """', safe.split('\n').map((l) => '            ' + l).join('\n'), '            """;', '');
    }
    lines.push('        HttpRequest request = HttpRequest.newBuilder()', `                .uri(URI.create(${dq(b.url)}))`);
    // Java refuses to let you set a few headers itself (Host, Content-Length...).
    const restricted = /^(host|content-length|connection|upgrade|expect)$/i;
    Object.entries(b.headers).forEach(([k, v]) => { if (!restricted.test(k)) lines.push(`                .header(${dq(k)}, ${dq(v)})`); });
    const pub = bodyText ? 'HttpRequest.BodyPublishers.ofString(body)' : 'HttpRequest.BodyPublishers.noBody()';
    if (b.method === 'GET' && !bodyText) lines.push('                .GET()');
    else if (b.method === 'DELETE' && !bodyText) lines.push('                .DELETE()');
    else if (b.method === 'POST' || b.method === 'PUT') lines.push(`                .${b.method}(${pub})`);
    else lines.push(`                .method(${dq(b.method)}, ${pub})`);
    lines.push('                .build();', '');
    lines.push('        HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());');
    lines.push('        System.out.println(response.statusCode());', '        System.out.println(response.body());', '    }', '}');
    return lines.join('\n');
  }

  QA.generateCode = (lang, built) => ({ curl, js, python, java }[lang] || curl)(built);

  /* ---------- A tiny syntax highlighter for the code box ---------- */
  const KEYWORDS = {
    js: 'const|let|await|async|new|return|function|true|false|null',
    python: 'import|from|as|True|False|None|def|return|print',
    java: 'import|public|class|static|void|throws|new|String|return',
    curl: 'curl',
  };
  QA.highlightCode = (code, lang) => {
    const kw = KEYWORDS[lang] || '';
    const comment = lang === 'python' ? '#.*' : lang === 'curl' ? '(?!)' : '\\/\\/.*';
    const re = new RegExp(
      '("""[\\s\\S]*?""")|(' + comment + ')|("(?:\\\\.|[^"\\\\])*"|\'(?:[^\'])*\')|(' + (lang === 'curl' ? '\\s-{1,2}[a-zA-Z-]+' : '(?!)') + ')|\\b(\\d+(?:\\.\\d+)?)\\b|\\b(' + kw + ')\\b|(\\.?[A-Za-z_]\\w*)(?=\\()',
      'g'
    );
    let html = '';
    let last = 0;
    code.replace(re, (m, block, com, str, flag, num, key, fn, idx) => {
      html += QA.esc(code.slice(last, idx));
      const cls = block || str ? 'c-s' : com ? 'c-c' : flag ? 'c-k' : num ? 'c-n' : key ? 'c-k' : 'c-f';
      html += `<span class="${cls}">${QA.esc(m)}</span>`;
      last = idx + m.length;
      return m;
    });
    return html + QA.esc(code.slice(last));
  };
})(window.QA);
