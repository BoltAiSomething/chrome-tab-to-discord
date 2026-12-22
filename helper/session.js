// The conversation with the extension: what it may ask for, and what it is told.
const MAX_OPUS = 1275; // the largest packet Opus can make

/** bot: the list of channels (bot.js). call: the voice channel we're in (call.js). */
export function serve(socket, { bot, call }) {
  const tell = (message) => { if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message)); };
  const tellBot = () => tell({ type: 'bot', ...bot.status() });
  const tellCall = (status) => tell({ type: 'call', ...status });

  bot.on('change', tellBot);
  call.on('change', tellCall);
  tellBot();

  socket.on('message', (data, isPacket) => {
    if (isPacket) {
      if (data.length > 0 && data.length <= MAX_OPUS) call.play(data);
      return;
    }
    let message;
    try { message = JSON.parse(data); } catch { return; }
    if (message?.type === 'leave') call.leave();
    if (message?.type === 'join') {
      const channel = bot.find(message.channelId);
      if (channel) call.join(channel);
      else tellCall({ state: 'failed', reason: 'That voice channel is gone. Pick another one.' });
    }
  });

  socket.on('close', () => {
    bot.off('change', tellBot);
    call.off('change', tellCall);
    call.leave(); // Chrome was closed: don't leave a silent bot behind
  });
}
