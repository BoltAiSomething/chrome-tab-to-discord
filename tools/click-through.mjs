// Clicks through the whole extension in the test browser: every state, start, stop, volume, hearing it too. Pictures land in test/out.
//   node tools/click-through.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import { openBrowser } from '../test/browser.js';
import { decode, separation } from '../test/measure.js';
import { standIn, toneSite } from '../test/stand-in.js';

const out = 'test/out', helper = standIn(), site = await toneSite(), browser = await openBrowser();
mkdirSync(out, { recursive: true });
let door, failed = 0;
const errors = [];
browser.context.on('weberror', (error) => errors.push(error.error().message));
const step = async (name, work) => {
  try { await work(); console.log(`ok    ${name}`); } catch (error) { failed++; console.log(`WRONG ${name}\n      ${error.message.split('\n').slice(0, 6).join('\n      ')}`); }
};
const flowing = async () => { const before = helper.packets.length; await wait(500); return helper.packets.length - before; };
const level = async () => { helper.packets.length = 0; await wait(700); const { left } = await decode(helper.packets); return Math.max(...left.subarray(4800)); };
const speakers = () => browser.inOffscreen(`(() => { const a = globalThis.ear, d = new Float32Array(a.fftSize); a.getFloatTimeDomainData(d); return Math.max(...d); })()`);

const page = await browser.context.newPage();
await page.goto(site.url);
await browser.clickExtension(page);
const { popup } = browser, { see } = popup;
const picture = (name) => popup.picture(`${out}/${name}.png`);
const READY = '!document.getElementById("controls").hidden && !document.getElementById("go").disabled && document.getElementById("go").textContent.startsWith("Play")';
const LIVE = 'document.body.classList.contains("live")', CHANNEL = 'document.getElementById("channel").value';

await step('helper off: says what to double-click', async () => { await see('The helper is off'); assert.equal(await popup.run('document.getElementById("controls").hidden'), true); await picture('1-helper-off'); });
door = await helper.open();
await step('helper starts: the popup notices by itself, and picks the channel with people in it', async () => {
  await popup.until(READY);
  assert.equal(await popup.run(CHANNEL), '2');
  await picture('2-ready');
});
await step('no token, no server: each has its message', async () => {
  helper.setBot({ state: 'no-token' }); await see('There is no bot yet'); assert.equal(await popup.run('document.getElementById("setup").hidden'), false); await picture('3-no-token');
  helper.setBot({ state: 'ready' }); await popup.until(READY);
});
// From here on everything that goes to the speakers can be measured.
await browser.inOffscreen(`(() => { const real = AudioNode.prototype.connect; AudioNode.prototype.connect = function (to, ...rest) {
  if (to instanceof AudioDestinationNode && this instanceof GainNode) { globalThis.ear = new AnalyserNode(this.context); real.call(this, globalThis.ear); }
  return real.call(this, to, ...rest); }; })()`);
await step('Play: live, stereo, the right channel, badge ON', async () => {
  await popup.set('#volume', 100);
  await popup.click('#go');
  await popup.until(LIVE);
  assert.equal(helper.joined.at(-1), '2');
  await wait(1500);
  const { leftOverRight, rightOverLeft } = separation(await decode(helper.packets));
  assert.ok(leftOverRight > 20 && rightOverLeft > 20, `${leftOverRight} ${rightOverLeft}`);
  assert.equal(await browser.badge(), 'ON');
  await picture('4-live');
});
await step('volume 50% makes it four times softer for friends, not for the PC', async () => {
  const loud = await level(), here = await speakers();
  await popup.set('#volume', 50);
  await wait(300);
  const soft = await level();
  assert.ok(Math.abs(loud / soft - 4) < 0.6, `${loud} ${soft}`);
  assert.ok(Math.abs(await speakers() - here) < 0.05);
});
await step('"I want to hear it too": on is sound, off is silence, friends keep hearing it', async () => {
  assert.ok(await speakers() > 0.1);
  await popup.click('#hear'); await wait(400);
  assert.ok(await speakers() < 0.001, String(await speakers()));
  assert.ok(await flowing() > 20);
  await popup.click('#hear'); await wait(400);
  assert.ok(await speakers() > 0.1);
});
await step('another channel while playing', async () => { await popup.set('#channel', 1); await wait(300); assert.equal(helper.joined.at(-1), '1'); assert.ok(await flowing() > 20); });
await step('popup closed: the music goes on, and the next popup knows about it', async () => {
  await popup.close();
  assert.ok(await flowing() > 20);
  await browser.clickExtension(page);
  await popup.until(LIVE);
  assert.equal(await popup.run('document.getElementById("go").textContent'), 'Stop');
  assert.equal(await popup.run(CHANNEL), '1');
});
await step('a web page can\'t reach the helper, also while it plays', async () => {
  assert.equal(await page.evaluate(() => new Promise((done) => { const s = new WebSocket('ws://127.0.0.1:47820'); s.onopen = () => done('in'); s.onclose = () => done('refused'); setTimeout(() => done('no answer'), 4000); })), 'refused');
  assert.ok(await flowing() > 20);
});
await step('play another tab instead', async () => {
  await popup.close();
  const other = await browser.context.newPage();
  await other.goto(`${site.url}?other`);
  await browser.clickExtension(other);
  const joins = helper.joined.length;
  await popup.click('#swap');
  await popup.until('document.getElementById("swap").hidden');
  assert.equal(helper.joined.length, joins, 'the bot stays in the channel, only the tab changes');
  assert.ok(await flowing() > 20);
  await popup.close();
  await other.close();
  await wait(500);
  assert.equal(await flowing(), 0);
  assert.equal(helper.call.channel, null);
  assert.equal(await browser.badge(), '!');
  await browser.clickExtension(page);
  await see('The tab was closed'); await picture('5-tab-closed');
});
await step('Stop: no packet after it, the bot is out, and Play works again', async () => {
  await popup.click('#go');
  await popup.until(LIVE);
  await popup.click('#go');
  await popup.until(`!${LIVE}`);
  await wait(100);
  assert.equal(await flowing(), 0);
  assert.equal(helper.call.channel, null);
  assert.equal(await browser.badge(), '');
  await popup.click('#go');
  await popup.until(LIVE);
});
await step('helper window closed while playing: says so, and sees it come back', async () => {
  await door.close();
  await see('The helper window was closed'); await picture('6-helper-closed');
  door = await helper.open();
  await popup.until(READY);
});
await step('popup closed and nothing playing: the hidden page goes away', async () => { await popup.close(); await wait(700); assert.equal(await browser.inOffscreen('1'), null); });
await step('no errors in any page', async () => assert.deepEqual(errors, []));

await browser.close(); door.close(); site.close();
console.log(failed ? `${failed} wrong` : 'all good');
process.exit(failed ? 1 : 0);
