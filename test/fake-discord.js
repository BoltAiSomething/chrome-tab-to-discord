// A stand-in for Discord's voice server on this PC: the same handshake, UDP and packet encryption, but no account and no real channel.
// With `friend` (fake-friend.js) the call is end-to-end encrypted too, as Discord demands since March 2026.
import { execFileSync } from 'node:child_process';
import { createDecipheriv, randomBytes } from 'node:crypto';
import { createSocket } from 'node:dgram';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { WebSocketServer } from 'ws';
import { FRIEND } from './fake-friend.js';

process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'; // this test process talks to its own home-made certificate only

function certificate() {
  const folder = mkdtempSync(join(tmpdir(), 'fake-discord-'));
  try {
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=localhost',
      '-keyout', 'key.pem', '-out', 'cert.pem'], { cwd: folder, stdio: 'ignore', env: { ...process.env, MSYS_NO_PATHCONV: '1' } });
    return { key: readFileSync(join(folder, 'key.pem')), cert: readFileSync(join(folder, 'cert.pem')) };
  } finally { rmSync(folder, { recursive: true, force: true }); }
}

export async function fakeDiscord({ mode = 'aead_aes256_gcm_rtpsize', answers = true, friend = null } = {}) {
  const heard = [], notes = { speaking: [], identify: null, left: 0 }, secret = randomBytes(32), ssrc = 4242;
  const encrypted = new Promise((done) => { notes.encrypted = done; });
  const udp = createSocket('udp4'), https = createServer(certificate()), voice = new WebSocketServer({ server: https });
  udp.bind(0, '127.0.0.1');
  https.listen(0, '127.0.0.1');
  await Promise.all([once(udp, 'listening'), once(https, 'listening')]);

  udp.on('message', (data, from) => {
    if (data.length === 74 && data.readUInt16BE(0) === 1) { // "what is my address?"
      const answer = Buffer.alloc(74);
      answer.writeUInt16BE(2, 0); answer.writeUInt16BE(70, 2); answer.writeUInt32BE(ssrc, 4);
      answer.write(from.address, 8); answer.writeUInt16BE(from.port, 72);
      return udp.send(answer, from.port, from.address);
    }
    if (data[0] !== 0x80) return; // a sign of life
    const header = data.subarray(0, 12), body = data.subarray(12, -4), counter = data.subarray(-4);
    heard.push({ opus: decrypt(header, body, counter), sequence: data.readUInt16BE(2), timestamp: data.readUInt32BE(4), at: performance.now() });
  });
  function decrypt(header, body, counter) {
    if (mode.includes('xchacha20')) {
      return Buffer.from(xchacha20poly1305(secret, Buffer.concat([counter, Buffer.alloc(20)]), header).decrypt(body));
    }
    const lock = createDecipheriv('aes-256-gcm', secret, Buffer.concat([counter, Buffer.alloc(8)]));
    lock.setAAD(header);
    lock.setAuthTag(body.subarray(-16));
    return Buffer.concat([lock.update(body.subarray(0, -16)), lock.final()]);
  }

  voice.on('connection', (socket) => {
    const say = (op, d) => socket.send(JSON.stringify({ op, d }));
    const sayBinary = (op, data) => socket.send(Buffer.concat([Buffer.from([0, 1, op]), data]));
    if (!answers) return;
    say(8, { heartbeat_interval: 40000 });
    socket.on('message', (data, isBinary) => {
      if (isBinary) {
        if (data[0] === 26) sayBinary(27, friend.announcement()); // the bot showed its key: now it hears who else is there
        if (data[0] === 28) { sayBinary(29, Buffer.concat([Buffer.from([0, 0]), friend.accept(data.subarray(1))])); setTimeout(notes.encrypted, 50); }
        return;
      }
      const { op, d } = JSON.parse(data);
      if (op === 0) { notes.identify = d; say(2, { ssrc, ip: '127.0.0.1', port: udp.address().port, modes: [mode] }); }
      if (op === 1) {
        say(4, { mode: d.data.mode, secret_key: [...secret], dave_protocol_version: friend ? 1 : 0 });
        if (friend) { say(11, { user_ids: [FRIEND] }); sayBinary(25, friend.discord); }
      }
      if (op === 3) say(6, { t: d.t });
      if (op === 5) notes.speaking.push(d.speaking);
    });
  });

  let methods;
  return {
    heard, notes, encrypted,
    /** A voice channel the way bot.js hands it to call.js. */
    channel: (id = '100') => ({
      id, name: `Channel ${id}`, guildId: `guild-${https.address().port}`,
      adapterCreator(given) {
        methods = given;
        return {
          destroy() {},
          sendPayload({ d }) {
            if (d.channel_id === null) { notes.left++; return true; }
            setImmediate(() => {
              given.onVoiceStateUpdate({ session_id: 'session', user_id: '7', guild_id: d.guild_id, channel_id: d.channel_id });
              given.onVoiceServerUpdate({ token: 'fake', guild_id: d.guild_id, endpoint: `localhost:${https.address().port}` });
            });
            return true;
          },
        };
      },
    }),
    /** Somebody takes the bot out of the channel. */
    kick() { for (const socket of voice.clients) socket.close(4014); },
    close() { for (const socket of voice.clients) socket.terminate(); voice.close(); https.close(); udp.close(); },
  };
}
