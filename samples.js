/* ==========================================================================
   samples.js: ready-made requests for the "Try a sample" window.
   The practice API ones use {{baseUrl}}, so they work in the built-in
   sandbox AND against your local Flask server (just switch environment).
   The public ones are free APIs that allow browser requests (CORS).
   ========================================================================== */
(function (QA) {
  'use strict';

  const json = (obj) => JSON.stringify(obj, null, 2);
  const jsonHeader = [{ on: true, key: 'Content-Type', value: 'application/json' }];

  QA.SAMPLES = [
    {
      group: 'Practice API (works right away)',
      items: [
        { name: 'See every endpoint', about: 'The welcome page lists what you can try.', method: 'GET', url: '{{baseUrl}}/api' },
        { name: 'List books', about: 'Get all books, with a total count header.', method: 'GET', url: '{{baseUrl}}/api/books' },
        { name: 'Search books', about: 'Query params in action: ?q=python', method: 'GET', url: '{{baseUrl}}/api/books?q=python' },
        {
          name: 'Add a book', about: 'POST a JSON body and get 201 Created.', method: 'POST', url: '{{baseUrl}}/api/books',
          headers: jsonHeader, bodyType: 'json', body: json({ title: 'The Hobbit', author: 'J. R. R. Tolkien', year: 1937, genre: 'Fantasy' }),
        },
        {
          name: 'Update part of a book', about: 'PATCH changes only the fields you send.', method: 'PATCH', url: '{{baseUrl}}/api/books/2',
          headers: jsonHeader, bodyType: 'json', body: json({ read: true }),
        },
        { name: 'Delete a book', about: 'DELETE returns 204 No Content.', method: 'DELETE', url: '{{baseUrl}}/api/books/4' },
        {
          name: 'Trigger a validation error', about: 'Missing "author" gives 422 with a helpful message.', method: 'POST', url: '{{baseUrl}}/api/books',
          headers: jsonHeader, bodyType: 'json', body: json({ title: 'Book with no author' }),
        },
        {
          name: 'Use a Bearer token', about: 'The Auth tab fills in {{token}} for you.', method: 'GET', url: '{{baseUrl}}/api/secret',
          auth: { type: 'bearer', token: '{{token}}' },
        },
        { name: 'Wait for a slow server', about: 'See the loading state, or press Esc to cancel.', method: 'GET', url: '{{baseUrl}}/api/slow?seconds=3' },
      ],
    },
    {
      group: 'Public APIs (need internet, may not work inside some previews)',
      items: [
        { name: 'JSONPlaceholder: a post', about: 'A famous fake REST API for practice.', method: 'GET', url: 'https://jsonplaceholder.typicode.com/posts/1' },
        {
          name: 'JSONPlaceholder: create', about: 'Fake POST that answers 201.', method: 'POST', url: 'https://jsonplaceholder.typicode.com/posts',
          headers: jsonHeader, bodyType: 'json', body: json({ title: 'Hello', body: 'Sent from QuickAPI', userId: 1 }),
        },
        { name: 'GitHub: a user profile', about: "GitHub's real REST API.", method: 'GET', url: 'https://api.github.com/users/octocat' },
        { name: 'PokéAPI: Pikachu', about: 'A big nested JSON to fold and filter.', method: 'GET', url: 'https://pokeapi.co/api/v2/pokemon/pikachu' },
        { name: 'Dog CEO: random dog', about: 'Returns a link to a random dog photo.', method: 'GET', url: 'https://dog.ceo/api/breeds/image/random' },
        { name: 'Open-Meteo: weather now', about: 'Current weather for Tokyo, no key needed.', method: 'GET', url: 'https://api.open-meteo.com/v1/forecast?latitude=35.68&longitude=139.69&current=temperature_2m,wind_speed_10m' },
      ],
    },
  ];

  /** Turn a sample into a full request object. */
  QA.sampleToRequest = (s) => {
    const r = QA.normalizeRequest(Object.assign({}, s, { auth: Object.assign(QA.blankRequest().auth, s.auth || {}) }));
    r.params = QA.splitUrl(r.url).pairs.map(([k, v]) => ({ on: true, key: k, value: v }));
    delete r.about; delete r.group;
    return r;
  };
})(window.QA);
