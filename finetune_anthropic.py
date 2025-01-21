import json
import re
import os
from bs4 import BeautifulSoup
import anthropic
from extract_user_messages import extract_user_messages
from dotenv import load_dotenv
load_dotenv()

key = os.getenv('API_KEY')
client = anthropic.Anthropic(api_key=key)

def generate_questions_batch(messages, client, batch_size=100):
    print(f"Generating questions for {len(messages)} messages...")
    fine_tuning_data = []
    for i in range(0, len(messages), batch_size):
        print(f"Processing batch {i//batch_size + 1}...")
        batch = messages[i:i+batch_size]
        
        # Format each message with a clear number
        formatted_messages = [f"{j+1}. {msg}" for j, msg in enumerate(batch)]
        batch_messages = "\n".join(formatted_messages)
        
        prompt = f"""For each of the following numbered messages, generate a question that might have elicited the given response. Format your response with the same numbers.

        Messages:
        {batch_messages}

        Generate numbered questions (1-{len(batch)}):"""

        try:
            response = client.messages.create(
                model="claude-3-sonnet-20240229",
                max_tokens=1000,
                temperature=0.7,
                messages=[
                    {"role": "user", "content": prompt}
                ]
            )
            
            # Extract questions and ensure they're properly numbered
            questions_text = response.content[0].text.strip()
            # Create a dictionary to store question numbers and their corresponding questions
            question_dict = {}
            
            # Parse numbered questions (e.g., "1. What's your opinion?" -> {1: "What's your opinion?"})
            for line in questions_text.split('\n'):
                line = line.strip()
                if line:
                    match = re.match(r'(\d+)\.\s*(.*)', line)
                    if match:
                        num, question = match.groups()
                        question_dict[int(num)] = question.strip()
            
            # Create pairs ensuring alignment
            for idx, message in enumerate(batch, 1):
                if idx in question_dict and question_dict[idx]:
                    fine_tuning_data.append({
                        "messages": [
                            {"role": "system", "content": "Alin is a chatbot"},
                            {"role": "user", "content": question_dict[idx]},
                            {"role": "assistant", "content": message}
                        ]
                    })
                    print(f"Pair {idx}:")
                    print(f"Q: {question_dict[idx]}")
                    print(f"A: {message}\n")
                else:
                    print(f"Warning: Missing or empty question for message {idx}")
        
        except anthropic.APIError as e:
            print(f"API Error: {str(e)}")
    
    return fine_tuning_data

# Usage
file_path_parsed = 'br0zilla_messages.txt'
file_path_raw = 'apoptest-general-txt.txt'
target_user = 'br0zilla'
#api_key = 'your_claude_api_key_here'
file_format = 'txt'
min_message_length = 15

#un-comment if need to re-parse the messages
#parsed_messages = extract_user_messages(file_path_raw, target_user, min_message_length)

#todo: allow user to input the file path instead of parsed_messages
with open(file_path_parsed, 'r', encoding='utf-8') as file:
    parsed_messages = [line.strip() for line in file]

fine_tuning_data = generate_questions_batch(parsed_messages, client)

# Find the next available filename
base_filename = 'fine_tuning_data'
counter = 1
while os.path.exists(f'{base_filename}{counter}.jsonl'):
    counter += 1

# Output to JSONL file with incremented number
with open(f'{base_filename}{counter}.jsonl', 'w', encoding='utf-8') as outfile:
    for item in fine_tuning_data:
        json.dump(item, outfile)
        outfile.write('\n')

print(f"Generated {len(fine_tuning_data)} prompt-completion pairs for fine-tuning")