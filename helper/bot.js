// The Discord bot's account: logging in, and which voice channels it can see.
import { EventEmitter } from 'node:events';
import { ChannelType, Client, Events, GatewayIntentBits, PermissionFlagsBits as May } from 'discord.js';

const NEEDS = [May.ViewChannel, May.Connect, May.Speak];
const PERMISSIONS = NEEDS.reduce((sum, one) => sum | one, 0n);
const AGAIN = 15000;
const LIST_CHANGES = [
  Events.GuildCreate, Events.GuildDelete, Events.GuildUpdate, Events.ChannelCreate, Events.ChannelDelete,
  Events.ChannelUpdate, Events.GuildRoleUpdate, Events.GuildMemberUpdate, Events.VoiceStateUpdate,
];

export const inviteLink = (id) => `https://discord.com/oauth2/authorize?client_id=${id}&scope=bot&permissions=${PERMISSIONS}`;

export class Bot extends EventEmitter {
  #client = null;
  #state = 'connecting'; // no-token, bad-token, connecting, offline, ready
  #soon = null;
  #retry = null;
  #turn = 0;

  #set(state) { this.#state = state; this.emit('change'); }

  /** Logs in, also when another bot is still logged in. Gives the state it ended in. */
  async login(token) {
    const turn = ++this.#turn, late = () => turn !== this.#turn; // late: a newer login has started meanwhile
    clearTimeout(this.#retry);
    const old = this.#client;
    this.#client = null;
    this.#set(token ? 'connecting' : 'no-token');
    await old?.destroy();
    if (!token || late()) return this.#state;

    const client = this.#client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates] });
    const now = (state) => () => { if (!late()) this.#set(state); };
    client.on(Events.Error, () => {}); // discord.js reconnects by itself
    client.on(Events.ClientReady, now('ready'));
    client.on(Events.ShardReconnecting, now('offline'));
    client.on(Events.ShardResume, now('ready'));
    client.on(Events.ShardReady, () => { if (client.isReady()) now('ready')(); });
    client.on(Events.Invalidated, now('bad-token'));
    for (const event of LIST_CHANGES) client.on(event, () => this.#changedSoon());
    try { await client.login(token); } catch (error) {
      await client.destroy();
      if (late()) return this.#state;
      const refused = error.code === 'TokenInvalid' || error.status === 401;
      this.#set(refused ? 'bad-token' : 'offline');
      if (!refused) this.#retry = setTimeout(() => this.login(token), AGAIN);
    }
    return this.#state;
  }

  /** Ten people joining at once is one new list, not ten. */
  #changedSoon() {
    this.#soon ??= setTimeout(() => { this.#soon = null; this.emit('change'); }, 250);
  }

  status() {
    const ready = this.#state === 'ready';
    return {
      state: this.#state,
      name: ready ? this.#client.user.username : null,
      invite: ready ? inviteLink(this.#client.user.id) : null,
      servers: ready ? this.#client.guilds.cache.map(describeServer) : [],
    };
  }

  /** What call.js needs to join, or null when the channel is gone. */
  find(channelId) {
    const channel = this.#state === 'ready' ? this.#client.channels.cache.get(channelId) : null;
    if (channel?.type !== ChannelType.GuildVoice) return null;
    return { id: channel.id, name: channel.name, guildId: channel.guild.id, adapterCreator: channel.guild.voiceAdapterCreator };
  }

  async close() {
    this.#turn++;
    clearTimeout(this.#retry);
    clearTimeout(this.#soon);
    await this.#client?.destroy();
  }
}

export function describeServer(guild) {
  const channels = [...guild.channels.cache.values()]
    .filter((channel) => channel.type === ChannelType.GuildVoice)
    .sort((a, b) => a.rawPosition - b.rawPosition)
    .map((channel) => ({
      id: channel.id,
      name: channel.name,
      people: channel.members.filter((member) => !member.user.bot).size,
      open: Boolean(channel.permissionsFor(guild.members.me)?.has(NEEDS)) && !channel.full,
    }));
  return { id: guild.id, name: guild.name, channels };
}
