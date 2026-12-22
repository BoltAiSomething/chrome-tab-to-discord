// Who gets in at the helper's door, and who doesn't.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { networkInterfaces } from 'node:os';
import { connect } from 'node:net';
import { test } from 'node:test';
import WebSocket from 'ws';
import { BUSY } from '../extension/shared.js';
import { extensionId, openDoor } from '../helper/door.js';

const OURS = `chrome-extension://${extensionId()}`;

async function door(t) {
  const guests = [], server = await openDoor({ port: 0, onGuest: (socket) => { guests.push(socket); socket.send('welcome'); } });
  t.after(() => server.close());
  const { port } = server;
  const knock = async (headers, host = '127.0.0.1') => {
    const socket = new WebSocket(`ws://${host}:${port}`, { headers });
    const answer = await Promise.race([
      once(socket, 'message').then(() => 'in'),
      once(socket, 'unexpected-response').then(([, answer]) => { socket.on('error', () => {}); socket.terminate(); return answer.statusCode; }),
      once(socket, 'close').then(([code]) => code),
    ]);
    return { answer, socket };
  };
  return { guests, knock, port };
}

test('our extension gets in, and the next one after it has left', async (t) => {
  const { knock, guests } = await door(t);
  const first = await knock({ origin: OURS });
  assert.equal(first.answer, 'in');
  first.socket.close();
  await once(guests[0], 'close');
  assert.equal((await knock({ origin: OURS })).answer, 'in');
});

test('web pages, other extensions and programs without a name stay out', async (t) => {
  const { knock, guests } = await door(t);
  const strangers = ['https://www.youtube.com', 'http://127.0.0.1:47820', 'null', `chrome-extension://${'a'.repeat(32)}`, `${OURS}.evil.com`, undefined];
  for (const origin of strangers) assert.equal((await knock(origin === undefined ? {} : { origin })).answer, 401, String(origin));
  assert.equal(guests.length, 0);
});

test('a website name that points at this PC stays out, even with our name on it', async (t) => {
  const { knock, port } = await door(t);
  assert.equal((await knock({ origin: OURS, host: `evil.example:${port}` })).answer, 401);
});

test('a second Chrome window is told the helper is busy, and the first keeps its place', async (t) => {
  const { knock, guests } = await door(t);
  const first = await knock({ origin: OURS });
  assert.equal((await knock({ origin: OURS })).answer, BUSY);
  assert.equal(first.socket.readyState, WebSocket.OPEN);
  assert.equal(guests.length, 1);
});

test('another PC in the house finds no door at all', async (t) => {
  const { port } = await door(t);
  const own = Object.values(networkInterfaces()).flat().find((one) => one.family === 'IPv4' && !one.internal);
  if (!own) return t.skip('this PC has no network right now');
  const socket = connect(port, own.address);
  const result = await Promise.race([once(socket, 'connect').then(() => 'open'), new Promise((done) => socket.once('error', (e) => done(e.code)))]);
  socket.destroy();
  assert.equal(result, 'ECONNREFUSED');
});
