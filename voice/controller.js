import { ChannelType, SlashCommandBuilder } from 'discord.js';
import { joinVoiceChannel } from '@discordjs/voice';
import { VoiceRoom } from './room.js';

export const command = new SlashCommandBuilder().setName('alan').setDescription('Control AlinBot voice')
  .addSubcommand(s => s.setName('join').setDescription('Start local speech recognition with everyone’s permission'))
  .addSubcommand(s => s.setName('leave').setDescription('Stop listening and leave your room'))
  .addSubcommand(s => s.setName('status').setDescription('Check voice status and time to first audio'));

function connect(channel, reply) {
  const connection = joinVoiceChannel({
    guildId: channel.guild.id,
    channelId: channel.id,
    adapterCreator: channel.guild.voiceAdapterCreator,
    selfDeaf: false,
    selfMute: false,
    daveEncryption: true,
  });
  return new VoiceRoom(channel, connection, reply);
}

// Commands are registered for just the configured server. Never move an
// existing session or its history into another room.
export function controller(reply, open = connect) {
  let room;
  return {
    async run(action, channel) {
      if (room?.closed) room = undefined;
      if (!channel || channel.type !== ChannelType.GuildVoice) return 'Join a regular voice channel first.';
      if (room && channel.id !== room.channel.id) return 'I’m already in another room.';
      if (action === 'leave') {
        if (!room) return 'I’m not connected.';
        room.close('Leave requested');
        return 'Disconnected. Voice memory cleared.';
      }
      if (room) {
        const stats = room.lastLatency ? ' Last reply started after ' + room.lastLatency + ' ms.' : '';
        return (room.turn ? 'Answering.' : 'In your room. Start with “Alanbot” followed by your question.') + stats;
      }
      if (action !== 'join') return 'I’m not connected.';
      if (!channel.joinable || !channel.speakable) return 'I need View Channel, Connect and Speak, and a free spot.';
      room = open(channel, reply);
      await room.start();
      return 'Listening locally. Say “Alanbot, tell us a joke.” Addressed turns use OpenAI and ElevenLabs. Use /alan leave to stop.';
    },

    voiceChange(before, after, botId) {
      if (!room || room.closed || after.guild.id !== room.channel.guild.id) return;
      if (after.id === botId && after.channelId !== room.channel.id) {
        room.close('Removed or moved');
      } else if (before.channelId === room.channel.id && after.channelId !== room.channel.id) {
        room.forget(after.id);
        if (![...room.channel.members.values()].some(member => !member.user.bot)) room.close('Room empty');
      }
    },

    stop() { room?.close('Shutdown'); },
  };
}
