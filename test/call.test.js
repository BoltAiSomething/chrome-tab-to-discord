// From the extension's line to Discord's voice server: does every packet arrive, unchanged, in order and on time?
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { EventEmitter, once } from 'node:events';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import WebSocket from 'ws';
import { Call } from '../helper/call.js';
import { extensionId, openDoor } from '../helper/door.js';
import { serve } from '../helper/session.js';
import { fakeDiscord } from './fake-discord.js';
import { fakeFriend } from './fake-friend.js';

const SILENCE = 'f8fffe';
const until = (call, state) => new Promise((done) => call.on('change', (news) => news.state === state && done(news)));

async function setUp(t, options, times) {
  const discord = await fakeDiscord(options), call = new Call(times);
  t.after(async () => { await call.leave(); discord.close(); });
  return { discord, call };
}

for (const mode of ['aead_aes256_gcm_rtpsize', 'aead_xchacha20_poly1305_rtpsize']) {
  test(`the whole way with ${mode}: same packets, same order`, async (t) => {
    const { discord, call } = await setUp(t, { mode });
    const bot = Object.assign(new EventEmitter(), { status: () => ({ state: 'ready' }), find: (id) => (id === '100' ? discord.channel() : null) });
    const door = await openDoor({ port: 0, onGuest: (socket) => serve(socket, { bot, call }) });
    t.after(() => door.close());
    const extension = new WebSocket(`ws://127.0.0.1:${door.port}`, { origin: `chrome-extension://${extensionId()}` });
    const live = until(call, 'live');
    await once(extension, 'open');
    extension.send(JSON.stringify({ type: 'join', channelId: '100' }));
    await live;

    const sent = Array.from({ length: 50 }, () => randomBytes(320));
    for (const packet of sent) { extension.send(packet); await wait(10); }
    await wait(100);
    assert.deepEqual(discord.heard.map((packet) => packet.opus.toString('hex')), sent.map((packet) => packet.toString('hex')));
    for (const [i, packet] of discord.heard.entries()) {
      if (i) assert.equal(packet.timestamp - discord.heard[i - 1].timestamp, 960);
    }
    assert.deepEqual(discord.notes.speaking, [1]);
    assert.ok(discord.notes.identify.max_dave_protocol_version >= 1, 'the bot tells Discord it can do end-to-end encryption');

    extension.close(); // Chrome is closed: the bot has to leave by itself
    await once(call, 'change');
    await wait(100);
    assert.deepEqual(discord.heard.slice(50).map((packet) => packet.opus.toString('hex')), Array(5).fill(SILENCE));
    assert.equal(discord.notes.left, 1);
  });
}

test('end-to-end encrypted: a friend hears exactly what was sent, and Discord in between can\'t', async (t) => {
  const friend = fakeFriend('100'), { discord, call } = await setUp(t, { friend });
  const live = until(call, 'live');
  call.join(discord.channel());
  await live;
  const inTime = await Promise.race([discord.encrypted.then(() => true), wait(3000, false, { ref: false })]);
  assert.ok(inTime, 'the call was never encrypted');
  const sent = Array.from({ length: 20 }, () => randomBytes(320));
  for (const packet of sent) { call.play(packet); await wait(5); }
  await wait(100);
  assert.equal(discord.heard.length, 20);
  for (const [i, { opus }] of discord.heard.entries()) {
    assert.ok(!opus.includes(sent[i].subarray(100, 200)), 'Discord sees no readable sound');
    assert.deepEqual(friend.decrypt(opus, '7'), sent[i]);
  }
});

test('packets that are too big or empty never reach Discord', async (t) => {
  const { discord, call } = await setUp(t);
  const socket = Object.assign(new EventEmitter(), { OPEN: 1, readyState: 1, send() {} });
  serve(socket, { bot: Object.assign(new EventEmitter(), { status: () => ({}), find: () => discord.channel() }), call });
  const live = until(call, 'live');
  socket.emit('message', Buffer.from('{"type":"join","channelId":"100"}'), false);
  await live;
  for (const nonsense of ['no json', 'null', '{"type":"constructor"}']) socket.emit('message', Buffer.from(nonsense), false);
  for (const size of [0, 1276, 1275]) socket.emit('message', Buffer.alloc(size, 1), true);
  await wait(100);
  assert.deepEqual(discord.heard.map((packet) => packet.opus.length), [1275]);
});

test('a channel that never answers gives a clear message instead of waiting forever', async (t) => {
  const { discord, call } = await setUp(t, { answers: false }, { joinTime: 300 });
  const failed = until(call, 'failed');
  call.join(discord.channel());
  assert.match((await failed).reason, /did not let the bot into that channel/);
});

test('taken out of the channel: says so, and does not sneak back in', async (t) => {
  const { discord, call } = await setUp(t, {}, { returnTime: 300 });
  const live = until(call, 'live'), failed = until(call, 'failed');
  call.join(discord.channel());
  await live;
  discord.kick();
  assert.match((await failed).reason, /taken out of the voice channel/);
  call.play(Buffer.alloc(100, 1));
  await wait(100);
  assert.equal(discord.heard.length, 0);
});

test('Stop and at once Start again: the goodbye of the first does not end the second', async (t) => {
  const { discord, call } = await setUp(t);
  const first = until(call, 'live');
  call.join(discord.channel());
  await first;
  call.leave();
  const second = new Promise((done) => call.on('change', (news) => news.state === 'live' && done()));
  call.join(discord.channel());
  await second;
  await wait(200);
  call.play(Buffer.alloc(77, 1));
  await wait(50);
  assert.equal(discord.heard.at(-1).opus.length, 77);
});

test('Start and at once Stop: the bot never ends up in the channel', async (t) => {
  const { discord, call } = await setUp(t);
  const states = [];
  call.on('change', ({ state }) => states.push(state));
  call.join(discord.channel());
  call.leave();
  await wait(300);
  assert.deepEqual(states, ['joining', 'idle']);
  assert.equal(discord.notes.identify, null);
});

test('going to another channel while playing: one bot, one place, still live', async (t) => {
  const { discord, call } = await setUp(t);
  const states = [];
  call.on('change', ({ state, channelId }) => states.push(`${state} ${channelId}`));
  const first = until(call, 'live');
  call.join(discord.channel('100'));
  await first;
  const second = new Promise((done) => call.on('change', (news) => news.state === 'live' && done()));
  call.join(discord.channel('200'));
  await second;
  assert.deepEqual(states, ['joining 100', 'live 100', 'joining 200', 'live 200']);
});
