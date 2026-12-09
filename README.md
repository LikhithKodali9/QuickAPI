# ⚡ QuickAPI: a friendly API tester in your browser

QuickAPI is a lightweight, Postman-style tool for sending HTTP requests and reading the responses. It is built with **plain HTML, CSS and JavaScript** (no frameworks, no build step) and comes with its own **Python Flask practice API** to test against.

It works the moment you open it: a **built-in sandbox server** answers requests right inside the browser, so first-time users can explore without installing anything.

🔗 **Live demo:** https://YOUR-USERNAME.github.io/quickapi/ _(replace after enabling GitHub Pages)_

![QuickAPI demo](assets/demo.gif)

---

## ✨ Features

### Build requests
- **GET, POST, PUT, PATCH, DELETE, HEAD and OPTIONS**, with a colour for each method
- **Query params** editor that stays in sync with the URL as you type
- **Headers** editor with suggestions for common header names
- **Body**: JSON (with live validation and a Beautify button), plain text or form data
- **Auth**: Bearer token, Basic auth or API key (as a header or query param)
- **Environment variables**: write `{{baseUrl}}/api/books` once, then switch between servers in one click. The line under the URL shows what each variable turns into, and unknown ones turn red.

### Read responses
- **Status** with a plain-English explanation (for example, *"422: The JSON was valid but some values were wrong"*)
- **Time** (with a green, amber or red speed dot) and **size**
- **Pretty JSON**: colour-coded and collapsible (Alt+click folds a whole branch)
- **JSON path filter**: type `books[0].title` or `books[*].author` to pull out just what you need
- **Raw** view, **Headers** table, image preview, copy and download
- Friendly **error screens** that explain CORS, mixed content, timeouts and "is your server running?"

### Stay organised
- **Collections** of saved requests (rename, duplicate, delete, search)
- **History** of the last 60 requests, grouped by day
- **Import**: QuickAPI exports, **Postman collections (v2.1)** and **cURL commands**. You can even paste a cURL command straight into the URL box.
- **Export** everything to one JSON file to back it up or share it with teammates

### Turn any request into code
- **cURL**, **JavaScript** (`fetch`), **Python** (`requests`) and **Java** (`HttpClient`)
- The code uses the real values of your variables, so it runs as-is

### Designed to feel good
- Clean, consistent design system (CSS variables for colours, spacing and type)
- **Dark mode** that follows your system and remembers your choice
- **Responsive**: side-by-side on wide screens, stacked on laptops, slide-out sidebar on phones
- **Keyboard shortcuts** for everything important (press `?` to see them)
- Empty, loading, success and error states for every panel
- Accessible: real buttons and labels, visible focus rings, arrow-key tabs, good contrast, and reduced motion when your system asks for it

## 📸 Screenshots

| Light mode | Dark mode |
|---|---|
| ![Home](assets/screenshot-home.png) | ![Dark mode](assets/screenshot-dark.png) |

| Code generator | Sample requests |
|---|---|
| ![Code generator](assets/screenshot-code.png) | ![Samples](assets/screenshot-samples.png) |

<p align="center"><img src="assets/screenshot-mobile.png" width="520" alt="QuickAPI on a phone" /></p>

## ⌨️ Keyboard shortcuts

| Keys | Action |
|---|---|
| `Ctrl` `Enter` | Send the request |
| `Ctrl` `S` | Save the request (`Ctrl` `Shift` `S` saves a copy) |
| `/` | Jump to the URL box |
| `Alt` `N` / `Alt` `C` / `Alt` `E` / `Alt` `T` | New request / Generate code / Environments / Dark mode |
| `Esc` | Cancel a running request or close a window |
| `?` | Show all shortcuts |

On a Mac use `⌘` for `Ctrl` and `⌥` for `Alt`.

## 🚀 How to run it

### 1. The web app (frontend)

No install needed. Either:

- **Double-click `index.html`**, or
- Run a tiny local server (recommended): `python -m http.server 8000` in this folder, then open http://localhost:8000

### 2. The practice API (backend, optional)

You need Python 3.9 or newer.

```bash
cd backend
pip install -r requirements.txt
python app.py
```

The API now runs at **http://127.0.0.1:5000**. In QuickAPI, pick the **Local Flask API** environment at the top and send any request from the *Practice API* collection.

Run the backend tests with:

```bash
cd backend
python -m unittest -v
```

### Practice API endpoints

| Method | Path | What it does |
|---|---|---|
| GET | `/api` | Lists every endpoint |
| GET | `/api/health` | Is the server alive? |
| GET | `/api/books?q=&genre=&limit=` | List and search books |
| GET | `/api/books/<id>` | One book (404 if it doesn't exist) |
| POST | `/api/books` | Create a book (201, or 422 if fields are missing) |
| PUT | `/api/books/<id>` | Replace a book |
| PATCH | `/api/books/<id>` | Change some fields |
| DELETE | `/api/books/<id>` | Delete a book (204 No Content) |
| ANY | `/api/echo` | Sends back exactly what you sent |
| GET | `/api/slow?seconds=2` | Waits before answering |
| ANY | `/api/status/<code>` | Answers with any status code |
| GET | `/api/secret` | Needs `Authorization: Bearer quickapi-secret-token` |

The in-browser sandbox (`mock://practice`) copies these endpoints exactly, so the same requests work in both places.

## 🛠️ Built with

| Technology | Used for |
|---|---|
| HTML5 | Page structure, `<dialog>` windows, accessible tabs and forms |
| CSS3 | Design tokens with CSS variables, Grid and Flexbox layout, dark mode, animations |
| JavaScript (ES2020+) | All app logic, split into small files that share one `QA` object |
| Fetch API + AbortController | Sending requests, timing them, cancelling them and timeouts |
| localStorage | Saving history, collections, environments and your current request |
| Python + Flask + flask-cors | The practice REST API |
| unittest | Backend tests |

## 📁 Project structure

```
quickapi/
├── index.html          the page: top bar, sidebar, request and response panes, dialogs
├── css/style.css       the whole design system and layout
├── js/
│   ├── utils.js        helpers: escaping, storage, toasts, copy, dialogs
│   ├── store.js        data model, defaults and saving to localStorage
│   ├── mock.js         the in-browser sandbox server
│   ├── http.js         variables, building the request, fetch, timing, status texts
│   ├── importers.js    cURL and Postman import
│   ├── codegen.js      cURL / JavaScript / Python / Java code generator
│   ├── viewer.js       JSON tree, path filter, headers table
│   ├── samples.js      the "Try a sample" list
│   └── app.js          connects everything to the page
├── backend/
│   ├── app.py          Flask practice API
│   ├── test_app.py     tests
│   └── requirements.txt
├── examples/           a Postman collection and cURL commands to import
└── assets/             screenshots and demo GIF
```

## 🔒 Privacy

Everything you save stays in your own browser (localStorage). QuickAPI has no server of its own and no tracking. Requests go straight from your browser to the API you call.

## 💡 Ideas for later

- Response history diff (compare two responses)
- Tests and assertions on responses, like `status == 200`
- GraphQL and WebSocket support

## 👤 Author

**Your Name** · [GitHub](https://github.com/YOUR-USERNAME) · [LinkedIn](https://www.linkedin.com/in/YOUR-USERNAME)

## 📄 License

MIT. Use it, change it, learn from it.
