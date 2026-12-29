# AlinBot 2K4

## Voice mode

Run the Node entry point for voice. The original Python entry point below is a separate text bot with unsolicited replies. Stop that process before starting voice mode with the same Discord token. Voice mode ignores text messages and answers out loud in the current room.

### Setup

1. Install Node.js 24 and use a machine with outbound Discord voice UDP and HTTPS/WebSocket access. The setup script uses the system `tar` with bzip2 support. No Python, FFmpeg or GPU is required for voice.
2. Invite the Discord application to your test server with the `bot` and `applications.commands` scopes. Give it View Channel, Connect and Speak. Voice mode uses the Guilds and Guild Voice States intents. No privileged message content or member list intent is needed.
3. Run these commands from the repo root.

   ```sh
   npm ci
   npm run setup
   ```

4. Fill in `.env` locally. Setup copies [.env.example](.env.example) if you have no existing file. Keep existing values and add any missing variables. Use an ElevenLabs voice you have permission to use.

   | Variable | Value |
   | --- | --- |
   | `DISCORD_BOT_TOKEN` | Bot token from the Discord Developer Portal |
   | `DISCORD_GUILD_ID` | Server ID, available via Copy Server ID in Discord Developer Mode |
   | `OPENAI_API_KEY` | OpenAI API key with Chat Completions access |
   | `ELEVENLABS_API_KEY` | ElevenLabs API key with text-to-speech access |
   | `ELEVENLABS_VOICE_ID` | ID copied from the voice in ElevenLabs, separate from its display name |
   | `VOICE_MODEL` | Optional streaming chat model. Defaults to `gpt-5.4-mini` with reasoning disabled. Voice mode uses a short persona prompt and does not load the old text fine-tune. |

5. Run `npm test` for local checks, then `npm start`. Startup registers only `/alan` in the configured server. Keep the process running.

### First call

Ask everyone in the room before enabling speech recognition. Let newcomers know the bot is listening. Join a regular voice channel, run `/alan join` and wait for confirmation. Command confirmations are private.

- **Say “Hey Alan Bot, who do you main in Overwatch?”** Pronounce “Alan” and “bot” distinctly and follow with your question in the same breath. Each new question needs the name again. Try “Alanbot, tell us a joke” next.
- Say “We were talking about Alanbot” or “Who wants coffee?” and expect silence. A name alone opens no listening window. Only an initial Alanbot, Alinbot or corresponding spelling variant, optionally after “hey”, can trigger a reply. Speech recognition can still mishear a name or miss an accent.
- Run `/alan status` to see the last delay from the last non-silence packet to the local player starting. This includes the 400 ms pause detector and excludes the network trip back to listeners. Check the host log for recognition and playback timings. Live timing depends on the network and both providers. The target is two seconds.
- Use `/alan leave` to stop, including during a response. A disconnect, forced move or the last human leaving also ends the session. Join again to restart. Only people in the current room can control it. Limit the command to trusted roles in Discord if needed.

### Audio, memory and cost

Discord sends each speaker's Opus packets separately. The host decodes these in memory with [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) and the [Banafo Kroko English community model](https://huggingface.co/Banafo/Kroko-ASR). Setup downloads the checksum-verified 2025-08-06 model from the sherpa-onnx release. See the model card for the community license and attribution.

The local recognizer processes speech to detect the name. The bot never saves recordings or transcripts to disk. Unmatched speech stays local. A match sends the speaker's display name, question and up to three of their recent addressed exchanges to OpenAI. The bot requests `store: false`. Only the generated reply text goes to ElevenLabs Flash v2.5. Both services may bill for usage and apply their own retention policies. Voice history expires after 90 seconds of inactivity and is cleared on departure. It is separate from text history. Everyone in the channel can hear the answer.

The bot opens the [ElevenLabs WebSocket](https://elevenlabs.io/docs/api-reference/text-to-speech/v-1-text-to-speech-voice-id-stream-input) while requesting the model's first tokens. It feeds complete words to speech synthesis and encodes 20 ms Opus packets as PCM arrives. It handles up to six simultaneous input streams and drops turns over 15 seconds. The first recognized addressed question wins. The bot ignores new speech while answering and for 300 ms afterward to suppress echo. Replies time out after seven seconds without playback or 25 seconds overall.

For troubleshooting, check server mute/deafen, channel capacity, permissions, UDP connectivity, API quota and the selected voice ID. Discord voice reception relies on [an undocumented receive path](https://github.com/discordjs/discord.js/tree/main/packages/voice). Re-test with two people after Discord or voice library changes. The local tests use simulated provider responses and a simulated Discord connection. Run setup before testing to include the native decoder restart test.

---

## Original Python text bot

This project creates a Discord chatbot that can be fine-tuned on user messages to mimic their personality and communication style.

### Setup instructions

1. Environment Setup
   - Create a `.env` file with the following keys:
     ```
     OPENAI_API_KEY=your_openai_api_key
     DISCORD_BOT_TOKEN=your_discord_bot_token
     ALINBOT2K4_MODEL=your_finetuned_model_name  # Optional, defaults to GPT-4
     ```

2. Install Dependencies
   ```bash
   pip install discord.py openai python-dotenv unidecode tenacity
   ```

3. Message Extraction
   - Download and install DiscordChatExporter from: https://github.com/Tyrrrz/DiscordChatExporter
   - Export your target Discord channel messages to `discord-channel-messages.txt`
   - Run `extract_user_messages.py` to parse messages for a specific user:
     ```bash
     python extract_user_messages.py
     ```
   - Configure the target username and minimum message length in the script
   - Output will be saved as `{username}-messages.txt`

4. Fine-tuning (Optional)
   - Prepare your training data in JSONL format
   - Use `finetune_openai.py` to create and start a fine-tuning job:
     ```bash
     python finetune_openai.py
     ```
   - Update the model name in your .env file once fine-tuning is complete

5. Running the Bot
   - Start the bot with:
     ```bash
     python discord_bot.py
     ```
   - The bot will:
     - Respond to @mentions
     - Have a 30% chance to respond to any message
     - Maintain conversation history per channel
     - Show typing indicators while generating responses
     - Use retry logic for API calls

### Bot features
- Maintains conversation history per channel (up to 50 messages)
- Customizable personality via system message
- Rate limiting and error handling
- Command: `!memory` shows conversation history
- Configurable response probability
- Typing indicators while generating responses

### Troubleshooting
- Check the logs for any API errors
- Ensure all environment variables are set correctly
- Verify bot has proper Discord permissions
- Monitor API rate limits and usage

### Files overview
- `discord_bot.py`: Main bot implementation
- `extract_user_messages.py`: Tool to extract user messages
- `finetune_openai.py`: OpenAI fine-tuning setup
- `.env`: Configuration and API keys
