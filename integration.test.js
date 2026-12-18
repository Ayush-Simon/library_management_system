const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
test(
  "fresh MySQL schema, role isolation, concurrent loans and staff workflows",
  { skip: !process.env.LIBRARY_TEST_SOCKET },
  async (t) => {
    assert.match(process.env.DB_NAME, /^library_test[0-9]*$/);
    const password = crypto.randomBytes(18).toString("hex");
    process.env.LIBRARY_ADMIN_EMAIL = "owner@example.test";
    process.env.LIBRARY_ADMIN_PASSWORD = password;
    const server = require("./server").listen(0, "127.0.0.1");
    const { pool } = require("./database");
    t.after(async () => {
      server.close();
      await pool.end();
    });
    await require("node:events").once(server, "listening");
    const base = "http://127.0.0.1:" + server.address().port + "/api/";
    const cookies = {};
    async function call(
      actor,
      path,
      status = 200,
      body,
      method = "POST",
      origin,
    ) {
      const r = await fetch(base + path, {
        method: body ? method : "GET",
        headers: {
          "Content-Type": "application/json",
          "X-Library": "1",
          cookie: cookies[actor] || "",
          ...(origin ? { origin } : {}),
        },
        body: JSON.stringify(body),
      });
      const data = await r.json();
      assert.equal(
        r.status,
        status,
        actor + " " + path + " " + r.status + " " + (data.error || ""),
      );
      if (r.headers.has("set-cookie")) {
        assert.match(r.headers.get("set-cookie"), /HttpOnly/);
        cookies[actor] = r.headers.get("set-cookie").split(";")[0];
      }
      return data;
    }
    await call("visitor", "users", 401);
    await call("visitor", "login", 403, {}, "POST", "https://other.example");
    await call("owner", "login", 200, {
      email: process.env.LIBRARY_ADMIN_EMAIL,
      password,
    });
    for (const name of ["student", "second", "librarian"]) {
      const email = name + "@example.test";
      await call("owner", "admin/users/add", 201, {
        name,
        email,
        password,
        role: name === "librarian" ? name : "student",
      });
      await call(name, "login", 200, { email, password, role: "admin" });
    }
    const { user } = await call("student", "me");
    assert.equal(user.role, "student");
    await call("student", "admin/stats", 403);
    await call("student", "my-books/1", 403);
    await call("student", "student/borrow", 403, { book_id: 1, user_id: 1 });
    await call("student", "transactions/return", 403, { copy_id: "BK-1" });
    await call("librarian", "users", 403);
    await call(
      "librarian",
      "admin/user-role",
      403,
      { user_id: user.id, new_role: "librarian" },
      "PUT",
    );
    const borrow = (actor) =>
      fetch(base + "student/borrow", {
        method: "POST",
        headers: {
          "X-Library": "1",
          "Content-Type": "application/json",
          cookie: cookies[actor],
        },
        body: '{"book_id":1}',
      });
    const pair = await Promise.all([borrow("student"), borrow("second")]);
    assert.deepEqual(pair.map((x) => x.status).sort(), [201, 409]);
    await call(
      "librarian",
      "admin/inventory/remove",
      409,
      { copy_id: "BK-1" },
      "PUT",
    );
    await call("librarian", "transactions/return", 200, { copy_id: "BK-1" });
    await call(
      "librarian",
      "admin/inventory/remove",
      200,
      { copy_id: "BK-1" },
      "PUT",
    );
    await call("librarian", "admin/books", 201, {
      title: "Winter",
      author: "Test",
      subject: "Poetry",
      location_tag: "A",
      copy_id: "P1",
    });
    assert.equal(
      (await call("visitor", "books?search=Winter"))[0].available,
      1,
    );
    await call("librarian", "admin/notify", 200, {
      user_id: user.id,
      message: "Ready",
    });
    assert.equal((await call("student", "messages"))[0].message, "Ready");
    await call("librarian", "admin/vendors", 200, { name: "Test Books" });
    await call("librarian", "admin/orders", 200, {
      vendor_id: 1,
      book_title: "Winter",
      quantity: 2,
    });
    await call("librarian", "admin/orders/1", 200, {}, "PUT");
    await call(
      "owner",
      "admin/user-role",
      200,
      { user_id: user.id, new_role: "librarian" },
      "PUT",
    );
    await call("student", "admin/stats", 401);
    await call("owner", "logout", 200, {});
    await call("owner", "users", 401);
  },
);
