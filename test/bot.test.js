// What the bot tells the extension about servers and channels, without a Discord account.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ChannelType, Collection, PermissionFlagsBits as May, PermissionsBitField } from 'discord.js';
import { Bot, describeServer, inviteLink } from '../helper/bot.js';

const everything = [May.ViewChannel, May.Connect, May.Speak];
const channel = (id, rawPosition, { type = ChannelType.GuildVoice, may = everything, members = [], full = false } = {}) => [id, {
  id, name: `c${id}`, type, rawPosition, full,
  members: new Collection(members.map((bot, i) => [i, { user: { bot } }])),
  permissionsFor: () => new PermissionsBitField(may),
}];

test('the list has voice channels only, in Discord\'s order, and says which ones the bot can use', () => {
  const server = describeServer({
    id: '1', name: 'Friends', members: { me: {} },
    channels: { cache: new Collection([
      channel('3', 2, { may: [May.ViewChannel, May.Connect] }), channel('2', 1, { members: [false, false, true] }),
      channel('4', 3, { full: true }), channel('5', 0, { type: ChannelType.GuildText }), channel('6', 4, { type: ChannelType.GuildStageVoice }),
    ]) },
  });
  assert.deepEqual(server.channels, [
    { id: '2', name: 'c2', people: 2, open: true },
    { id: '3', name: 'c3', people: 0, open: false },
    { id: '4', name: 'c4', people: 0, open: false },
  ]);
});

test('the invite asks for three rights and nothing more', () => {
  const asked = new PermissionsBitField(BigInt(new URL(inviteLink('42')).searchParams.get('permissions')));
  assert.deepEqual(asked.toArray().sort(), ['Connect', 'Speak', 'ViewChannel']);
});

test('without a token it says so and does not call Discord', async () => {
  const bot = new Bot();
  await bot.login(null);
  assert.equal(bot.status().state, 'no-token');
  assert.equal(bot.find('1'), null);
});
