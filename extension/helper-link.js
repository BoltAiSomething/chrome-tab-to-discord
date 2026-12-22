// The line to the helper program on this PC: connects, passes messages on, and says when the line is gone.
import { PORT, BUSY } from './shared.js';

const TOO_FAR_BEHIND = 32000; // about two seconds of sound still waiting: skip instead of falling further behind

export function linkToHelper({ onMessage, onState }) {
  let socket = null;

  function open() {
    if (socket) return;
    onState('connecting');
    const line = socket = new WebSocket(`ws://127.0.0.1:${PORT}`);
    line.binaryType = 'arraybuffer';
    line.onopen = () => onState('on');
    line.onmessage = ({ data }) => onMessage(JSON.parse(data));
    line.onclose = ({ code }) => { if (socket === line) { socket = null; onState(code === BUSY ? 'busy' : 'off'); } };
  }
  const ready = () => socket?.readyState === WebSocket.OPEN;

  return {
    open,
    send: (message) => { if (ready()) socket.send(JSON.stringify(message)); },
    sendPacket: (packet) => { if (ready() && socket.bufferedAmount < TOO_FAR_BEHIND) socket.send(packet); },
  };
}
