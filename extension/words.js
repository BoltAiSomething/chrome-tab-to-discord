// What the popup says when the music can't start yet, or stopped. Every message names the next thing to do.
export function notice({ helper, bot, error }) {
  if (error) return { text: error, bad: true };
  if (helper === 'connecting' && !bot) return { text: 'Looking for the helper on this PC...' };
  if (helper === 'busy') return { text: 'Another Chrome window is already using the helper. Stop it there first.', bad: true };
  if (helper !== 'on') return { text: 'The helper is off.\nDouble-click start.bat in the Tab to Discord folder. This window notices it by itself.' };
  if (!bot || bot.state === 'connecting') return { text: 'The bot is logging in to Discord...' };
  if (bot.state === 'no-token') return { text: 'There is no bot yet.', setup: true };
  if (bot.state === 'bad-token') return { text: 'Discord refuses the bot\'s token. It needs a new one.', bad: true, setup: true };
  if (bot.state === 'offline') return { text: 'The bot has no connection to Discord. It keeps trying by itself.', bad: true };
  if (!bot.servers.length) return { text: `${bot.name} is not in a Discord server yet.`, setup: true };
  if (!bot.servers.some((server) => server.channels.some((channel) => channel.open))) {
    return { text: `${bot.name} can't join any voice channel. Give it "View Channel", "Connect" and "Speak" in Discord.`, bad: true };
  }
  return null;
}

export function channelLabel({ name, people, open }) {
  const crowd = people === 0 ? '' : people === 1 ? ' (1 person)' : ` (${people} people)`;
  return `${name}${crowd}${open ? '' : ' - full or locked'}`;
}

/** Chrome's own errors, said so that you know what to do. */
export function captureProblem(message) {
  if (/chrome pages|extensions gallery|cannot be captured/i.test(message)) return 'Chrome doesn\'t let extensions use this page. Open the tab with your music and click the extension there.';
  if (/active stream/i.test(message)) return 'Another extension is already using this tab\'s sound. Turn that one off, or reload the tab.';
  if (/not been invoked/i.test(message)) return 'Close this little window and click the extension\'s button once more, on the tab with your music.';
  return `Chrome did not hand over the sound of this tab (${message}).`;
}
