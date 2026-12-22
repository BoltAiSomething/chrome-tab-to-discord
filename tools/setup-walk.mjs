// Walks through the setup page like somebody who has nothing yet, in the test browser. Pictures land in test/out.
//   node tools/setup-walk.mjs
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { PORT } from '../extension/shared.js';
import { openBrowser } from '../test/browser.js';
import { standIn, toneSite } from '../test/stand-in.js';

const token = (end) => `${'A'.repeat(26)}.${'b'.repeat(6)}.${end.repeat(38)}`; // made up
const helper = standIn();
const servers = helper.setBot({ state: 'no-token', name: null, invite: null, servers: [] }) ?? [{ id: '9', name: 'Test server', channels: [{ id: '2', name: 'Lounge', people: 2, open: true }] }];
let door = await helper.open();
const site = await toneSite(), browser = await openBrowser(), page = await browser.context.newPage();
mkdirSync('test/out', { recursive: true });
const picture = (name) => page.screenshot({ path: `test/out/setup-${name}.png`, fullPage: true });
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
let failed = 0;
const step = async (name, work) => {
  try { await work(); console.log(`ok    ${name}`); } catch (error) { failed++; console.log(`WRONG ${name}\n      ${error.message.split('\n').slice(0, 6).join('\n      ')}`); }
};
const at = (id) => page.locator(`#${id}.now`).waitFor({ timeout: 6000 });
await page.setViewportSize({ width: 1100, height: 900 });

await step('nothing yet: starts at the bot, the rest waits', async () => { await page.goto(`http://127.0.0.1:${PORT}/`); await at('bot'); assert.equal(await page.locator('li.later').count(), 3); await picture('1-start'); });
await step('the wrong thing pasted: says what a token looks like', async () => {
  await page.fill('#token', '1'.repeat(18)); await page.click('#connect');
  await page.getByText('That is not a bot token').waitFor({ timeout: 5000 }); await picture('2-wrong');
});
await step('a token Discord doesn\'t know', async () => { await page.fill('#token', token('X')); await page.keyboard.press('Enter'); await page.getByText('Discord does not know this token').waitFor({ timeout: 5000 }); });
await step('a good token: ticked, the box is empty again, and the invite is ready', async () => {
  helper.setBot({ name: 'Test bot', invite: 'https://discord.com/oauth2/authorize?client_id=1' });
  await page.fill('#token', token('C')); await page.click('#connect');
  await at('server'); await page.getByText('Connected as Test bot').waitFor();
  assert.equal(await page.inputValue('#token'), '');
  assert.match(await page.getAttribute('#invite', 'href'), /client_id=1$/); await picture('3-invite');
});
await step('invited: the page notices by itself', async () => {
  helper.setBot({ servers }); await at('extension');
  assert.match(await page.textContent('#folder'), /extension$/); await picture('4-extension');
});
await step('the copy buttons', async () => {
  await browser.context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.click('#copy-folder');
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), await page.textContent('#folder'));
});
await step('the extension\'s button clicked once: the last tick', async () => {
  const tab = await browser.context.newPage(); await tab.goto(site.url);
  await browser.clickExtension(tab); await browser.popup.until('!document.getElementById("controls").hidden'); await browser.popup.close(); await tab.close();
  await page.bringToFront(); await at('play'); await picture('5-ready');
});
await step('a break in the line to Discord keeps the ticks', async () => { helper.setBot({ state: 'offline', name: null, servers: [] }); await page.getByText('keeps trying by itself').waitFor({ timeout: 5000 }); assert.equal(await page.locator('li.done').count(), 3); });
await step('another bot, and forgetting it', async () => {
  helper.setBot({ state: 'ready', name: 'Test bot', servers }); await page.click('#change'); await at('bot');
  await page.fill('#token', token('D')); await page.click('#connect'); await at('play');
  await page.click('#forget'); await at('bot'); assert.equal(helper.settings.token, null);
});
await step('on a phone-sized window nothing sticks out', async () => { await page.setViewportSize({ width: 380, height: 800 }); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); });
await step('helper closed: says so, and goes on when it\'s back', async () => {
  await page.setViewportSize({ width: 1100, height: 900 }); const before = errors.length;
  await door.close(); await page.getByText('The helper is off').waitFor({ timeout: 5000 });
  door = await helper.open(); await page.getByText('Four small steps').waitFor({ timeout: 5000 });
  errors.length = before; // Chrome writes down each call that found nobody home
});
await step('no errors on the page', async () => assert.deepEqual(errors, []));

await browser.close(); await door.close(); site.close();
console.log(failed ? `${failed} wrong` : 'all good');
process.exit(failed ? 1 : 0);
