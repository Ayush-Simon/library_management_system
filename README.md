# Stackroom · Library management system

[Open the catalogue](https://library-management-system-ten-wine.vercel.app/)

Stackroom is a responsive library app built with Node.js, Express and MySQL. It tracks loans against individual physical copies, so two readers cannot check out the same copy at once.

## Who can do what?

| User | Access |
| --- | --- |
| Visitor | Search the public catalogue by title, author or subject |
| Student | Borrow up to five titles for 14 days, see personal loans and messages, change email and password |
| Librarian | Check in returns, track overdue loans, message borrowers, manage inventory, vendors and purchase records |
| Administrator | Manage the above and create members or change student and librarian access |

Only staff can confirm a physical return. A purchase record tracks an order placed separately with the vendor. Receiving an order does not automatically create copies. Use **Desk** to add a title or **Catalogue → Add another copy** to assign a shelf and copy code.

## Running the app

Use Node.js 22 or 24. Run `npm ci` and `npm start`, then visit http://127.0.0.1:5001. Without a database the app offers a read-only five-book preview. In that mode the sign-in and administration screens are disabled.

### Connecting MySQL

Use a new empty MySQL 8+ database with InnoDB, TLS and permission to create tables. The schema is independent of the earlier college database. No legacy member records are imported automatically.

1. Copy [.env.example](.env.example) to a private .env file for development. In Vercel use **Settings → Environment Variables → Production** instead. Keep credentials out of Git and preview deployments.
2. Set `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` and `DB_PASSWORD`. If the provider uses a private CA, supply its PEM certificate as `DB_CA`. TCP connections verify the certificate and hostname.
3. Set `LIBRARY_ADMIN_EMAIL` and a unique `LIBRARY_ADMIN_PASSWORD` of 14 or more characters and at most 72 bytes, with no surrounding spaces. These only initialize a fresh database. No default password exists.
4. Restart or redeploy, visit the catalogue and sign in. The first API request creates the schema, administrator and five books. Change the password in **Account**, then remove the two bootstrap variables from the host and redeploy. Create accounts in **Members**.
5. To import additional synthetic books, run `npm run seed -- 100` locally with the target database configured. The number selects the first rows in the CSV. Existing copy codes are skipped. Check available space before importing larger batches.

[database.js](database.js) limits each application instance to two connections. Multiple serverless instances can still reach a shared hosting plan's connection limit. Use synthetic data for a public portfolio demo.

## Authorization and tests

[server.js](server.js) derives identity and permissions from a database session on each request. Passwords use bcrypt. Sessions expire after eight hours and are stored as hashes. Production cookies are Secure, HttpOnly and SameSite=Strict. Mutations require JSON and a custom same-origin header. Account changes invalidate existing sessions. The database enforces a unique active loan per copy.

Run `npm test` for the preview checks. The MySQL suite is skipped unless a test socket is supplied. Use an isolated, empty local database named `library_test` or `library_test` followed by digits, with a fresh name for each run. Set `LIBRARY_TEST_SOCKET` to the MySQL socket path, `DB_NAME` to that test database and `DB_USER` and `DB_PASSWORD` to the local test credentials. Run `npm test` again. The suite creates synthetic accounts and verifies access boundaries, session revocation, concurrent checkouts, returns, inventory and orders.
