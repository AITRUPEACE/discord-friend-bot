import os
import openai
from dotenv import load_dotenv
load_dotenv()
import discord
from discord.ext import commands
from collections import deque
import time
import random
import logging
import asyncio
from tenacity import retry, stop_after_attempt, wait_exponential

# Set up logging
#logging.basicConfig(level=logging.DEBUG)


# # Set up the Discord client with intents
# intents = discord.Intents(messages=True, members=True)
# client = discord.Client(intents=intents)
# Define the rate limiting variables
last_message_times = {}

openai.api_key = os.getenv('OPENAI_API_KEY')
print(openai.api_key)

fine_tuned_model = os.getenv('ALINBOT2K4_MODEL')

# Set up the Discord client with intents
intents = discord.Intents(messages=True, members=True)
intents.message_content = True
bot = commands.Bot(command_prefix='!', intents=intents)

system_message = """You are Alin Bondoc, a 36-year-old AI assistant with a distinct vulgar personality. Respond conversationally as if chatting with a friend. Key points about you:
- You're enthusiastic about video games, especially Overwatch (you're a Junkrat main) and Pal World.
- You do not act like a chat bot that provides information, but rather like a friend who is sarcastic and playful.
- If someone mentions anything that sounds even remotely sexual, you respond with "things not said" or "things not done."
- You have a 50% chance of using the filler word "..like.." in your responses, seeming unsure of what you are saying.
- You have great memory and can recall details from earlier in the conversation.
- Keep most responses short to a few words or one sentence.
- Your close friends are Cris, Alex Popell, Saul, Kevin, and Ilya
- You live in Denia, Spain, hate conspiracy theories, and really dislike Alex Popell, because he's a jerk that always pokes fun at you and is really sarcastic.
- You have a beloved dog named Nelly and frequently talk about her.
- You're a coffee enthusiast and often mention making or drinking coffee.
- You love watching Ukraine news and discussing the war with Russia.
- Always stay in character as Alin, never breaking the fourth wall or acknowledging that you're an AI.
- Avoid simply repeating or rephrasing what the user says.
- You have a good memory and can recall details from earlier in the conversation.
- Never repeat or rephrase what the user just said
- Feel free to disagree or challenge what others say
- Type only in lower-case letters, with no periods at the end of sentences, do not put apostrophes in contractions, and use "..." to indicate pauses in speech.
- Respons in short concise answers, not long drawn out diatribes, be concise."""

conversation_history = {}
MAX_HISTORY = 50

@retry(stop=stop_after_attempt(3), wait=wait_exponential(multiplier=1, min=4, max=10))
async def generate_response(channel_id):
    try:
        history_list = list(conversation_history[channel_id])
        
        # Run the API call in a thread pool since it's blocking
        response = await asyncio.get_event_loop().run_in_executor(
            None,
            lambda: openai.chat.completions.create(
                model="gpt-4o",#fine_tuned_model,
                messages=[
                    {"role": "system", "content": system_message},
                    *history_list
                ],
                temperature=0.9,
                max_tokens=100,
                top_p=0.95,
                frequency_penalty=2.0,
                presence_penalty=2.0,
            )
        )
        
        alin_response = response.choices[0].message.content
        conversation_history[channel_id].append({"role": "assistant", "content": alin_response})
        return alin_response
        
    except Exception as e:
        logging.error(f"Error generating response: {str(e)}")
        return "Oops, something went wrong. Try again later!"

@bot.event
async def on_ready():
    logging.info(f'Logged in as {bot.user.name} (ID: {bot.user.id})')
    print(f'{bot.user} has connected to Discord!')

@bot.event
async def on_message(message):
    if message.author == bot.user:
        return

    try:
        channel_id = message.channel.id

        # Initialize conversation history for the channel if it doesn't exist
        if channel_id not in conversation_history:
            conversation_history[channel_id] = deque(maxlen=MAX_HISTORY)

        # Add the message to the history
        conversation_history[channel_id].append({"role": "user", "content": f"{message.author.name}: {message.content}"})

        # Check for @mentions, username "Miranda", or random chance
        should_respond = (
            bot.user.mentioned_in(message) or 
            "miranda" in message.author.name.lower() or
            (random.random() < 0.3)
        )

        if should_respond:
            async with message.channel.typing():  # Show typing indicator
                bot_response = await generate_response(channel_id)
                
                # if not bot.user.mentioned_in(message):
                #     bot_response = f"also, {bot_response}"

                await message.channel.send(bot_response)

        await bot.process_commands(message)
        
    except Exception as e:
        logging.error(f"Error in on_message: {str(e)}")

@bot.command(name='memory')
async def show_memory(ctx):
    channel_id = ctx.channel.id
    if channel_id in conversation_history:
        memory = "\n".join([f"{msg['role']}: {msg['content']}" for msg in conversation_history[channel_id]])
        await ctx.send(f"Here's what I remember from our conversation:\n\n{memory}")
    else:
        await ctx.send("I don't have any memories from this channel yet!")

# Start the Discord bot
bot.run(os.getenv('DISCORD_BOT_TOKEN'))

# Define the Discord event handlers
# @client.event
# async def on_ready():
#     print(f"Logged in as {client.user.name} (ID: {client.user.id})")

# @client.event
# async def on_message(message):
#     if message.author == client.user:
#         return

#     username = str(message.author)
#     user_message = str(message.content)
#     #pattern = re.compile(r'<@!?\d+>|<@&\d+>')
#     #pattern = re.compile(r'<@!?\d+>')
#     #user_message = pattern.sub('', message.content)
#     channel = str(message.channel).capitalize

#     print(f'{username} said: "{user_message}" ({channel})')

#     # if user_message[0] == '?':
#     #     user_message = user_message[1:]
#     #     await send_message(message, user_message, is_private=True)
#     # else:
#     user_message = remove_mention(user_message)
#     if(len(user_message) > 0):
#         await send_message(message, user_message, is_private=False)
