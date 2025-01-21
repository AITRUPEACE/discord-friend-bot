FriendBot - Discord Chatbot with Personality

This project creates a Discord chatbot that can be fine-tuned on user messages to mimic their personality and communication style.

# Setup Instructions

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

# Bot Features
- Maintains conversation history per channel (up to 50 messages)
- Customizable personality via system message
- Rate limiting and error handling
- Command: `!memory` shows conversation history
- Configurable response probability
- Typing indicators while generating responses

# Troubleshooting
- Check the logs for any API errors
- Ensure all environment variables are set correctly
- Verify bot has proper Discord permissions
- Monitor API rate limits and usage

# Files Overview
- `discord_bot.py`: Main bot implementation
- `extract_user_messages.py`: Tool to extract user messages
- `finetune_openai.py`: OpenAI fine-tuning setup
- `.env`: Configuration and API keys