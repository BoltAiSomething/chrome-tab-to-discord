// The long sound test: tab -> extension -> helper, for real, with everything measured. Discord itself is not in it.
//   node tools/soak.mjs [seconds]
import { mkdirSync, writeFileSync } from 'node:fs';
import { openBrowser } from '../test/browser.js';
import { decode, delays, findBreaks, separation } from '../test/measure.js';
import { standIn, toneSite } from '../test/stand-in.js';

const seconds = Number(process.argv[2] ?? 20), out = new URL('../test/out/', import.meta.url);
const { packets, arrivals, open } = standIn(), door = await open(), site = await toneSite();
const browser = await openBrowser();
try {
  const page = await browser.context.newPage();
  await page.goto(site.url);
  await browser.clickExtension(page);
  await browser.popup.until('!document.getElementById("go").disabled && !document.getElementById("controls").hidden');
  await browser.popup.set('#volume', 100);
  await browser.popup.click('#go');
  await browser.popup.until('document.body.classList.contains("live")');
  await browser.popup.close(); // the music has to go on without the popup
  const cpu = process.cpuUsage();
  for (let left = seconds; left > 0; left -= 60) {
    await new Promise((done) => setTimeout(done, Math.min(left, 60) * 1000));
    console.log(`${packets.length} packets`);
  }
  const { user, system } = process.cpuUsage(cpu), ticks = await page.evaluate('ticks');
  const got = [...packets], at = [...arrivals];
  const sound = await decode(got), gaps = at.slice(1).map((time, i) => time - at[i]).sort((a, b) => a - b);
  const late = delays(sound, at, ticks), pick = (list, part) => list[Math.floor((list.length - 1) * part)]?.toFixed(1);
  const sorted = [...late].sort((a, b) => a - b), mean = (list) => (list.reduce((a, b) => a + b, 0) / list.length).toFixed(1);
  const START = 0.5; // the sound fades in during the first tenth of a second: that is no break
  const L = findBreaks(sound.left, 440), R = findBreaks(sound.right, 660);
  const report = {
    seconds: +((at.at(-1) - at[0]) / 1000).toFixed(1), packets: got.length, soundSeconds: +(sound.samples / 48000).toFixed(1),
    decodeErrors: sound.errors.length, breaksLeft: L.breaks.filter((one) => one.second > START), breaksRight: R.breaks.filter((one) => one.second > START),
    level: [L.level, R.level], separationDb: separation(sound),
    delayMs: { ticks: late.length, median: pick(sorted, .5), worst: pick(sorted, 1), firstTen: mean(late.slice(0, 10)), lastTen: mean(late.slice(-10)) },
    betweenPacketsMs: { median: pick(gaps, .5), p99: pick(gaps, .99), worst: pick(gaps, 1) },
    kbitPerSecond: +(got.reduce((sum, packet) => sum + packet.length, 0) * 8 / (sound.samples / 48000) / 1000).toFixed(0),
    helperCpuPercent: +((user + system) / 1e4 / seconds).toFixed(2),
  };
  mkdirSync(out, { recursive: true });
  writeFileSync(new URL('soak.json', out), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally { await browser.close(); door.close(); site.close(); }
process.exit(0);
