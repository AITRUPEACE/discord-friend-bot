import { ActivityType, Client, Events, GatewayIntentBits, MessageFlags } from 'discord.js';
import { installed } from './model.js';
import { controller, command } from './controller.js';
import { createProvider } from './providers.js';

const required = ['DISCORD_BOT_TOKEN', 'DISCORD_GUILD_ID', 'OPENAI_API_KEY', 'ELEVENLABS_API_KEY', 'ELEVENLABS_VOICE_ID'];
const missing = required.filter(name => !process.env[name]?.trim());
if (missing.length) {
  console.error('Set these variables in .env', missing.join(', '));
  process.exit(1);
}
if (!installed()) {
  console.error('Run npm run setup to install local speech recognition.');
  process.exit(1);
}

const guildId = process.env.DISCORD_GUILD_ID;
if (!/^\d{17,20}$/.test(guildId)) {
  console.error('DISCORD_GUILD_ID must be the numeric server ID.');
  process.exit(1);
}
const voice = controller(createProvider({
  openaiKey: process.env.OPENAI_API_KEY,
  model: process.env.VOICE_MODEL || undefined,
  elevenKey: process.env.ELEVENLABS_API_KEY,
  voiceId: process.env.ELEVENLABS_VOICE_ID,
  persona: 'You are AlinBot, nicknamed Alanbot, the playful, sarcastic friend from the Discord group. ' +
    'You main Junkrat in Overwatch, love coffee and your dog Nelly. Use dry banter, occasionally say “like”, ' +
    'and give a straight answer when asked. Only use the conversation you actually heard. ' +
    'Do not claim to be a real person or read out the name of the speaker.',
}));

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
  presence: { activities: [{ type: ActivityType.Listening, name: '“Alanbot” in voice • local speech recognition' }] },
});
async function shutdown(code) {
  process.exitCode = code;
  voice.stop();
  await client.destroy();
}

client.once(Events.ClientReady, async () => {
  const guild = client.guilds.cache.get(guildId);
  if (!guild) {
    console.error('Check DISCORD_GUILD_ID and invite the bot to that server.');
    return shutdown(1);
  }
  try {
    await guild.commands.create(command); // Upsert only /alan. Preserve other commands.
    console.log('Ready. Use /alan join in your Discord server.');
  } catch {
    console.error('Could not register /alan. Check the applications.commands scope.');
    await shutdown(1);
  }
});

client.on(Events.InteractionCreate, async interaction => {
  if (!interaction.isChatInputCommand() || interaction.commandName !== command.name ||
      interaction.guildId !== guildId || !interaction.inCachedGuild()) return;
  try {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const channel = interaction.guild.voiceStates.cache.get(interaction.user.id)?.channel;
    const result = await voice.run(interaction.options.getSubcommand(), channel);
    await interaction.editReply(result);
  } catch {
    console.error('Voice command failed.');
    if (interaction.deferred) await interaction.editReply('Voice command failed. Check permissions and the host logs.').catch(() => {});
  }
});

client.on(Events.VoiceStateUpdate, (before, after) => voice.voiceChange(before, after, client.user.id));
client.on(Events.Error, () => console.warn('Discord client error'));
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => shutdown(0));

try {
  await client.login(process.env.DISCORD_BOT_TOKEN);
} catch {
  console.error('Discord login failed. Check DISCORD_BOT_TOKEN and network access.');
  await shutdown(1);
}
