require("dotenv").config({ quiet: true });
const express = require("express"),
  bcrypt = require("bcrypt"),
  crypto = require("node:crypto");
const {
  scope,
  configured,
  connect,
  examples,
  query,
  transaction,
} = require("./database");
const app = express();
const live =
  Boolean(process.env.VERCEL) || process.env.NODE_ENV === "production";
const cookie = live ? "__Host-library" : "library";
const cookieOptions = {
  httpOnly: true,
  secure: live,
  sameSite: "strict",
  path: "/",
};
const hash = (value) => crypto.createHash("sha256").update(value).digest("hex");
function check(ok, status = 400, message = "Check the form fields.") {
  if (!ok) throw Object.assign(new Error(message), { publicStatus: status });
}
const string = (s, n) => {
  check(typeof s === "string" && s.trim() && s.length <= n);
  return s.trim();
};
const email = (s) => {
  const v = string(s, 180).toLowerCase();
  check(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v));
  return v;
};
const id = (x) => {
  check(Number.isSafeInteger(Number(x)) && Number(x) > 0);
  return Number(x);
};
const role = (r) => {
  check(["student", "librarian"].includes(r));
  return r;
};
async function digest(p) {
  check(
    typeof p === "string" &&
      p.trim() === p &&
      p.length >= 12 &&
      Buffer.byteLength(p) <= 72,
    400,
    "Use at least 12 characters and at most 72 bytes.",
  );
  return bcrypt.hash(p, 12);
}
app.disable("x-powered-by");
app.use((req, res, next) => {
  res.set({
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy":
      "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'",
  });
  next();
});
app.get("/", (_, res) => res.type("html").send(require("./catalogue")));
app.get("/style.css", (_, res) => res.type("css").send(require("./styles")));
app.get("/client.js", (_, res) =>
  res.type("js").send("(" + require("./client").toString() + ")()"),
);
app.use(express.json({ limit: "8kb" }));
app.use("/api", scope, async (req, res, next) => {
  if (req.method !== "GET") {
    check(
      req.is("application/json") &&
        req.get("X-Library") === "1" &&
        (!req.get("origin") ||
          req.get("origin") ===
            (live ? "https" : "http") + "://" + req.get("host")),
      403,
      "Request denied.",
    );
    check(req.body && typeof req.body === "object" && !Array.isArray(req.body));
  }
  if (!configured) {
    if (req.method === "GET" && req.path === "/books")
      return res.json(
        examples.filter((b) =>
          [b.title, b.author, b.subject]
            .join(" ")
            .toLowerCase()
            .includes(String(req.query.search || "").toLowerCase()),
        ),
      );
    if (req.method === "GET" && req.path === "/me")
      return res.json({ preview: true });
    return res.status(503).json({ error: "Database setup pending." });
  }
  await connect();
  if (req.method === "GET" && req.path === "/books") return next();
  const token = (req.headers.cookie || "")
    .split(/;\s*/)
    .find((c) => c.startsWith(cookie + "="))
    ?.slice(cookie.length + 1);
  if (token) {
    req.token = hash(token);
    [req.user] = await query(
      "SELECT m.id,m.name,m.email,m.role FROM members m JOIN sessions s ON s.member=m.id WHERE s.token=? AND s.expires>UTC_TIMESTAMP()",
      [req.token],
    );
  }
  next();
});
app.get("/api/me", (req, res) => res.json({ user: req.user || null }));
app.get("/api/books", async (req, res) => {
  const pattern = "%" + String(req.query.search || "").slice(0, 100) + "%";
  const offset = (Math.min(10000, id(req.query.page || 1)) - 1) * 20;
  res.json(
    await query(
      "SELECT t.*,COUNT(c.id) total,COUNT(c.id)-COUNT(l.id) available FROM titles t LEFT JOIN copies c ON c.book=t.id AND c.retired=0 LEFT JOIN loans l ON l.active_copy=c.id WHERE t.title LIKE ? OR t.author LIKE ? OR t.subject LIKE ? GROUP BY t.id ORDER BY t.title,t.id LIMIT 20 OFFSET " +
        offset,
      [pattern, pattern, pattern],
    ),
  );
});
app.post("/api/login", async (req, res) => {
  const address = email(req.body.email),
    p = req.body.password;
  check(typeof p === "string" && p.length > 0 && Buffer.byteLength(p) <= 72);
  await query("DELETE FROM attempts WHERE expires<=UTC_TIMESTAMP()");
  await query("DELETE FROM sessions WHERE expires<=UTC_TIMESTAMP()");
  const ip = process.env.VERCEL
    ? req.get("x-vercel-forwarded-for") || req.ip
    : req.ip;
  for (const [value, max] of [
    [address, 8],
    [ip, 40],
  ]) {
    const key = hash(value);
    await query(
      "INSERT INTO attempts(bucket,expires) VALUES (?,UTC_TIMESTAMP()+INTERVAL 10 MINUTE) ON DUPLICATE KEY UPDATE hits=hits+1",
      [key],
    );
    check(
      (await query("SELECT hits FROM attempts WHERE bucket=?", [key]))[0]
        .hits <= max,
      429,
      "Try again in 10 minutes.",
    );
  }
  const [m] = await query("SELECT * FROM members WHERE email=?", [address]);
  const valid = await bcrypt.compare(
    req.body.password,
    m?.digest || "$2b$12$" + "a".repeat(53),
  );
  check(m && valid, 401, "Invalid email or password.");
  const token = crypto.randomBytes(32).toString("hex");
  await query("DELETE FROM attempts WHERE bucket=?", [hash(address)]);
  await query(
    "INSERT INTO sessions VALUES (?,?,UTC_TIMESTAMP()+INTERVAL 8 HOUR)",
    [hash(token), m.id],
  );
  res
    .cookie(cookie, token, { ...cookieOptions, maxAge: 28800000 })
    .json({ ok: true });
});
app.use("/api", (req, res, next) => {
  check(req.user, 401, "Sign in first.");
  next();
});
app.post("/api/logout", async (req, res) => {
  await query("DELETE FROM sessions WHERE token=?", [req.token]);
  res.clearCookie(cookie, cookieOptions).json({ ok: true });
});
app.put("/api/user/update", async (req, res) => {
  const [m] = await query("SELECT digest FROM members WHERE id=?", [
    req.user.id,
  ]);
  check(
    await bcrypt.compare(string(req.body.current, 72), m.digest),
    403,
    "Check your current password.",
  );
  const password = await digest(req.body.password);
  await transaction(async (q) => {
    await q("UPDATE members SET digest=?,email=? WHERE id=?", [
      password,
      email(req.body.email),
      req.user.id,
    ]);
    await q("DELETE FROM sessions WHERE member=?", [req.user.id]);
  });
  res.clearCookie(cookie, cookieOptions).json({ ok: true });
});
app.get("/api/messages", async (req, res) =>
  res.json(
    await query(
      "SELECT message,sent FROM messages WHERE member=? ORDER BY id DESC LIMIT 30",
      [req.user.id],
    ),
  ),
);
const loans =
  "SELECT l.id,l.copy,l.due,l.borrowed,l.returned,l.member,t.title,m.name FROM loans l JOIN copies c ON c.id=l.copy JOIN titles t ON t.id=c.book JOIN members m ON m.id=l.member ";
app.get(["/api/my-books", "/api/my-books/:id"], async (req, res) => {
  check(
    !req.params.id || id(req.params.id) === req.user.id,
    403,
    "Private account.",
  );
  res.json(
    await query(
      loans +
        "WHERE l.member=? ORDER BY l.returned IS NULL DESC,l.id DESC LIMIT 100",
      [req.user.id],
    ),
  );
});
app.post("/api/student/borrow", async (req, res) => {
  const who = req.user.id;
  check(
    req.body.user_id === undefined || req.body.user_id === who,
    403,
    "Borrow for your account only.",
  );
  const result = await transaction(async (q) => {
    await q("SELECT id FROM members WHERE id=? FOR UPDATE", [who]);
    const active = await q(
      "SELECT c.book FROM loans l JOIN copies c ON l.active_copy=c.id WHERE member=?",
      [who],
    );
    const book = id(req.body.book_id);
    check(
      active.length < 5 && !active.some((x) => x.book === book),
      409,
      "Limit of five loans and one copy per title.",
    );
    const [copy] = await q(
      "SELECT id FROM copies WHERE book=? AND retired=0 AND NOT EXISTS (SELECT 1 FROM loans WHERE active_copy=copies.id) LIMIT 1 FOR UPDATE",
      [book],
    );
    check(copy, 409, "No copy available.");
    await q(
      "INSERT INTO loans(member,copy,due) VALUES (?,?,UTC_TIMESTAMP()+INTERVAL 14 DAY)",
      [who, copy.id],
    );
    return { copy: copy.id };
  });
  res.status(201).json(result);
});
const staff = (req, res, next) => {
  check(
    ["admin", "librarian"].includes(req.user.role),
    403,
    "Staff access required.",
  );
  next();
};
app.post("/api/transactions/return", staff, async (req, res) => {
  const r = await query(
    "UPDATE loans SET returned=UTC_TIMESTAMP() WHERE active_copy=?",
    [string(req.body.copy_id, 40)],
  );
  check(r.affectedRows, 404, "No active loan.");
  res.json({ ok: true });
});
app.get("/api/reports/overdue", staff, async (req, res) =>
  res.json(
    await query(
      loans + "WHERE returned IS NULL AND due<UTC_TIMESTAMP() ORDER BY due",
    ),
  ),
);
app.use("/api/admin", staff);
app.get("/api/admin/borrowed", async (req, res) =>
  res.json(await query(loans + "WHERE returned IS NULL ORDER BY due")),
);
app.post("/api/admin/notify", async (req, res) => {
  await query("INSERT INTO messages(member,message) VALUES (?,?)", [
    id(req.body.user_id),
    string(req.body.message, 300),
  ]);
  res.json({ ok: true });
});
app.get("/api/admin/inventory", async (req, res) =>
  res.json(
    await query(
      "SELECT c.id,c.shelf,t.title,l.member FROM copies c JOIN titles t ON t.id=c.book LEFT JOIN loans l ON l.active_copy=c.id WHERE c.retired=0 ORDER BY t.title",
    ),
  ),
);
app.put("/api/admin/inventory/remove", async (req, res) => {
  const r = await query(
    "UPDATE copies SET retired=1 WHERE id=? AND retired=0 AND NOT EXISTS (SELECT 1 FROM loans WHERE active_copy=copies.id)",
    [string(req.body.copy_id, 40)],
  );
  check(r.affectedRows, 409, "Copy unavailable or on loan.");
  res.json({ ok: true });
});
app.post(["/api/admin/books", "/api/books/add"], staff, async (req, res) => {
  const b = req.body;
  await transaction(async (q) => {
    const book = b.book_id
      ? id(b.book_id)
      : (
          await q(
            "INSERT INTO titles(title,author,subject,isbn) VALUES (?,?,?,?)",
            [
              string(b.title, 150),
              string(b.author, 100),
              string(b.subject, 60),
              b.isbn ? string(b.isbn, 30) : null,
            ],
          )
        ).insertId;
    await q("INSERT INTO copies(id,book,shelf) VALUES (?,?,?)", [
      string(b.copy_id, 40),
      book,
      string(b.location_tag, 50),
    ]);
  });
  res.status(201).json({ ok: true });
});
app.get("/api/admin/stats", async (req, res) =>
  res.json(
    (
      await query(
        "SELECT (SELECT COUNT(*) FROM copies WHERE retired=0) copies,(SELECT COUNT(*) FROM loans WHERE returned IS NULL) borrowed,(SELECT COUNT(*) FROM members) members",
      )
    )[0],
  ),
);
app.get("/api/admin/vendors", async (req, res) =>
  res.json(await query("SELECT * FROM vendors ORDER BY name")),
);
app.post("/api/admin/vendors", async (req, res) => {
  await query("INSERT INTO vendors(name) VALUES (?)", [
    string(req.body.name, 100),
  ]);
  res.json({ ok: true });
});
app.get("/api/admin/orders", async (req, res) =>
  res.json(
    await query(
      "SELECT p.*,v.name FROM purchases p JOIN vendors v ON v.id=p.vendor ORDER BY p.id DESC",
    ),
  ),
);
app.post("/api/admin/orders", async (req, res) => {
  const b = req.body;
  check(id(b.quantity) <= 1000);
  await query("INSERT INTO purchases(vendor,title,quantity) VALUES (?,?,?)", [
    id(b.vendor_id),
    string(b.book_title, 150),
    id(b.quantity),
  ]);
  res.json({ ok: true });
});
app.put("/api/admin/orders/:id", async (req, res) => {
  const r = await query(
    "UPDATE purchases SET received=1 WHERE id=? AND received=0",
    [id(req.params.id)],
  );
  check(r.affectedRows, 409, "Order unavailable.");
  res.json({ ok: true });
});
function admin(req, res, next) {
  check(req.user.role === "admin", 403, "Administrator required.");
  next();
}
app.get("/api/users", admin, async (req, res) =>
  res.json(await query("SELECT id,name,email,role FROM members ORDER BY name")),
);
app.post("/api/admin/users/add", admin, async (req, res) => {
  const b = req.body;
  await query("INSERT INTO members(name,email,role,digest) VALUES (?,?,?,?)", [
    string(b.name, 80),
    email(b.email),
    role(b.role),
    await digest(b.password),
  ]);
  res.status(201).json({ ok: true });
});
app.put("/api/admin/user-role", admin, async (req, res) => {
  const b = req.body;
  await transaction(async (q) => {
    const result = await q(
      "UPDATE members SET role=? WHERE id=? AND role!='admin'",
      [role(b.new_role), id(b.user_id)],
    );
    check(result.affectedRows, 403, "Protected or unknown account.");
    await q("DELETE FROM sessions WHERE member=?", [b.user_id]);
  });
  res.json({ ok: true });
});
app.use((err, req, res, next) => {
  if (err.publicStatus)
    return res.status(err.publicStatus).json({ error: err.message });
  if (err.code === "ER_DUP_ENTRY")
    return res
      .status(409)
      .json({ error: "That record already exists or is in use." });
  if (
    err.status === 400 ||
    err.status === 413 ||
    err.code === "ER_NO_REFERENCED_ROW_2"
  )
    return res.status(400).json({ error: "Invalid input." });
  console.error(
    "Library request failed",
    err.code || "configuration",
    err.message?.match(/max_[a-z_]+/i)?.[0] || "",
  );
  res.status(503).json({ error: "Library unavailable. Please try later." });
});
module.exports = app;
if (require.main === module) app.listen(process.env.PORT || 5001, "127.0.0.1");
