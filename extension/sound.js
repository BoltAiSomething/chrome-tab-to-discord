// Turns one tab's sound into Opus packets, and lets the person at the PC keep hearing it.
import { FRAME } from './shared.js';

const RATE = 48000, BITRATE = 128000;
const loudness = (percent) => (percent / 100) ** 2; // half on the slider sounds like half
const glide = (param, value, context) => param.setTargetAtTime(value, context.currentTime, 0.02); // no click

/** Starts right away: Chrome's permission for the tab (streamId) is only good for a few seconds. */
export async function startSound({ streamId, volume, hear, onPacket, onEnd }) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: streamId } },
  });
  const context = new AudioContext({ sampleRate: RATE, latencyHint: 'interactive' });
  let encoder, stopped = false;

  function stop() {
    if (stopped) return;
    stopped = true;
    for (const track of stream.getTracks()) track.stop();
    if (encoder?.state === 'configured') encoder.close();
    context.close();
  }
  const fail = (reason) => { if (!stopped) { stop(); onEnd(reason); } };

  try {
    await context.audioWorklet.addModule('framer.worklet.js');
    encoder = new AudioEncoder({
      output: (chunk) => { const packet = new Uint8Array(chunk.byteLength); chunk.copyTo(packet); onPacket(packet); },
      error: () => fail('Chrome could not turn the sound into Discord\'s format. Press Start again.'),
    });
    encoder.configure({
      codec: 'opus', sampleRate: RATE, numberOfChannels: 2, bitrate: BITRATE,
      opus: { frameDuration: FRAME / RATE * 1e6, application: 'audio', signal: 'music' },
    });
  } catch (error) { stop(); throw error; }

  // Chrome silences a tab while it is captured, so "hear" plays it back here.
  const source = context.createMediaStreamSource(stream);
  const toSpeakers = new GainNode(context, { gain: hear ? 1 : 0 });
  const toDiscord = new GainNode(context, { gain: loudness(volume) });
  const framer = new AudioWorkletNode(context, 'framer', {
    numberOfOutputs: 1, channelCount: 2, channelCountMode: 'explicit', channelInterpretation: 'speakers',
  });
  source.connect(toSpeakers).connect(context.destination);
  source.connect(toDiscord).connect(framer).connect(context.destination); // the framer's own output is silent

  let blocks = 0;
  framer.port.onmessage = ({ data }) => {
    if (stopped) return;
    const sound = new AudioData({
      format: 'f32-planar', sampleRate: RATE, numberOfFrames: FRAME, numberOfChannels: 2,
      timestamp: blocks++ * FRAME / RATE * 1e6, data,
    });
    encoder.encode(sound);
    sound.close();
  };
  stream.getAudioTracks()[0].onended = () => fail('The tab was closed, so the music stopped.');

  return {
    stop,
    setVolume: (percent) => glide(toDiscord.gain, loudness(percent), context),
    setHear: (on) => glide(toSpeakers.gain, on ? 1 : 0, context),
  };
}
