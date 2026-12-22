// The door of the helper: only this PC gets in, and there only our own extension and our own setup page.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { WebSocketServer } from 'ws';
import { BUSY } from '../extension/shared.js';

/** Chrome makes an extension's ID out of the key in its manifest, so the ID is the same on every PC. */
export function extensionId(manifest = new URL('../extension/manifest.json', import.meta.url)) {
  const { key } = JSON.parse(readFileSync(manifest, 'utf8'));
  const hash = createHash('sha256').update(Buffer.from(key, 'base64')).digest('hex').slice(0, 32);
  return [...hash].map((digit) => String.fromCharCode(97 + parseInt(digit, 16))).join('');
}

/**
 * onGuest(socket): the extension. One at a time: a second Chrome window is told it's busy.
 * onPage(request, answer): the setup page.
 */
export function openDoor({ port, onGuest, onPage }) {
  const extension = `chrome-extension://${extensionId()}`;
  return new Promise((resolve, reject) => {
    let guest = null;
    const server = createServer((request, answer) => {
      const page = `http://${here()}`;
      // Any website can send something to this PC. Changing anything takes a request that comes from our own page.
      const ours = request.headers.host === here() && (request.method === 'GET' || request.headers.origin === page);
      if (ours && onPage) return onPage(request, answer);
      answer.writeHead(403).end();
    });
    // The Host check stops a website whose name was pointed at this PC.
    const here = () => `127.0.0.1:${server.address().port}`;
    const sockets = new WebSocketServer({
      server, maxPayload: 4096, perMessageDeflate: false,
      // A browser always tells the truth about Origin: a web page can't pretend to be the extension.
      verifyClient: ({ req }) => req.headers.origin === extension && req.headers.host === here(),
    });
    sockets.once('error', reject);
    sockets.on('connection', (socket) => {
      socket.on('error', () => {}); // a broken message only closes this one connection
      if (guest) return socket.close(BUSY, 'busy');
      guest = socket;
      socket.on('close', () => { guest = null; });
      onGuest(socket);
    });
    server.listen(port, '127.0.0.1', () => resolve({
      port: server.address().port,
      clients: sockets.clients,
      close() {
        for (const socket of sockets.clients) socket.terminate();
        sockets.close();
        server.closeAllConnections();
        return new Promise((done) => server.close(done));
      },
    }));
  });
}
