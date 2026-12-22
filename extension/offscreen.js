// Keeps the music going while the popup is closed: starts and stops, and tells the popup how things stand.
import { linkToHelper } from './helper-link.js';
import { startSound } from './sound.js';

const RETRY = 2000;
const state = { helper: 'connecting', bot: null, call: { state: 'idle' }, tab: null, error: null };
let sound = null, panel = null, attempt = 0;

const link = linkToHelper({
  onState(helper) {
    state.helper = helper;
    if (helper !== 'on' && helper !== 'connecting') {
      state.bot = null;
      if (sound) end('The helper window was closed, so the music stopped. Double-click start.bat to go on.');
      if (panel) setTimeout(() => panel && link.open(), RETRY);
    }
    tell();
  },
  onMessage(message) {
    if (message.type === 'bot') state.bot = message;
    if (message.type === 'call') {
      const before = state.call.state;
      state.call = message;
      if (sound && message.state === 'failed') end(message.reason);
      if (sound && message.state === 'idle' && before === 'live') end('The bot was changed on the setup page, so the music stopped.');
    }
    tell();
  },
});

function tell() {
  panel?.postMessage(state);
  const badge = state.error ? 'error' : sound && state.call.state === 'live' ? 'live' : 'none';
  chrome.runtime.sendMessage({ badge }).catch(() => {}); // the badge can wait: nobody listening is no problem
  if (!panel && !sound && !state.error) window.close(); // nothing left to do
}

async function start({ streamId, tab, channelId, volume, hear }) {
  const mine = ++attempt;
  sound?.stop();
  sound = null;
  state.error = null;
  try {
    const started = await startSound({
      streamId, volume, hear,
      onPacket: (packet) => { if (sound === started && state.call.state === 'live') link.sendPacket(packet); },
      onEnd: (reason) => { if (sound === started) end(reason); },
    });
    if (mine !== attempt) return started.stop(); // Stop was pressed meanwhile
    sound = started;
    state.tab = tab;
    const there = state.call.state === 'live' && state.call.channelId === channelId; // only the tab changes
    if (!there) link.send({ type: 'join', channelId });
  } catch (error) {
    if (mine === attempt) end(`Chrome did not hand over the sound of this tab (${error.message}).`);
  }
  tell();
}

function end(reason = null) {
  attempt++;
  sound?.stop();
  sound = null;
  state.tab = null;
  state.call = { state: 'idle' };
  state.error = reason;
  link.send({ type: 'leave' });
  tell();
}

const orders = {
  start,
  stop: () => end(),
  move: ({ channelId }) => link.send({ type: 'join', channelId }),
  volume: ({ value }) => sound?.setVolume(value),
  hear: ({ value }) => sound?.setHear(value),
};

chrome.runtime.onConnect.addListener((port) => {
  panel = port;
  port.onMessage.addListener((order) => orders[order.type]?.(order));
  port.onDisconnect.addListener(() => {
    if (panel !== port) return;
    panel = null;
    state.error = null; // it was on screen, so it has been seen
    tell();
  });
  link.open();
  tell();
});
