require("dotenv").config({ quiet: true });
const { parse } = require("csv-parse/sync");
const { pool, configured, connect, transaction } = require("./database");
async function seed() {
  const limit = Number(process.argv[2]);
  if (!configured || !Number.isInteger(limit) || limit < 1 || limit > 10000)
    throw Error(
      "Set the database environment and choose a row count from 1 to 10000.",
    );
  const rows = parse(require("node:fs").readFileSync("./books_10000.csv"), {
    columns: true,
    skip_empty_lines: true,
    to: limit,
  });
  await connect();
  let count = 0;
  for (let i = 0; i < rows.length; i += 100) {
    await transaction(async (q) => {
      for (const b of rows.slice(i, i + 100)) {
        if ((await q("SELECT id FROM copies WHERE id=?", [b.copy_id])).length)
          continue;
        const [existing] = await q("SELECT id FROM titles WHERE isbn=?", [
          b.isbn,
        ]);
        const book =
          existing?.id ||
          (
            await q(
              "INSERT INTO titles(title,author,subject,isbn) VALUES(?,?,?,?)",
              [b.title, b.author, b.subject, b.isbn],
            )
          ).insertId;
        await q("INSERT INTO copies(id,book,shelf) VALUES(?,?,?)", [
          b.copy_id,
          book,
          b.location_tag,
        ]);
        count++;
      }
    });
  }
  console.log("Added", count, "copies.");
}
seed()
  .catch((err) => {
    console.error(
      "Import failed. Check the row limit and database setup.",
      err.code || "",
    );
    process.exitCode = 1;
  })
  .finally(() => pool && pool.end());
