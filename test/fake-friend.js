// A pretend friend in the voice channel, with Discord's real end-to-end encryption (DAVE): the bot has to share its key with them,
// and they decrypt what it sends. It also plays Discord's part in that: announcing the friend to the bot, signed.
import { generateKeyPairSync, sign } from 'node:crypto';
import davey from '@snazzah/davey';

export const FRIEND = '8';

const number = (value, bytes) => { const b = Buffer.alloc(bytes); b.writeUIntBE(value, 0, bytes); return b; };
const sized = (data) => Buffer.concat([data.length < 64 ? number(data.length, 1) : number(0x4000 | data.length, 2), data]); // how MLS writes lengths
const groupId = (channel) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(channel)); return b; };

export function fakeFriend(channel) {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const point = publicKey.export({ type: 'spki', format: 'der' }).subarray(-65);
  const discord = Buffer.concat([sized(point), number(1, 2), sized(Buffer.from('discord'))]); // who may announce people
  const session = new davey.DAVESession(1, FRIEND, channel);
  session.setExternalSender(discord);

  return {
    discord,
    /** "Your friend wants in, here is their key": RFC 9420, an external Add proposal. */
    announcement() {
      const content = Buffer.concat([
        sized(groupId(channel)), Buffer.alloc(8), // the group, and its first round
        number(2, 1), number(0, 4), sized(Buffer.alloc(0)), // said by the first outsider on the list: Discord
        number(2, 1), number(1, 2), session.getSerializedKeyPackage(), // a proposal, to add
      ]);
      const head = Buffer.concat([number(1, 2), number(1, 2)]); // MLS 1.0, readable by all
      const signed = Buffer.concat([sized(Buffer.from('MLS 1.0 FramedContentTBS')), sized(Buffer.concat([head, content]))]);
      return Buffer.concat([number(0, 1), sized(Buffer.concat([head, content, sized(sign('sha256', signed, privateKey))]))]);
    },
    /** The bot answers with its decision and, right behind it, the invitation. Gives the decision back. */
    accept(answer) {
      for (let at = 1; at < answer.length - 2; at++) {
        if (answer.readUInt16BE(at) !== 2) continue; // an invitation starts with the number of its encryption
        try { session.processWelcome(answer.subarray(at)); return answer.subarray(0, at); } catch { /* not here yet */ }
      }
      throw new Error('there was no invitation in the answer');
    },
    decrypt: (packet, from) => session.decrypt(from, davey.MediaType.AUDIO, packet),
  };
}
