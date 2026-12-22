// The setup page: ticks off each step by itself as soon as it's done, and hands the token to the helper.
const $ = (id) => document.getElementById(id);
const EVERY = 1500;
let state = null, changing = false, sending = false, hadServers = false;

const ORDER = ['bot', 'server', 'extension', 'play'];
const SAYS = {
  bot: 'Four small steps, once. After that it is one click on a tab.',
  server: 'Now the bot needs a way into your server.',
  extension: 'Almost there: the button in Chrome.',
  play: 'Everything is ready.',
};
const BOT_TROUBLE = {
  offline: 'No connection to Discord right now. It keeps trying by itself.',
  'bad-token': 'Discord does not know the saved token any more. It was probably reset. Paste the new one.',
};

function draw() {
  const { bot } = state, connected = state.hasToken && bot.state !== 'bad-token' && !changing;
  const done = { bot: connected, server: false, extension: state.extensionSeen, play: false };
  if (bot.state === 'ready') hadServers = bot.servers.length > 0;
  // A short break in the line to Discord must not throw away the ticks.
  done.server = connected && (hadServers || bot.state === 'offline');
  const now = ORDER.find((id) => !done[id]);
  for (const id of ORDER) $(id).className = done[id] ? 'done' : id === now ? 'now' : 'later';

  $('summary').textContent = connected && bot.state === 'offline' ? BOT_TROUBLE.offline : connected && bot.state === 'connecting' ? 'The bot is logging in to Discord...' : SAYS[now];
  $('bot-done').textContent = bot.name ? `Connected as ${bot.name}.` : 'Its token is saved.';
  $('server-done').textContent = bot.servers.length ? `It is in ${bot.servers.map((server) => server.name).join(', ')}.` : '';
  for (const id of ['invite', 'invite-more']) if (bot.invite) $(id).href = bot.invite;
  $('invite').hidden = $('invite-more').hidden = !bot.invite;
  $('folder').textContent = state.extensionFolder;
  if (bot.state === 'bad-token' && !sending && $('problem').hidden) complain(BOT_TROUBLE['bad-token']);
}
function complain(text) { $('problem').textContent = text ?? ''; $('problem').hidden = !text; }

async function look() {
  try {
    const news = await (await fetch('/status')).json();
    if (!sending) { state = news; draw(); }
  } catch { $('summary').textContent = 'The helper is off. Start it again, and this page goes on by itself.'; }
}
async function tell(path, body) {
  sending = true;
  try {
    const answer = await (await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
    state = answer;
    return answer;
  } catch { return { problem: 'The helper is off. Start it again.' }; } finally { sending = false; }
}

$('token-form').onsubmit = async (event) => {
  event.preventDefault();
  if (!$('token').value.trim()) return complain('Paste the token in the box first.');
  $('connect').disabled = true;
  $('connect').textContent = 'Connecting...';
  complain(null);
  const { problem } = await tell('/token', { token: $('token').value });
  $('connect').disabled = false;
  $('connect').textContent = 'Connect';
  if (problem) complain(problem); else { $('token').value = ''; changing = false; }
  if (state) draw();
};
$('change').onclick = () => { changing = true; complain(null); draw(); $('token').focus(); };
$('forget').onclick = async () => { await tell('/forget', {}); complain(null); draw(); };

async function copy(button, text) {
  await navigator.clipboard.writeText(text);
  button.textContent = 'Copied';
  setTimeout(() => { button.textContent = 'Copy'; }, 1500);
}
for (const button of document.querySelectorAll('[data-copy]')) button.onclick = () => copy(button, button.dataset.copy);
$('copy-folder').onclick = (event) => copy(event.target, state.extensionFolder);

look();
setInterval(look, EVERY);
