// The measuring tool itself: it has to notice a break, or a good result from the long sound test means nothing.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { delays, findBreaks, separation } from './measure.js';

const tone = (seconds, frequency, gain = 0.25) => Float32Array.from({ length: seconds * 48000 }, (_, i) => gain * Math.sin(2 * Math.PI * frequency * i / 48000));
const without = (sound, from, count) => Float32Array.from([...sound.subarray(0, from), ...sound.subarray(from + count)]);

test('an unbroken tone has no breaks', () => assert.deepEqual(findBreaks(tone(10, 440), 440).breaks, []));

test('one lost packet is noticed, and only that one', () => {
  for (const frequency of [440, 660]) {
    const { breaks } = findBreaks(without(tone(10, frequency), 240000, 960), frequency);
    assert.equal(breaks.length, 1, `${frequency} Hz`);
    assert.ok(Math.abs(breaks[0].second - 5) < 0.05);
  }
});

test('128 lost samples and 10 ms of nothing are noticed too', () => {
  assert.equal(findBreaks(without(tone(10, 440), 240000, 128), 440).breaks.length, 1);
  assert.equal(findBreaks(tone(10, 440).fill(0, 240000, 240480), 440).breaks.length, 1);
});

test('swapped or mixed sides are noticed', () => {
  const left = tone(3, 440), right = tone(3, 660), mixed = left.map((value, i) => (value + right[i]) / 2);
  assert.ok(separation({ left, right }).leftOverRight > 40);
  assert.ok(separation({ left: right, right: left }).leftOverRight < -40);
  assert.ok(Math.abs(separation({ left: mixed, right: mixed }).leftOverRight) < 1);
});

test('a tick that arrives 70 ms later is measured as 70 ms', () => {
  const left = tone(8, 440), tick = 3 * 48000;
  for (let i = 0; i < 480; i++) left[tick + i] += 0.5 * Math.sin(2 * Math.PI * 6000 * i / 48000);
  const arrivals = Array.from({ length: 400 }, (_, i) => 1000 + i * 20 + 70), [delay] = delays({ left }, arrivals, [1000 + 3000]);
  assert.ok(Math.abs(delay - 70) <= 1, `${delay}`);
});
