// Being in a voice channel: joining, passing sound on, leaving, and noticing when it goes wrong.
import { EventEmitter } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import { entersState, joinVoiceChannel, VoiceConnectionStatus as Status } from '@discordjs/voice';

const SILENCE = Buffer.from([0xf8, 0xff, 0xfe]);
const GOODBYE = 60; // ms for the last packets to get out before the line closes
const NOT_LET_IN = 'Discord did not let the bot into that channel. Check that it may join and speak there, then press Start again.';
const DROPPED = 'The bot was taken out of the voice channel, or Discord lost the connection.';

export class Call extends EventEmitter {
  #connection = null;
  #channel = null; // where we are or want to be
  #leaving = null; // the old line, while it says goodbye

  constructor({ joinTime = 20000, returnTime = 5000 } = {}) {
    super();
    this.joinTime = joinTime;
    this.returnTime = returnTime;
  }

  #say(state, reason) {
    this.emit('change', { state, reason, channelId: this.#channel?.id, channelName: this.#channel?.name });
  }

  /** channel: { id, name, guildId, adapterCreator } */
  async join(channel) {
    this.#channel = channel;
    this.#say('joining');
    this.#hangUp();
    await this.#leaving; // joining while the old line still closes would close the new one too
    if (this.#channel !== channel || this.#connection) return; // changed our mind meanwhile
    const connection = this.#connection = joinVoiceChannel({
      channelId: channel.id, guildId: channel.guildId, adapterCreator: channel.adapterCreator,
      selfDeaf: true, selfMute: false, // the bot never listens
    });
    const current = () => this.#connection === connection;
    connection.on('error', () => {}); // what follows from it arrives as a change of state
    connection.on(Status.Disconnected, async () => {
      // Being moved to another channel looks like this too, and comes back by itself within seconds.
      try {
        await Promise.any([
          entersState(connection, Status.Signalling, this.returnTime),
          entersState(connection, Status.Connecting, this.returnTime),
        ]);
      } catch { if (current()) this.#fail(DROPPED); }
    });
    try {
      await entersState(connection, Status.Ready, this.joinTime);
      if (current()) this.#say('live');
    } catch { if (current()) this.#fail(NOT_LET_IN); }
  }

  /**
   * One Opus packet, sent the moment it arrives. Chrome's sound clock sets the pace. A second clock here
   * would run a little faster or slower, and the sound would slowly pile up or run dry.
   */
  play(packet) {
    this.#connection?.playOpusPacket(packet);
  }

  /** Resolves when the bot is really out of the channel. */
  async leave() {
    if (this.#channel) {
      this.#hangUp();
      this.#channel = null;
      this.#say('idle');
    }
    await this.#leaving;
  }

  #fail(reason) {
    this.#hangUp();
    this.#say('failed', reason);
    this.#channel = null;
  }

  #hangUp() {
    const connection = this.#connection;
    if (!connection) return;
    this.#connection = null;
    // Discord asks for five silent packets at the end, or the last note can hang.
    for (let i = 0; i < 5; i++) connection.playOpusPacket(SILENCE);
    this.#leaving = wait(GOODBYE).then(() => { if (connection.state.status !== Status.Destroyed) connection.destroy(); });
  }
}
