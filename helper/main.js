// Starts the helper: connects the extension's door, the Discord bot and the voice channel, and says in plain words what is going on.
import { PORT } from '../extension/shared.js';
import { Bot } from './bot.js';
import { openInBrowser } from './browser.js';
import { Call } from './call.js';
import { openDoor } from './door.js';
import { serve } from './session.js';
import { Settings } from './settings.js';
import { setupPage } from './setup-page.js';

const say = (text) => console.log(`${new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}  ${text}`);
const bot = new Bot(), call = new Call(), settings = new Settings();
const SETUP = `http://127.0.0.1:${PORT}`;
const show = () => { if (!process.argv.includes('--quiet')) openInBrowser(SETUP); };

const BOT_SAYS = {
  'no-token': () => `No bot yet. The setup page helps you with that: ${SETUP}`,
  'bad-token': () => `Discord refuses the bot's token. Put a new one in on the setup page: ${SETUP}`,
  connecting: () => 'Logging in to Discord...',
  offline: () => 'No connection to Discord. Trying again by itself.',
  ready: ({ name, servers }) => servers.length
    ? `Ready. ${name} is in: ${servers.map((server) => server.name).join(', ')}. Now use the extension in Chrome.`
    : `${name} is not in a server yet. Invite it on the setup page: ${SETUP}`,
};
let said = '';
bot.on('change', () => {
  const status = bot.status(), text = BOT_SAYS[status.state](status);
  if (text !== said) say(said = text);
});
call.on('change', ({ state, channelName, reason }) => {
  if (state === 'live') say(`Playing in "${channelName}".`);
  if (state === 'idle') say('Stopped.');
  if (state === 'failed') say(reason);
});

try {
  await openDoor({
    port: PORT,
    onPage: setupPage({ bot, call, settings }),
    onGuest(socket) {
      if (!settings.extensionSeen) settings.save({ extensionSeen: true });
      serve(socket, { bot, call });
    },
  });
} catch (error) {
  if (error.code !== 'EADDRINUSE') say(`Could not start: ${error.message}`);
  else { say('The helper is already running in another window. You can close this one.'); show(); }
  process.exit(1);
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.once(signal, async () => { await call.leave(); await bot.close(); process.exit(0); });
}
say('Tab to Discord is on. Leave this window open while you play music.');
say(`Settings: ${SETUP}`);
if (!settings.token || !settings.extensionSeen) show(); // the setup isn't finished
bot.login(settings.token);
