const test = require("node:test");
const assert = require("node:assert/strict");
test("preview works without database credentials", async (t) => {
  delete process.env.LIBRARY_TEST_SOCKET;
  process.env.DB_PASSWORD = "";
  const server = require("./server").listen(0, "127.0.0.1");
  t.after(() => server.close());
  await require("node:events").once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  const home = await fetch(base);
  assert.match(await home.text(), /Library catalogue/);
  assert.equal(
    (await (await fetch(base + "/api/books?search=austen")).json()).length,
    1,
  );
  assert.equal((await fetch(base + "/api/users")).status, 503);
  for (const url of ["/client.js", "/style.css"])
    assert.equal((await fetch(base + url)).status, 200);
});
