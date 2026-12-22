// Opens a page in the person's own browser.
import { spawn } from 'node:child_process';

export function openInBrowser(url) {
  const [program, args] = process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
    : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  const child = spawn(program, args, { stdio: 'ignore', detached: true });
  child.on('error', () => {}); // no browser found: the address is in the window too
  child.unref();
}
