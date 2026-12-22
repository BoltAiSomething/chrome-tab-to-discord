// The popup: shows how things stand, and passes your clicks on to offscreen.js, which does the playing.
import { PORT } from './shared.js';
import { captureProblem, channelLabel, notice } from './words.js';

const $ = (id) => document.getElementById(id);
const settings = { volume: 60, hear: true, channelId: null, ...await chrome.storage.local.get(['volume', 'hear', 'channelId']) };
const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
let state = { helper: 'connecting', bot: null, call: { state: 'idle' }, tab: null, error: null };
let problem = null; // something that went wrong in this popup, before offscreen.js was asked

const save = (change) => { Object.assign(settings, change); chrome.storage.local.set(change); };
const busy = () => Boolean(state.tab);
const show = (id, visible) => { $(id).hidden = !visible; };

function drawChannels() {
  const servers = state.bot?.servers ?? [], select = $('channel');
  if (select.dataset.shown === JSON.stringify(servers)) return; // redrawing would close an open list
  select.dataset.shown = JSON.stringify(servers);
  select.replaceChildren(...servers.map((server) => {
    const group = Object.assign(document.createElement('optgroup'), { label: server.name });
    group.append(...server.channels.map((channel) => Object.assign(document.createElement('option'), {
      value: channel.id, textContent: channelLabel(channel), disabled: !channel.open && channel.id !== state.call.channelId,
    })));
    return group;
  }));
  const all = servers.flatMap((server) => server.channels), usable = all.filter((channel) => channel.open);
  const pick = all.find((channel) => channel.id === (busy() ? state.call.channelId : settings.channelId))
    ?? usable.find((channel) => channel.people > 0) ?? usable[0];
  if (pick) select.value = pick.id;
}

function draw() {
  const word = problem ? { text: problem, bad: true } : notice(state);
  show('notice', word);
  $('notice').textContent = word?.text ?? '';
  $('notice').classList.toggle('bad', Boolean(word?.bad));
  show('setup', word?.setup);

  const usable = state.bot?.state === 'ready' && state.bot.servers.length > 0;
  show('controls', usable || busy());
  drawChannels();
  const live = busy() && state.call.state === 'live';
  document.body.classList.toggle('live', live);
  $('what').textContent = !busy() ? tab?.title ?? 'This tab' : live ? `Playing: ${state.tab.title}` : 'Joining the voice channel...';
  $('go').textContent = busy() ? 'Stop' : 'Play this tab in Discord';
  $('go').disabled = !busy() && !$('channel').value;
  show('swap', live && state.tab.id !== tab?.id);
}

/** Only this click gives Chrome's permission to use the tab's sound, so it's asked for here. */
async function play() {
  problem = null;
  try {
    const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id });
    port.postMessage({
      type: 'start', streamId, tab: { id: tab.id, title: tab.title },
      channelId: $('channel').value, volume: settings.volume, hear: settings.hear,
    });
    save({ channelId: $('channel').value });
  } catch (error) { problem = captureProblem(error.message); draw(); }
}

if (!await chrome.offscreen.hasDocument()) {
  await chrome.offscreen.createDocument({
    url: 'offscreen.html', reasons: ['USER_MEDIA'],
    justification: 'Keeps sending the tab\'s sound to Discord while the popup is closed.',
  });
}
const port = chrome.runtime.connect();
port.onMessage.addListener((news) => { state = news; draw(); });

$('volume').value = settings.volume;
$('percent').value = `${settings.volume}%`;
$('hear').checked = settings.hear;
$('volume').oninput = ({ target }) => {
  $('percent').value = `${target.value}%`;
  save({ volume: Number(target.value) });
  port.postMessage({ type: 'volume', value: settings.volume });
};
$('hear').onchange = ({ target }) => { save({ hear: target.checked }); port.postMessage({ type: 'hear', value: settings.hear }); };
$('channel').onchange = ({ target }) => { if (busy()) { save({ channelId: target.value }); port.postMessage({ type: 'move', channelId: target.value }); } };
$('controls').onsubmit = (event) => { event.preventDefault(); if (busy()) port.postMessage({ type: 'stop' }); else play(); };
$('swap').onclick = play;
$('setup').onclick = (event) => { event.preventDefault(); chrome.tabs.create({ url: `http://127.0.0.1:${PORT}/` }); };
draw();
