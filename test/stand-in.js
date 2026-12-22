// The real door of the helper with a pretend bot behind it, and a small website with the test tones. For the browser checks.
import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PORT } from '../extension/shared.js';
import { openDoor } from '../helper/door.js';
import { serve } from '../helper/session.js';
import { Settings } from '../helper/settings.js';
import { setupPage } from '../helper/setup-page.js';

export const CHANNELS = [{ id: '1', name: 'Quiet room', people: 0, open: true }, { id: '2', name: 'Lounge', people: 2, open: true }, { id: '3', name: 'Officers', people: 1, open: false }];

export function standIn() {
  const packets = [], arrivals = [], joined = [];
  let status = { state: 'ready', name: 'Test bot', invite: 'https://discord.com/', servers: [{ id: '9', name: 'Test server', channels: CHANNELS }] };
  const bot = Object.assign(new EventEmitter(), { status: () => status, find: (id) => CHANNELS.find((channel) => channel.id === id) });
  const setBot = (change) => { status = { ...status, ...change }; bot.emit('change'); };
  // Pretends to log in: a token of only X's is one that Discord doesn't know.
  bot.login = async (token) => {
    await new Promise((done) => setTimeout(done, 300));
    setBot(token ? { state: /X{38}$/.test(token) ? 'bad-token' : 'ready' } : { state: 'no-token' });
    return status.state;
  };
  const folder = mkdtempSync(join(tmpdir(), 'stand-in-')), settings = new Settings(folder);
  process.once('exit', () => rmSync(folder, { recursive: true, force: true }));
  const call = Object.assign(new EventEmitter(), {
    channel: null,
    join(channel) {
      this.channel = channel;
      joined.push(channel.id);
      this.emit('change', { state: 'live', channelId: channel.id, channelName: channel.name });
    },
    play(packet) { packets.push(Buffer.from(packet)); arrivals.push(performance.timeOrigin + performance.now()); },
    async leave() { if (this.channel) { this.channel = null; this.emit('change', { state: 'idle' }); } },
  });
  return {
    packets, arrivals, joined, call,
    setBot, settings,
    open: () => openDoor({
      port: PORT,
      onPage: setupPage({ bot, call, settings }),
      onGuest(socket) { settings.save({ extensionSeen: true }); serve(socket, { bot, call }); },
    }),
  };
}

export async function toneSite(page = readFileSync(new URL('./tone-page.html', import.meta.url))) {
  const server = createServer((_, answer) => answer.setHeader('content-type', 'text/html').end(page));
  await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() };
}
