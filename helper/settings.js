// What the helper remembers: the bot's token, and whether the extension has ever been here.
// It sits in your own user folder and not next to the program, so it can't go along when you give the program to a friend.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const PARTS = /^[\w-]{20,}\.[\w-]{5,}\.[\w-]{25,}$/; // a bot token is three pieces with dots between them

export class Settings {
  #file;
  #values = {};

  constructor(folder = process.env.TAB_TO_DISCORD_HOME ?? join(homedir(), '.tab-to-discord')) {
    this.folder = folder;
    this.#file = join(folder, 'settings.json');
    try { this.#values = JSON.parse(readFileSync(this.#file, 'utf8')) ?? {}; } catch { /* the first time, or damaged: start empty */ }
  }

  get token() { return this.#values.token || null; }
  get extensionSeen() { return Boolean(this.#values.extensionSeen); }

  save(change) {
    this.#values = { ...this.#values, ...change };
    mkdirSync(this.folder, { recursive: true, mode: 0o700 });
    writeFileSync(`${this.#file}.new`, JSON.stringify(this.#values, null, 2), { mode: 0o600 });
    renameSync(`${this.#file}.new`, this.#file); // never a half-written file
  }
}

/** The token out of what somebody pasted, or null when it can't be one. */
export function cleanToken(pasted) {
  const token = String(pasted ?? '').trim().replace(/^Bot\s+/i, '').replace(/^["']|["']$/g, '').trim();
  return PARTS.test(token) ? token : null;
}
