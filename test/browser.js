// Starts a separate, invisible, silent test browser with the extension in it. Never your own Chrome.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { extensionId } from '../helper/door.js';

const EXTENSION = resolve(import.meta.dirname, '../extension');

export async function openBrowser({ executablePath = process.env.TEST_BROWSER } = {}) {
  const profile = mkdtempSync(join(tmpdir(), 'tab-to-discord-test-'));
  const context = await chromium.launchPersistentContext(profile, {
    executablePath, headless: true, channel: executablePath ? undefined : 'chromium',
    ignoreDefaultArgs: ['--disable-extensions', '--mute-audio'], // muted, the captured sound would be silent too
    args: [
      // No speakers for this browser. Measured: Windows sees no sound from it at all, and capturing a tab still works.
      '--disable-audio-output', '--autoplay-policy=no-user-gesture-required', '--enable-unsafe-extension-debugging',
      `--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`,
    ],
  });
  const id = extensionId(), cdp = await context.browser().newBrowserCDPSession();


  /** Sends one command to a page that Playwright doesn't show: the popup and the hidden page. Null when it isn't there. */
  async function command(page, method, params = {}) {
    const { targetInfos } = await cdp.send('Target.getTargets');
    const target = targetInfos.find((info) => info.url === `chrome-extension://${id}/${page}`);
    if (!target) return null;
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId: target.targetId, flatten: false });
    const answer = new Promise((done) => {
      const listen = (event) => {
        const message = event.sessionId === sessionId && JSON.parse(event.message);
        if (message?.id === 1) { cdp.off('Target.receivedMessageFromTarget', listen); done(message); }
      };
      cdp.on('Target.receivedMessageFromTarget', listen);
    });
    await cdp.send('Target.sendMessageToTarget', { sessionId, message: JSON.stringify({ id: 1, method, params }) });
    const { result, error } = await answer;
    await cdp.send('Target.detachFromTarget', { sessionId }).catch(() => {});
    if (error || result.exceptionDetails) throw new Error(error?.message ?? result.exceptionDetails.exception?.description);
    return result;
  }
  const run = async (page, expression) => (await command(page, 'Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }))?.result.value ?? null;

  const popup = {
    run: (expression) => run('popup.html', expression),
    async until(expression, time = 6000) {
      for (const end = Date.now() + time; Date.now() < end; await wait(50)) if (await popup.run(expression).catch(() => false)) return;
      throw new Error(`never happened: ${expression}\nthe popup says: ${await popup.run('document.body.innerText')}`);
    },
    see: (text) => popup.until(`document.body.innerText.includes(${JSON.stringify(text)})`),
    click: (selector) => popup.run(`document.querySelector('${selector}').click()`),
    set: (selector, value) => popup.run(`(() => { const e = document.querySelector('${selector}'); e.value = '${value}';
      for (const type of ['input', 'change']) e.dispatchEvent(new Event(type, { bubbles: true })); })()`),
    async picture(file) { writeFileSync(file, Buffer.from((await command('popup.html', 'Page.captureScreenshot')).data, 'base64')); },
    async close() {
      await popup.run('setTimeout(() => window.close())');
      for (let i = 0; i < 40 && await command('popup.html', 'Runtime.evaluate', { expression: '1' }).catch(() => true); i++) await wait(50);
      if (await popup.run('1')) throw new Error('the popup did not close');
      await wait(100);
    },
  };

  return {
    context, id, popup,
    /** Clicks the extension's button on this page, like a person does. The real popup opens. */
    async clickExtension(page) {
      await page.bringToFront();
      const { targetInfos } = await cdp.send('Target.getTargets', { filter: [{ type: 'tab' }] });
      const tab = targetInfos.find((info) => info.url === page.url()); // so each test tab needs its own address
      await cdp.send('Extensions.triggerAction', { id, targetId: tab.targetId });
      await popup.until('document.getElementById("go").textContent !== ""');
    },
    /** Runs JavaScript in the hidden page that keeps the music going. */
    inOffscreen: (expression) => run('offscreen.html', expression),
    async badge() {
      const [worker] = context.serviceWorkers();
      return (worker ?? await context.waitForEvent('serviceworker', { timeout: 5000 })).evaluate(() => chrome.action.getBadgeText({}));
    },
    async close() {
      await context.close();
      rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    },
  };
}
