// Measures the test tones after their trip: breaks in the sound, left and right, and the delay.
import { OpusDecoder } from 'opus-decoder';

const RATE = 48000, BLOCK = 480; // 10 ms: a whole number of waves... of neither tone, so each block is windowed

export async function decode(packets) {
  const decoder = new OpusDecoder({ sampleRate: RATE, channels: 2, preSkip: 0 });
  await decoder.ready;
  const { channelData, samplesDecoded, errors } = decoder.decodeFrames(packets.map((packet) => new Uint8Array(packet)));
  decoder.free();
  return { left: channelData[0], right: channelData[1], samples: samplesDecoded, errors };
}

/** How strong one tone is in one block, and where in its wave it is (its phase, in degrees). */
function look(sound, start, size, frequency) {
  let re = 0, im = 0, weight = 0;
  for (let i = 0; i < size; i++) {
    const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * (i + 0.5) / size), angle = 2 * Math.PI * frequency * (start + i) / RATE;
    re += w * sound[start + i] * Math.cos(angle);
    im -= w * sound[start + i] * Math.sin(angle);
    weight += w;
  }
  return { level: 2 * Math.hypot(re, im) / weight, phase: Math.atan2(im, re) * 180 / Math.PI };
}
const turn = (degrees) => Math.abs(((degrees + 540) % 360) - 180);
const decibel = (ratio) => 20 * Math.log10(ratio);

/** An unbroken tone keeps its phase. A lost, doubled or empty piece of sound makes it jump or fade. */
export function findBreaks(sound, frequency, { size = BLOCK * 2, jump = 8, fade = 0.7 } = {}) {
  const levels = [], breaks = [];
  let before = null, biggest = 0;
  const blocks = [];
  for (let start = 0; start + size <= sound.length; start += BLOCK) blocks.push({ start, ...look(sound, start, size, frequency) });
  const usual = blocks.map((b) => b.level).sort((a, b) => a - b)[blocks.length >> 1];
  for (const block of blocks) {
    levels.push(block.level);
    const step = before === null ? 0 : turn(block.phase - before);
    biggest = Math.max(biggest, step);
    if (step > jump || block.level < usual * fade) {
      if (block.start - (breaks.at(-1)?.last ?? -Infinity) > size) breaks.push({ second: block.start / RATE, step, level: block.level / usual });
      breaks.at(-1).last = block.start;
    }
    before = block.phase;
  }
  return { breaks, level: usual, biggestStep: biggest, drift: blocks.length ? turn(blocks.at(-1).phase - blocks[0].phase) : 0 };
}

export function separation({ left, right }) {
  const start = RATE, size = Math.min(RATE, left.length - start);
  const l440 = look(left, start, size, 440).level, l660 = look(left, start, size, 660).level;
  const r440 = look(right, start, size, 440).level, r660 = look(right, start, size, 660).level;
  return { leftOverRight: decibel(l440 / r440), rightOverLeft: decibel(r660 / l660) };
}

/** From the moment the page makes a tick until the helper has it, in milliseconds, for every tick. */
export function delays({ left }, arrivals, ticks, frame = 960) {
  const size = 48, found = [];
  let quietSince = -Infinity;
  for (let start = 0; start + size <= left.length; start += size) {
    if (look(left, start, size, 6000).level < 0.12) continue;
    if (start - quietSince > RATE) {
      const packet = Math.floor(start / frame);
      const heard = arrivals[packet] + (start % frame) / RATE * 1000;
      const made = ticks.filter((tick) => tick <= heard).at(-1);
      if (made) found.push(heard - made);
    }
    quietSince = start;
  }
  return found;
}
