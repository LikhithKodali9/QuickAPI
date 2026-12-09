"""
QuickAPI Practice API
=====================

A small REST API made with Flask, so you have a real server to test with
QuickAPI. It stores books in memory (they reset when you restart).

Run it:
    pip install -r requirements.txt
    python app.py

Then open QuickAPI, pick the "Local Flask API" environment and send
GET {{baseUrl}}/api/books

Endpoints
---------
GET     /api                    list of every endpoint
GET     /api/health             is the server alive?
GET     /api/books              all books   (?q=search  ?genre=Python  ?limit=2)
GET     /api/books/<id>         one book
POST    /api/books              create a book       (JSON body)
PUT     /api/books/<id>         replace a book      (JSON body)
PATCH   /api/books/<id>         update some fields  (JSON body)
DELETE  /api/books/<id>         delete a book
ANY     /api/echo               sends back what you sent (great for debugging)
GET     /api/slow?seconds=2     waits before answering (test loading states)
ANY     /api/status/<code>      answers with any status code you like
GET     /api/secret             needs the header  Authorization: Bearer quickapi-secret-token
"""

import time
from datetime import datetime, timezone

from flask import Flask, jsonify, request
from flask_cors import CORS

app = Flask(__name__)

# CORS = "Cross-Origin Resource Sharing".
# Browsers block a web page on one address (like your GitHub Pages site)
# from reading answers from another address (like http://127.0.0.1:5000)
# unless that server says it's OK. This one line says "anyone may call me".
# expose_headers lets the page read every response header, not just a few.
CORS(app, expose_headers="*")

SECRET_TOKEN = "quickapi-secret-token"

SEED_BOOKS = [
    {"id": 1, "title": "The Pragmatic Programmer", "author": "Andrew Hunt and David Thomas", "year": 1999, "genre": "Programming", "read": True},
    {"id": 2, "title": "Clean Code", "author": "Robert C. Martin", "year": 2008, "genre": "Programming", "read": False},
    {"id": 3, "title": "Eloquent JavaScript", "author": "Marijn Haverbeke", "year": 2011, "genre": "JavaScript", "read": False},
    {"id": 4, "title": "Automate the Boring Stuff with Python", "author": "Al Sweigart", "year": 2015, "genre": "Python", "read": True},
    {"id": 5, "title": "Head First Java", "author": "Kathy Sierra and Bert Bates", "year": 2003, "genre": "Java", "read": False},
]

# Our "database": a plain Python list (a real app would use SQLite or PostgreSQL).
books = [dict(b) for b in SEED_BOOKS]
next_id = 6

ALLOWED_FIELDS = ("title", "author", "year", "genre", "read")


# ---------------------------------------------------------------- helpers

def error(status, message):
    """Return a JSON error like {"error": "..."} with the given status code."""
    return jsonify({"error": message}), status


@app.after_request
def allow_private_network(response):
    """Newer Chrome versions ask before a public website (like GitHub Pages)
    talks to a server on your own computer. This header says "that's fine"."""
    response.headers["Access-Control-Allow-Private-Network"] = "true"
    return response


def find_book(book_id):
    return next((b for b in books if b["id"] == book_id), None)


def read_json_body():
    """Get the JSON body, or return (None, error_response)."""
    if not request.is_json:
        return None, error(415, "Set the header Content-Type: application/json and send a JSON body.")
    data = request.get_json(silent=True)
    if data is None:
        return None, error(400, "The body is not valid JSON.")
    return data, None


def validate(data, partial=False):
    """Check a book's fields. Returns an error message, or None if all good.
    partial=True is used by PATCH, where every field is optional."""
    if not isinstance(data, dict):
        return "Send a JSON object in the body."
    if not partial:
        for field in ("title", "author"):
            if not isinstance(data.get(field), str) or not data[field].strip():
                return f'"{field}" is required and must be text.'
    for field in ("title", "author"):
        if field in data and (not isinstance(data[field], str) or not data[field].strip()):
            return f'"{field}" must be non-empty text.'
    # bool is a subclass of int in Python, so rule it out explicitly
    if "year" in data and (not isinstance(data["year"], int) or isinstance(data["year"], bool)):
        return '"year" must be a whole number, like 2008.'
    if "read" in data and not isinstance(data["read"], bool):
        return '"read" must be true or false.'
    return None


def pick(data):
    """Keep only the fields a book is allowed to have (ignore anything else)."""
    out = {k: data[k] for k in ALLOWED_FIELDS if k in data}
    for k in ("title", "author", "genre"):
        if isinstance(out.get(k), str):
            out[k] = out[k].strip()
    return out


# ---------------------------------------------------------------- routes

@app.get("/")
@app.get("/api")
def index():
    return jsonify({
        "name": "QuickAPI Practice API",
        "message": "Welcome! Try the endpoints below.",
        "endpoints": [
            "GET    /api/health",
            "GET    /api/books?q=&genre=&limit=",
            "GET    /api/books/<id>",
            "POST   /api/books",
            "PUT    /api/books/<id>",
            "PATCH  /api/books/<id>",
            "DELETE /api/books/<id>",
            "ANY    /api/echo",
            "GET    /api/slow?seconds=2",
            "ANY    /api/status/<code>",
            "GET    /api/secret  (needs Authorization: Bearer <token>)",
        ],
    })


@app.get("/api/health")
def health():
    return jsonify({"status": "ok", "books": len(books), "time": datetime.now(timezone.utc).isoformat()})


@app.get("/api/books")
def list_books():
    result = books
    q = request.args.get("q", "").strip().lower()
    if q:
        result = [b for b in result if q in b["title"].lower() or q in b["author"].lower() or q in (b.get("genre") or "").lower()]
    genre = request.args.get("genre", "").strip().lower()
    if genre:
        result = [b for b in result if (b.get("genre") or "").lower() == genre]
    total = len(result)
    limit = request.args.get("limit")
    if limit:
        if not limit.isdigit() or int(limit) < 1:
            return error(400, '"limit" must be a positive number.')
        result = result[: int(limit)]
    response = jsonify({"count": len(result), "total": total, "books": result})
    response.headers["X-Total-Count"] = str(total)
    return response


@app.post("/api/books")
def create_book():
    global next_id
    data, err = read_json_body()
    if err:
        return err
    problem = validate(data)
    if problem:
        return error(422, problem)
    book = {"id": next_id, "genre": "", "read": False, "year": None, **pick(data)}
    next_id += 1
    books.append(book)
    return jsonify(book), 201, {"Location": f"/api/books/{book['id']}"}


@app.get("/api/books/<int:book_id>")
def get_book(book_id):
    book = find_book(book_id)
    if not book:
        return error(404, f"No book with id {book_id}.")
    return jsonify(book)


@app.put("/api/books/<int:book_id>")
def replace_book(book_id):
    book = find_book(book_id)
    if not book:
        return error(404, f"No book with id {book_id}.")
    data, err = read_json_body()
    if err:
        return err
    problem = validate(data)
    if problem:
        return error(422, problem)
    book.clear()
    book.update({"id": book_id, "genre": "", "read": False, "year": None, **pick(data)})
    return jsonify(book)


@app.patch("/api/books/<int:book_id>")
def update_book(book_id):
    book = find_book(book_id)
    if not book:
        return error(404, f"No book with id {book_id}.")
    data, err = read_json_body()
    if err:
        return err
    problem = validate(data, partial=True)
    if problem:
        return error(422, problem)
    book.update(pick(data))
    return jsonify(book)


@app.delete("/api/books/<int:book_id>")
def delete_book(book_id):
    book = find_book(book_id)
    if not book:
        return error(404, f"No book with id {book_id}.")
    books.remove(book)
    return "", 204  # 204 = "done, nothing to send back"


@app.route("/api/echo", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
def echo():
    data = request.get_json(silent=True)
    return jsonify({
        "method": request.method,
        "path": request.path,
        "query": request.args.to_dict(),
        "headers": dict(request.headers),
        "json": data,
        "body": None if data is not None else (request.get_data(as_text=True) or None),
    })


@app.get("/api/slow")
def slow():
    try:
        seconds = min(max(float(request.args.get("seconds", 2)), 0), 10)
    except ValueError:
        return error(400, '"seconds" must be a number.')
    time.sleep(seconds)
    return jsonify({"message": f"Sorry for the wait! That took {seconds:g} seconds."})


@app.route("/api/status/<int:code>", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
def any_status(code):
    if not 200 <= code <= 599:
        return error(400, "Pick a status code between 200 and 599.")
    if code == 204:
        return "", 204
    return jsonify({"status": code, "message": f"You asked for a {code}, so here it is."}), code


@app.get("/api/secret")
def secret():
    auth = request.headers.get("Authorization", "")
    if not auth.startswith("Bearer "):
        return error(401, "Missing token. Add the header Authorization: Bearer <token> (use the Auth tab).")
    if auth[len("Bearer "):] != SECRET_TOKEN:
        return error(403, "That token is wrong. Try {{token}} from the environment.")
    return jsonify({"secret": "You found it! Tokens prove who you are without sending a password every time."})


@app.errorhandler(404)
def not_found(_e):
    return error(404, f"Nothing lives at {request.path}. Try GET /api to see every endpoint.")


@app.errorhandler(405)
def method_not_allowed(_e):
    return error(405, f"{request.method} is not allowed on {request.path}.")


if __name__ == "__main__":
    # debug=True restarts the server when you edit this file and shows helpful errors.
    # Never use debug=True on a real public server.
    app.run(host="127.0.0.1", port=5000, debug=True)
