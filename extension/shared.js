// What the extension and the helper have to agree on. The helper reads this same file.
export const PORT = 47820;
export const BUSY = 4001; // close code: another Chrome window is already using the helper
export const FRAME = 960; // samples in one packet: 20 ms at 48 kHz, the size Discord expects
