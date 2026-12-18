# Library management API

A college library backend built with **Express, Node.js and MySQL**. Students can find titles and borrow books. Librarians can review overdue loans, update inventory and record orders.

## Preview the catalogue

Run `npm ci`, then `npm start` with Node.js 22. Open http://localhost:5001 and search for “Austen” or “science fiction”. The [catalogue](public/index.html) uses five sample books in the browser. It works independently of the database.

## How requests flow

| Request | Purpose |
| --- | --- |
| `GET /api/books?search=history&page=1` | Search titles, authors and subjects in pages of 20 |
| `POST /api/student/borrow` | Record a loan |
| `POST /api/transactions/return` | Process a return |
| `GET /api/reports/overdue` | Review overdue items |

The routes live in [server.js](server.js). For local API development, supply an existing compatible MySQL schema and set `DB_HOST`, `DB_USER`, `DB_PASSWORD` and `DB_NAME` in a private .env file. The full schema is absent from this repository. Without a password the API returns 503 and the preview remains available.

Run `npm test` to check the homepage and database-free behavior. Keep student data out of public demos. The administrative routes still need server-side authorization before real use.
