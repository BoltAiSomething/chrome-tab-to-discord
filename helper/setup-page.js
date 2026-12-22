// The setup page: hands out its files, tells it how things stand, and takes the bot's token. It never gives the token back.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { cleanToken } from './settings.js';

const FILES = { '/': ['index.html', 'text/html'], '/setup.css': ['setup.css', 'text/css'], '/setup.js': ['setup.js', 'text/javascript'], '/icon.png': ['../../extension/icons/48.png', 'image/png'] };
const EXTENSION = fileURLToPath(new URL('../extension', import.meta.url));
const LONGEST = 2000;
const NOT_A_TOKEN = 'That is not a bot token. A token is one long line with two dots in it. The Application ID, the Public Key and the Client Secret are something else.';

export function setupPage({ bot, call, settings }) {
  const status = () => ({ bot: bot.status(), hasToken: Boolean(settings.token), extensionSeen: settings.extensionSeen, extensionFolder: EXTENSION });

  async function takeToken(pasted) {
    const token = cleanToken(pasted);
    if (!token) return { problem: NOT_A_TOKEN };
    await call.leave();
    const state = await bot.login(token);
    if (state === 'bad-token') {
      if (settings.token && settings.token !== token) bot.login(settings.token); // the one that worked stays
      return { problem: 'Discord does not know this token. Was it reset later, or is a piece missing? Copy it again.' };
    }
    settings.save({ token });
    return {};
  }
  async function forget() {
    await call.leave();
    settings.save({ token: null });
    await bot.login(null);
    return {};
  }
  const orders = { '/token': ({ token }) => takeToken(token), '/forget': forget };

  return async (request, answer) => {
    const send = (code, type, body) => answer.writeHead(code, {
      'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
      'content-security-policy': "default-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'",
    }).end(body);
    const json = (code, value) => send(code, 'application/json', JSON.stringify(value));

    if (request.method === 'GET') {
      if (request.url === '/status') return json(200, status());
      const file = Object.hasOwn(FILES, request.url) && FILES[request.url];
      return file ? send(200, file[1], readFileSync(new URL(`./setup/${file[0]}`, import.meta.url))) : send(404, 'text/plain', 'Not here.');
    }
    const order = request.method === 'POST' && Object.hasOwn(orders, request.url) && orders[request.url];
    if (!order) return send(404, 'text/plain', 'Not here.');
    let body = '';
    for await (const piece of request) if ((body += piece).length > LONGEST) return json(413, { problem: NOT_A_TOKEN });
    try { body = JSON.parse(body || '{}') ?? {}; } catch { return json(400, { problem: 'That was not readable.' }); }
    json(200, { ...await order(body), ...status() });
  };
}
