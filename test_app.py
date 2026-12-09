"""
Tests for the practice API. Run them with:
    python -m unittest -v
(from inside the backend folder)

Flask's test_client() lets us call the API without starting a real server.
"""
import unittest

import app as api


class PracticeApiTests(unittest.TestCase):
    def setUp(self):
        # Start every test with the same 5 books.
        api.books[:] = [dict(b) for b in api.SEED_BOOKS]
        api.next_id = 6
        self.client = api.app.test_client()

    def test_list_books(self):
        res = self.client.get("/api/books")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.get_json()["count"], 5)
        self.assertEqual(res.headers["X-Total-Count"], "5")

    def test_search_and_limit(self):
        data = self.client.get("/api/books?q=python").get_json()
        self.assertEqual(data["count"], 1)
        data = self.client.get("/api/books?limit=2").get_json()
        self.assertEqual(data["count"], 2)
        self.assertEqual(data["total"], 5)
        self.assertEqual(self.client.get("/api/books?limit=abc").status_code, 400)

    def test_get_one_and_404(self):
        self.assertEqual(self.client.get("/api/books/1").get_json()["title"], "The Pragmatic Programmer")
        self.assertEqual(self.client.get("/api/books/999").status_code, 404)

    def test_create_book(self):
        res = self.client.post("/api/books", json={"title": "Dune", "author": "Frank Herbert", "year": 1965})
        self.assertEqual(res.status_code, 201)
        self.assertEqual(res.get_json()["id"], 6)
        self.assertEqual(res.headers["Location"], "/api/books/6")

    def test_create_validation(self):
        self.assertEqual(self.client.post("/api/books", json={"title": "No author"}).status_code, 422)
        self.assertEqual(self.client.post("/api/books", json={"title": "A", "author": "B", "year": "old"}).status_code, 422)
        self.assertEqual(self.client.post("/api/books", data="hello").status_code, 415)

    def test_put_patch_delete(self):
        res = self.client.put("/api/books/2", json={"title": "Clean Code 2", "author": "Bob"})
        self.assertEqual(res.get_json()["title"], "Clean Code 2")
        res = self.client.patch("/api/books/3", json={"read": True})
        self.assertTrue(res.get_json()["read"])
        self.assertEqual(res.get_json()["title"], "Eloquent JavaScript")
        self.assertEqual(self.client.delete("/api/books/5").status_code, 204)
        self.assertEqual(self.client.get("/api/books/5").status_code, 404)

    def test_echo(self):
        data = self.client.post("/api/echo?x=1", json={"hi": "there"}).get_json()
        self.assertEqual(data["method"], "POST")
        self.assertEqual(data["query"], {"x": "1"})
        self.assertEqual(data["json"], {"hi": "there"})

    def test_status_and_secret(self):
        self.assertEqual(self.client.get("/api/status/418").status_code, 418)
        self.assertEqual(self.client.get("/api/secret").status_code, 401)
        self.assertEqual(self.client.get("/api/secret", headers={"Authorization": "Bearer nope"}).status_code, 403)
        ok = self.client.get("/api/secret", headers={"Authorization": "Bearer quickapi-secret-token"})
        self.assertEqual(ok.status_code, 200)

    def test_cors_headers(self):
        res = self.client.get("/api/books", headers={"Origin": "https://example.github.io"})
        # flask-cors answers with the origin that asked (or "*"), either means "allowed"
        self.assertIn(res.headers["Access-Control-Allow-Origin"], ("*", "https://example.github.io"))


if __name__ == "__main__":
    unittest.main()
