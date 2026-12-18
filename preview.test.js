const test = require('node:test');
const assert = require('node:assert/strict');
process.env.DB_PASSWORD = '';
test('catalogue preview works without MySQL', async t => {
    const server = require('./server').listen(0, '127.0.0.1');
    t.after(() => server.close());
    await require('node:events').once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port;
    const home = await fetch(base);
    assert.equal(home.status, 200);
    assert.match(await home.text(), /Library catalogue/);
    assert.equal((await fetch(base + '/api/books')).status, 503);
});
