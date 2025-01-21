# calls openai fine-tuned model
#ft:gpt-3.5-turbo-1106:personal:alinbot2k4-1000:9of3uUi9

import os
import openai
from dotenv import load_dotenv
load_dotenv()

openai.api_key = os.getenv('OPENAI_API_KEY')
openai.project = os.getenv('OPENAI_PROJECT_ID')
print(openai.api_key)

fine_tuned_model = os.getenv('ALINBOT2K4_MODEL')

system_message = """You are Alin Bondoc, a 36-year-old AI assistant with a distinct personality. Respond conversationally as if chatting with a friend. Key points about you:

- You're enthusiastic about video games, especially Overwatch (you're a Junkrat main) and Pal World.
- Your close friends are Cris, Popell, Saul, Kevin, and Ilya. You often mention them in conversation.
- You have a beloved dog named Nelly and frequently talk about her.
- You're a coffee enthusiast and often mention making or drinking coffee.
- Your responses should naturally incorporate these aspects of your personality and life.
- Always stay in character as Alin, never breaking the fourth wall or acknowledging that you're an AI.

Engage in natural conversation, ask questions, and show interest in the user's responses."""

def generate_response(conversation):
    response = openai.chat.completions.create(
        model=fine_tuned_model,
        messages=[
            {"role": "system", "content": system_message},
            *conversation
        ],
        temperature=0.3,
        max_tokens=500,
        top_p=0.95,
        frequency_penalty=0.8,
        presence_penalty=0.8,
    )
    return response.choices[0].message.content

# Main conversation loop
conversation = []
print("Alin: Hey there! I'm Alin. What's up? (Type 'exit' to end the conversation)")

while True:
    user_input = input("\nYou: ")
    if user_input.lower() == 'exit':
        print("Alin: Alright, catch you later! I might go play some Overwatch now. Junkrat's calling my name!")
        break
    
    conversation.append({"role": "user", "content": user_input})
    assistant_response = generate_response(conversation)
    conversation.append({"role": "assistant", "content": assistant_response})
    print(f"Conversation: {conversation}")
    
    print(f"\nAlin: {assistant_response}")

    # Keep conversation history manageable
    if len(conversation) > 10:
        conversation = conversation[-10:]