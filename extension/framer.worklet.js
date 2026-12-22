// Cuts the tab's sound into blocks of 20 ms, left and right kept apart. Runs on Chrome's sound thread.
const FRAME = 960; // the same as in shared.js: a worklet can't import it here

registerProcessor('framer', class extends AudioWorkletProcessor {
  block = new Float32Array(FRAME * 2);
  filled = 0;

  process([input]) {
    const left = input[0], right = input[1] ?? left, length = left?.length ?? 128;
    for (let i = 0; i < length; i++) {
      this.block[this.filled] = left ? left[i] : 0;
      this.block[FRAME + this.filled] = right ? right[i] : 0;
      if (++this.filled === FRAME) {
        this.port.postMessage(this.block, [this.block.buffer]);
        this.block = new Float32Array(FRAME * 2);
        this.filled = 0;
      }
    }
    return true;
  }
});
