const mysql = require("mysql2/promise");
const bcrypt = require("bcrypt");
const {
  DB_HOST,
  DB_USER,
  DB_PASSWORD,
  DB_NAME,
  DB_PORT,
  DB_CA,
  LIBRARY_ADMIN_EMAIL,
  LIBRARY_ADMIN_PASSWORD,
} = process.env;
const socketPath = !process.env.VERCEL && process.env.LIBRARY_TEST_SOCKET;
const configured = Boolean(
  socketPath || (DB_HOST && DB_USER && DB_PASSWORD && DB_NAME),
);
const pool =
  configured &&
  mysql.createPool({
    ...(socketPath
      ? { socketPath }
      : {
          host: DB_HOST,
          port: Number(DB_PORT || 3306),
          ssl: {
            rejectUnauthorized: true,
            verifyIdentity: true,
            ...(DB_CA ? { ca: DB_CA.replace(/\\n/g, "\n") } : {}),
          },
        }),
    user: DB_USER,
    password: DB_PASSWORD,
    database: DB_NAME,
    connectionLimit: 1,
    maxIdle: 0,
    idleTimeout: 2500,
    queueLimit: 20,
    connectTimeout: 5000,
    timezone: "Z",
    charset: "utf8mb4",
  });
const tables = [
  "members (id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(80) NOT NULL, email VARCHAR(180) NOT NULL UNIQUE, digest CHAR(60) NOT NULL, role ENUM('student','librarian','admin') NOT NULL)",
  "sessions (token CHAR(64) PRIMARY KEY, member INT NOT NULL REFERENCES members(id), expires DATETIME NOT NULL, INDEX(member), INDEX(expires))",
  "attempts (bucket CHAR(64) PRIMARY KEY, hits INT DEFAULT 1, expires DATETIME NOT NULL, INDEX(expires))",
  "titles (id INT AUTO_INCREMENT PRIMARY KEY, title VARCHAR(150) NOT NULL, author VARCHAR(100) NOT NULL, subject VARCHAR(60) NOT NULL, isbn VARCHAR(30) UNIQUE)",
  "copies (id VARCHAR(40) PRIMARY KEY, book INT NOT NULL, shelf VARCHAR(50) NOT NULL, retired BOOLEAN DEFAULT FALSE, FOREIGN KEY(book) REFERENCES titles(id))",
  "loans (id INT AUTO_INCREMENT PRIMARY KEY, member INT NOT NULL, copy VARCHAR(40) NOT NULL, borrowed DATETIME DEFAULT CURRENT_TIMESTAMP, due DATETIME NOT NULL, returned DATETIME, active_copy VARCHAR(40) GENERATED ALWAYS AS (IF(returned IS NULL,copy,NULL)) STORED UNIQUE, FOREIGN KEY(member) REFERENCES members(id), FOREIGN KEY(copy) REFERENCES copies(id))",
  "messages (id INT AUTO_INCREMENT PRIMARY KEY, member INT NOT NULL, message VARCHAR(300) NOT NULL, sent DATETIME DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(member) REFERENCES members(id))",
  "vendors (id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(100) NOT NULL UNIQUE)",
  "purchases (id INT AUTO_INCREMENT PRIMARY KEY, vendor INT NOT NULL, title VARCHAR(150) NOT NULL, quantity INT NOT NULL, received BOOLEAN DEFAULT FALSE, FOREIGN KEY(vendor) REFERENCES vendors(id))",
  "versions (id INT PRIMARY KEY)",
];
const examples = [
  ["Frankenstein", "Mary Shelley", "Science fiction"],
  ["Pride and Prejudice", "Jane Austen", "Fiction"],
  ["The Art of War", "Sun Tzu", "Strategy"],
  ["The Time Machine", "H. G. Wells", "Science fiction"],
  ["Walden", "Henry David Thoreau", "Nature"],
].map(([title, author, subject], i) => ({ id: i + 1, title, author, subject }));
// Serverless instances can freeze before the pool idle timer fires.
// Keep one connection for the request and close it as the response finishes.
const requests = new (require("node:async_hooks").AsyncLocalStorage)();
function scope(req, res, next) {
  const context = {};
  const close = () => {
    context.closed = true;
    if (context.connection) {
      context.connection.destroy();
      context.connection = null;
    }
  };
  res.once("finish", close);
  res.once("close", close);
  requests.run(context, next);
}
async function useConnection() {
  const ctx = requests.getStore();
  if (!ctx) return acquire();
  if (ctx.closed) throw Error("Response ended");
  if (!ctx.connection) {
    const db = await acquire();
    if (ctx.closed) {
      db.destroy();
      throw Error("Response ended");
    }
    ctx.connection = db;
  }
  return ctx.connection;
}
// Only retry acquisition. No statement or transaction has run at this point.
async function acquire() {
  for (let i = 0; ; i++) {
    try {
      return await pool.getConnection();
    } catch (error) {
      if (
        i >= 3 ||
        ![
          "ER_USER_LIMIT_REACHED",
          "ER_CON_COUNT_ERROR",
          "ER_TOO_MANY_USER_CONNECTIONS",
        ].includes(error.code)
      )
        throw error;
      await new Promise((resolve) =>
        setTimeout(resolve, 500 * 2 ** i + Math.random() * 200),
      );
    }
  }
}
async function query(sql, args = [], db) {
  const connection = db || (await useConnection());
  try {
    return (await connection.execute(sql, args))[0];
  } finally {
    if (!db && !requests.getStore()) connection.release();
  }
}
async function transaction(fn) {
  const db = await useConnection();
  try {
    await db.beginTransaction();
    const result = await fn((sql, args = []) => query(sql, args, db));
    await db.commit();
    return result;
  } catch (error) {
    await db.rollback();
    throw error;
  } finally {
    if (!requests.getStore()) db.release();
  }
}
async function initialize() {
  try {
    if ((await query("SELECT id FROM versions WHERE id=1")).length) return;
  } catch (e) {
    if (e.code !== "ER_NO_SUCH_TABLE") throw e;
  }
  if (
    !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(LIBRARY_ADMIN_EMAIL || "") ||
    !LIBRARY_ADMIN_PASSWORD ||
    LIBRARY_ADMIN_PASSWORD.trim() !== LIBRARY_ADMIN_PASSWORD ||
    LIBRARY_ADMIN_PASSWORD.length < 14 ||
    Buffer.byteLength(LIBRARY_ADMIN_PASSWORD) > 72
  )
    throw Error("Missing initial administrator");
  for (const t of tables)
    await query("CREATE TABLE IF NOT EXISTS " + t + " ENGINE=InnoDB");
  const hash = await bcrypt.hash(LIBRARY_ADMIN_PASSWORD, 12);
  try {
    await transaction(async (q) => {
      await q("INSERT INTO versions VALUES (1)");
      await q(
        "INSERT INTO members(name,email,digest,role) VALUES ('Library administrator',?,?,'admin')",
        [LIBRARY_ADMIN_EMAIL.toLowerCase(), hash],
      );
      for (const b of examples) {
        const row = await q(
          "INSERT INTO titles(title,author,subject) VALUES (?,?,?)",
          [b.title, b.author, b.subject],
        );
        await q("INSERT INTO copies(id,book,shelf) VALUES (?,?,?)", [
          "BK-" + b.id,
          row.insertId,
          "A1",
        ]);
      }
    });
  } catch (error) {
    if (
      error.code !== "ER_DUP_ENTRY" ||
      !(await query("SELECT id FROM versions WHERE id=1")).length
    )
      throw error;
  }
}
let ready;
async function connect() {
  if (!ready)
    ready = initialize().catch((err) => {
      ready = null;
      throw err;
    });
  return ready;
}
module.exports = {
  scope,
  pool,
  configured,
  connect,
  examples,
  query,
  transaction,
};
