# 🧭 Step-by-step guide: building and publishing QuickAPI

This guide explains how every part of QuickAPI works, in the order you'd build it, and then how to put it on GitHub with a free live link. Read it with the code open beside you: every file also has comments explaining what each part does.

---

## Part 1: Get set up (10 minutes)

You need:

1. **A code editor**: [VS Code](https://code.visualstudio.com/) is free and great.
2. **A browser**: Chrome, Edge or Firefox.
3. **Python 3.9+** (only for the practice API): https://www.python.org/downloads/ (on Windows, tick **"Add Python to PATH"** while installing).
4. **Git** and a **GitHub account**: https://git-scm.com/downloads and https://github.com/signup

Then unzip `quickapi.zip`, open the `quickapi` folder in VS Code, and try it:

```bash
# inside the quickapi folder
python -m http.server 8000
```

Open http://localhost:8000. Press **Send**. You just made your first request (to the built-in sandbox).

> **Why a local server instead of double-clicking?** Double-clicking works too, but pages opened as `file://` have a few browser restrictions. A local server behaves exactly like GitHub Pages will.

---

## Part 2: The big picture

An **API** is a way for programs to talk to each other over HTTP. Every HTTP request has:

| Part | Example | Where it lives in QuickAPI |
|---|---|---|
| **Method** (what to do) | `GET` read, `POST` create, `PUT` replace, `PATCH` change, `DELETE` remove | The coloured dropdown |
| **URL** (where) | `http://127.0.0.1:5000/api/books?q=java` | The URL box |
| **Query params** (options) | `?q=java&limit=5` | Params tab |
| **Headers** (extra info) | `Content-Type: application/json` | Headers tab |
| **Body** (data you send) | `{"title": "Dune"}` | Body tab |
| **Auth** (who you are) | `Authorization: Bearer abc123` | Auth tab |

And every **response** has a **status code** (200 OK, 404 Not Found...), **headers** and a **body**.

QuickAPI's job: let you build the request, send it, and show the response nicely.

The JavaScript is split into small files that each do one job. They all add their functions to one shared object called `QA`, which keeps things simple: no build tools, no frameworks.

```
utils.js  →  store.js  →  mock.js  →  http.js  →  importers.js  →  codegen.js  →  viewer.js  →  samples.js  →  app.js
helpers      saved data    sandbox     sending      cURL/Postman      code           JSON view     examples        wires it all to the page
```

---

## Part 3: Build the layout (Step 1)

### The HTML (`index.html`)

The page has four areas:

1. **Top bar**: logo, environment picker, "Try a sample", shortcuts and dark mode buttons.
2. **Sidebar** (`<aside>`): Collections / History switch, a search box, the list, and Import/Export buttons.
3. **Request pane**: the name, the request bar (`[METHOD][URL][Send]`) and four tabs.
4. **Response pane**: status, time, size, and the Pretty / Raw / Headers views.

Pop-up windows use the built-in `<dialog>` element. `dialog.showModal()` gives you a dark backdrop, traps keyboard focus inside, and closes on `Esc` for free.

Accessibility details worth knowing (and mentioning in interviews):
- Tabs use `role="tab"`, `aria-selected` and `aria-controls`, and you can move between them with arrow keys.
- Every input has a `<label>` (some are visually hidden with the `.sr-only` class, but screen readers still read them).
- There's a "Skip to the request URL" link for keyboard users.

### The CSS (`css/style.css`)

The file starts with **design tokens**: CSS variables for every colour, font, radius and shadow.

```css
:root {
  --bg: #ffffff;
  --ink: #17181b;
  --accent: #3d5afe;
  --get: #0f8a47;   /* one colour per HTTP method */
  ...
}
:root[data-theme="dark"] {
  --bg: #0d0e11;
  --ink: #ececef;
  ...
}
```

Every component uses `var(--bg)`, `var(--accent)` and so on, never a hard-coded colour. So **dark mode is just a second set of values**: JavaScript sets `data-theme="dark"` on `<html>` and the whole app switches.

Layout uses **CSS Grid**: `sidebar | request | response`. Media queries change it:
- below 1180px, request and response stack on top of each other;
- below 820px, the sidebar becomes a slide-out drawer;
- below 600px, the URL bar wraps so the Send button is full width and easy to tap.

Micro-interactions are small and purposeful: the tab underline slides in, the status badge pops, the Send arrow nudges on hover, the URL bar shakes when something is wrong. All of them turn off when the user's system asks for **reduced motion**.

---

## Part 4: Send requests and show the result (Step 2)

### Building the request (`js/http.js` → `QA.buildRequest`)

Before sending, QuickAPI:
1. Replaces `{{variables}}` with values from the active environment.
2. Adds `https://` if you forgot it.
3. Encodes query values (so a space becomes `%20`).
4. Adds auth headers. For Basic auth, it base64-encodes `username:password`.
5. Adds `Content-Type: application/json` if you're sending JSON and didn't set it.

### Sending it (`QA.send`)

```js
const controller = new AbortController();          // lets us cancel
const start = performance.now();                   // start the stopwatch
const res = await fetch(url, { method, headers, body, signal: controller.signal });
const blob = await res.blob();                     // read the whole body
const timeMs = performance.now() - start;          // stop the stopwatch
```

- **Time** comes from `performance.now()`, a precise stopwatch.
- **Size** is `blob.size`, the number of bytes in the body.
- **Cancel**: pressing `Esc` calls `controller.abort()`. A 30-second timer does the same as a **timeout**.
- `fetch` only throws when there's **no answer at all** (server down, CORS blocked, no internet). A 404 or 500 is still an answer, so it's shown as a normal response.

### The sandbox (`js/mock.js`)

URLs starting with `mock://practice` never touch the network. `QA.mockFetch` reads the path and method and answers like a tiny server, with the same endpoints and messages as the Flask API. It's what makes the live demo work for anyone, with nothing to install.

### Showing the response (`js/viewer.js`)

- `renderJsonTree` walks the JSON recursively. Objects and arrays get a fold button and a summary like "5 items".
- **Security:** every piece of text from the server goes through `QA.esc()`, which turns `<` into `&lt;` and so on. Without this, an API could send back `<script>` and run code in your page (an **XSS** attack).
- `queryJson` reads paths like `books[*].title`: it splits the path into parts and walks into the data one step at a time.

### Status explanations

`QA.STATUS_TEXT` maps codes to short, human explanations, shown under the status badge. It's a small detail that makes the app much friendlier for beginners.

---

## Part 5: History, collections and environments (Step 3)

All of this lives in `js/store.js` and is saved with **localStorage**, the browser's small built-in key/value storage.

```js
localStorage.setItem('quickapi-history', JSON.stringify(history));   // save
const history = JSON.parse(localStorage.getItem('quickapi-history')); // load
```

localStorage only stores text, so we turn arrays into JSON text and back. `QA.storage` wraps these calls in `try/catch` because some browsers (private mode, embedded previews) throw errors when you use storage.

- **History**: each sent request is added to the front of a list, which is cut to 60 items.
- **Collections**: `[{ id, name, requests: [...] }]`. Saving a request that came from a collection updates it in place, and an orange dot shows when you have unsaved changes (we compare the JSON of the saved copy and the current one).
- **Environments**: `[{ id, name, vars: [{ key, value }] }]`. Only the active one is used to fill `{{variables}}`.
- **Your current request** is saved too (300ms after you stop typing), so a refresh never loses work.

### The key/value editor

Params, headers, form fields and environment variables all use the same component (`KeyValueEditor` in `app.js`). There's always an empty "ghost" row at the bottom; start typing in it and it becomes a real row. Writing one component and reusing it four times is a good example of **DRY** (Don't Repeat Yourself).

### Params ↔ URL sync

Typing `?q=java` in the URL fills the Params table, and editing the table rewrites the URL. `QA.splitUrl` and `QA.joinUrl` convert between the two.

### Import and export (`js/importers.js`)

- **cURL**: a small parser splits the command into words (respecting quotes), then reads flags like `-X`, `-H`, `-d` and `-u`. It runs automatically when you paste a cURL command into the URL box.
- **Postman v2.1**: walks the collection's `item` tree (folders inside folders) and converts each request.
- **Export**: everything goes into one JSON file. The page also offers **Copy JSON**, because some embedded previews block downloads.

---

## Part 6: The code generator (Step 4)

`js/codegen.js` takes the built request (variables already filled in) and writes code in four languages:

| Language | Library | Why |
|---|---|---|
| cURL | the `curl` command | works in any terminal, great for sharing |
| JavaScript | `fetch` | built into browsers and Node.js 18+ |
| Python | `requests` | the most popular Python HTTP library |
| Java | `java.net.http.HttpClient` | built into Java 11+, no extra downloads |

For Python, JSON bodies are converted to Python syntax (`true` → `True`, `null` → `None`). For Java, the body is written as a **text block** (`"""..."""`, Java 15+) so you don't have to escape every quote.

A tiny regex-based highlighter colours strings, keywords, numbers and comments.

---

## Part 7: The Flask practice API (Step 5)

```bash
cd backend
pip install -r requirements.txt
python app.py
```

Open http://127.0.0.1:5000/api in your browser to see the welcome message. Then in QuickAPI choose **Local Flask API** at the top and send the requests in the *Practice API* collections.

How it works (`backend/app.py`):

- `@app.get("/api/books")` connects a URL and method to a Python function. `<int:book_id>` in the path becomes a function argument.
- `jsonify(...)` turns a Python dict into a JSON response.
- `request.args` holds query params, `request.get_json()` holds the JSON body, and `request.headers` holds headers.
- Returning `jsonify(book), 201` sets the status code. Good APIs use the right code: **201** for created, **204** for deleted, **404** for missing, **422** for invalid data.
- **CORS**: browsers block a page on one address from reading answers from another address unless the server allows it. `CORS(app)` from `flask-cors` adds the `Access-Control-Allow-Origin` header that says "allowed". Try removing that line and watch QuickAPI's error screen explain what happened.
- Books are kept in a Python list, so they reset when the server restarts. A real app would use a database like SQLite.

Run the tests:

```bash
python -m unittest -v
```

`app.test_client()` lets the tests call the API without starting a real server.

> **Using your GitHub Pages site with the local API:** the live site is `https://`, and the API is `http://127.0.0.1`. Browsers allow this special case for your own computer, but newer Chrome versions may show a pop-up asking to let the site access devices on your local network. Click **Allow**. The API also sends `Access-Control-Allow-Private-Network: true` for this.

---

## Part 8: Put it on GitHub (Step 6)

### 1. Personalize it
Search the project (VS Code: `Ctrl Shift F`) for **`Your Name`** and **`LikhithKodali9`** and replace them in `index.html` (in the shortcuts window and the author tag) and `README.md`.

### 2. Create the repository
1. Go to https://github.com/new
2. Repository name: **`quickapi`**
3. Set it to **Public**, and **do not** tick "Add a README" (you already have one)
4. Click **Create repository**

### 3. Push your code
Open a terminal **inside the `quickapi` folder** (VS Code: *Terminal → New Terminal*) and run:

```bash
git init
git add .
git commit -m "Initial commit: QuickAPI browser API tester"
git branch -M main
git remote add origin https://github.com/LikhithKodali9/quickapi.git
git push -u origin main
```

If Git asks for a password, GitHub needs a **personal access token** instead: GitHub → Settings → Developer settings → Personal access tokens → *Generate new token (classic)* with the `repo` box ticked. Paste the token as the password. (Or install **GitHub Desktop** and click *Publish repository*.)

### 4. Turn on GitHub Pages (the free live link)
1. In your repository, open **Settings → Pages**
2. Under **Source**, pick **Deploy from a branch**
3. Branch: **main**, folder: **/ (root)** → **Save**
4. Wait 1–2 minutes and refresh. Your link appears at the top:
   `https://LikhithKodali9.github.io/quickapi/`

GitHub Pages only serves the frontend (HTML, CSS, JS). The Flask backend runs on your own computer, and the built-in sandbox covers everyone else who visits your site.

### 5. Finish the README
1. Replace the live-demo link at the top of `README.md` with your real link.
2. Commit and push:
   ```bash
   git add .
   git commit -m "Add live demo link"
   git push
   ```
3. On your repo page, click the ⚙️ next to **About**, paste the live link into *Website*, and add topics like `javascript`, `api`, `rest-api`, `http-client`, `flask`, `postman-alternative`.

**Want your own demo GIF?** Record your screen with ScreenToGif (Windows), Kap (Mac) or Peek (Linux), save it as `assets/demo.gif` (replacing the one included), and push.

---

## Part 9: Making changes later

```bash
git add .
git commit -m "Describe what you changed"
git push
```

GitHub Pages updates in about a minute. Hard-refresh (`Ctrl Shift R`) to see it.

**Reset the app's saved data** while testing: open DevTools (`F12`) → Application → Local Storage → right-click your site → Clear. The default collections come back.

## Part 10: Ideas to make it your own

- Change `--accent` in `style.css` to your favourite colour (do it in both the light and dark blocks).
- **Tests on responses**: let users write checks like "status is 200" and show ✓ or ✗ after each send.
- **Compare two responses** side by side using a diff.
- **Deploy the Flask API** for free on Render or PythonAnywhere and add it as a third environment.
- Add a **GitHub Actions** workflow that runs `python -m unittest` on every push.

---

## 🎤 Interview talking points

- "It's a framework-free single-page app. I split the code into small modules with one job each: storage, HTTP, import, code generation, viewing."
- "I used `AbortController` to support cancelling requests and a 30-second timeout, and `performance.now()` to measure response time."
- "Everything that comes back from a server is escaped before it's rendered, to prevent XSS. I never use the response as HTML."
- "The JSON viewer is a recursive renderer with folding, and I wrote a small path query language like `books[*].title`."
- "I built a cURL parser that handles quotes and line continuations, and an importer for Postman v2.1 collections, so people can bring their existing work."
- "The code generator turns any request into cURL, JavaScript, Python or Java. I tested that the generated code actually runs against my Flask API."
- "The design is built on CSS variables, so dark mode is just a second set of tokens. It's responsive, keyboard-friendly and respects reduced-motion settings."
- "The backend is a Flask REST API with proper status codes (201, 204, 404, 415, 422), validation, CORS and unit tests. I also wrote an in-browser mock of it so the live demo works without a server."
- "I understand CORS from both sides: I configured it on the server, and the client explains to users when a request is blocked by it."

Good luck, and have fun! 🚀
