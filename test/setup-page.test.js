// The setup page's back side: who may change the bot, what happens to the token, and that it never comes back out.
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openDoor } from '../helper/door.js';
import { Settings, cleanToken } from '../helper/settings.js';
import { setupPage } from '../helper/setup-page.js';

// Made up, but in the shape of a real one.
const TOKEN = `${'A'.repeat(26)}.${'b'.repeat(6)}.${'C'.repeat(38)}`, OTHER = TOKEN.replace(/C/g, 'D');

async function setUp(t, answers = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'setup-page-')), settings = new Settings(folder), logins = [];
  const bot = { status: () => ({ state: 'ready', name: 'DJ', servers: [], invite: 'x' }), login: async (token) => { logins.push(token); return answers[token] ?? 'ready'; } };
  const call = Object.assign(new EventEmitter(), { left: 0, async leave() { this.left++; } });
  const door = await openDoor({ port: 0, onGuest() {}, onPage: setupPage({ bot, call, settings }) });
  t.after(async () => { await door.close(); rmSync(folder, { recursive: true }); });
  const page = `http://127.0.0.1:${door.port}`;
  const ask = (path, { method = 'GET', headers = {}, body } = {}) => new Promise((done, fail) => {
    const sent = request({ host: '127.0.0.1', port: door.port, path, method, headers }, async (answer) => {
      let text = '';
      for await (const piece of answer) text += piece;
      done({ code: answer.statusCode, text, headers: answer.headers });
    });
    sent.on('error', fail);
    sent.end(body);
  });
  const paste = (token, origin = page) => ask('/token', { method: 'POST', headers: { ...(origin && { origin }), 'content-type': 'application/json' }, body: JSON.stringify({ token }) });
  return { settings, folder, logins, call, ask, paste, page };
}

test('a good token is used, kept for next time, and never comes back out', async (t) => {
  const { paste, ask, logins, folder, call } = await setUp(t);
  const answer = await paste(`  Bot ${TOKEN}\n`);
  assert.equal(answer.code, 200);
  assert.deepEqual(logins, [TOKEN]);
  assert.equal(new Settings(folder).token, TOKEN);
  assert.equal(call.left, 1, 'the old bot leaves the channel first');
  const status = await ask('/status');
  assert.equal(JSON.parse(status.text).hasToken, true);
  for (const { text } of [answer, status]) assert.ok(!text.includes(TOKEN) && !text.includes('CCCC'));
});

test('a website can\'t give the helper another bot, or make it forget this one', async (t) => {
  const { paste, ask, logins, settings } = await setUp(t);
  await paste(TOKEN);
  for (const origin of ['https://evil.example', 'null', 'http://localhost:1234', null]) assert.equal((await paste(OTHER, origin)).code, 403, String(origin));
  assert.equal((await ask('/forget', { method: 'POST', headers: { origin: 'https://evil.example' } })).code, 403);
  assert.deepEqual(logins, [TOKEN]);
  assert.equal(settings.token, TOKEN);
});

test('a website name that points at this PC can\'t read anything', async (t) => {
  const { ask } = await setUp(t);
  const answer = await ask('/status', { headers: { host: 'evil.example' } });
  assert.deepEqual([answer.code, answer.text], [403, '']);
  assert.equal((await ask('/status')).headers['access-control-allow-origin'], undefined);
});

test('a refused token isn\'t kept, and the one that worked comes back', async (t) => {
  const { paste, logins, settings } = await setUp(t, { [OTHER]: 'bad-token' });
  await paste(TOKEN);
  assert.match(JSON.parse((await paste(OTHER)).text).problem, /does not know this token/);
  assert.equal(settings.token, TOKEN);
  assert.deepEqual(logins, [TOKEN, OTHER, TOKEN]);
});

test('something that is no token is refused without asking Discord', async (t) => {
  const { paste, logins, page, ask } = await setUp(t);
  for (const wrong of ['', '1'.repeat(18), 'a'.repeat(64), `${TOKEN} extra`, null, { a: 1 }]) {
    assert.match(JSON.parse((await paste(wrong)).text).problem, /not a bot token/, String(wrong));
  }
  assert.equal((await paste('x'.repeat(5000))).code, 413);
  assert.equal((await ask('/token', { method: 'POST', headers: { origin: page }, body: 'no json' })).code, 400);
  assert.deepEqual(logins, []);
  assert.equal(cleanToken(`"${TOKEN}"`), TOKEN);
});

test('forget takes the token off this PC', async (t) => {
  const { paste, ask, page, folder } = await setUp(t);
  await paste(TOKEN);
  await ask('/forget', { method: 'POST', headers: { origin: page } });
  assert.ok(!readFileSync(join(folder, 'settings.json'), 'utf8').includes(TOKEN));
});

test('only the page\'s own files can be read', async (t) => {
  const { ask } = await setUp(t);
  const page = await ask('/');
  assert.match(page.text, /Tab to Discord/);
  assert.match(page.headers['content-security-policy'], /default-src 'self'/);
  for (const path of ['/../main.js', '/settings.js', '/%2e%2e/main.js', '/constructor', '/token']) assert.equal((await ask(path)).code, 404, path);
});
