// Every way it can go wrong has its own message, and nothing is in the way when it works.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { FRAME } from '../extension/shared.js';
import { captureProblem, channelLabel, notice } from '../extension/words.js';

const channel = { name: 'Lounge', people: 0, open: true }, good = { state: 'ready', name: 'DJ', servers: [{ channels: [channel] }] };
const say = (bot, rest) => notice({ helper: 'on', bot, error: null, ...rest });

test('no message when all is well', () => assert.equal(say(good), null));

test('each problem names its own next step', () => {
  const cases = [
    [say(null, { helper: 'off' }), /start\.bat/], [say(null, { helper: 'busy' }), /Another Chrome window/],
    [say({ state: 'no-token' }), /no bot yet/], [say({ state: 'bad-token' }), /refuses/], [say({ state: 'offline' }), /no connection/],
    [say({ ...good, servers: [] }), /not in a Discord server/], [say({ ...good, servers: [{ channels: [{ ...channel, open: false }] }] }), /Speak/],
    [say(good, { error: 'The tab was closed' }), /tab was closed/],
  ];
  for (const [word, expected] of cases) assert.match(word.text, expected);
});

test('what has to be fixed on the setup page comes with a link to it', () => {
  for (const bot of [{ state: 'no-token' }, { state: 'bad-token' }, { ...good, servers: [] }]) assert.equal(say(bot).setup, true);
  assert.ok(!say({ state: 'offline' }).setup);
});

test('Chrome\'s own errors are translated', () => {
  assert.match(captureProblem('Chrome pages cannot be captured.'), /tab with your music/);
  assert.match(captureProblem('Extension has not been invoked for the current page'), /once more/);
  assert.match(captureProblem('Cannot capture a tab with an active stream.'), /already using/);
  assert.match(captureProblem('odd'), /\(odd\)/);
});

test('channel names show who is there', () => {
  assert.equal(channelLabel({ ...channel, people: 1 }), 'Lounge (1 person)');
  assert.equal(channelLabel({ ...channel, people: 3, open: false }), 'Lounge (3 people) - full or locked');
});

test('the sound thread cuts the same packet size as the rest', () => {
  const worklet = readFileSync(new URL('../extension/framer.worklet.js', import.meta.url), 'utf8');
  assert.equal(Number(worklet.match(/FRAME = (\d+)/)[1]), FRAME);
});
