import re
import unidecode
import sys

def clean_text(text):
    # Remove content within curly braces
    text = re.sub(r'\{[^}]*\}', '', text)
    
    # Convert to ASCII and remove non-ASCII characters
    text = unidecode.unidecode(text)
    
    # Remove any remaining non-alphanumeric characters except spaces and punctuation
    text = re.sub(r'[^\w\s.,!?-]', '', text)
    
    return text.strip()

def extract_user_messages(file_path, target_user, min_length=1):
    messages = []
    excluded_words = ['https', '@gmail']
    
    with open(file_path, 'r', encoding='utf-8') as file:
        current_message = ""
        current_user = ""
        
        for line in file:
            if line.strip():  # If line is not empty
                date_match = re.match(r'\[(\d+/\d+/\d+ \d+:\d+ [APM]+)\]', line)
                if date_match:
                    # Process the previous message if it exists
                    if current_message and current_user == target_user:
                        clean_message = clean_text(current_message)
                        if len(clean_message) >= min_length and not any(keyword in clean_message.lower() for keyword in excluded_words):
                            messages.append(clean_message)
                    
                    # Reset for new message
                    parts = line.split(']', 1)
                    if len(parts) > 1:
                        user_and_message = parts[1].strip().split(':', 1)
                        current_user = user_and_message[0].strip()
                        current_message = user_and_message[1].strip() if len(user_and_message) > 1 else ""
                    else:
                        current_user = ""
                        current_message = ""
                else:
                    # Add to current message
                    current_message += " " + line.strip()
        
        # Add the last message if it meets the criteria
        if current_message and current_user == target_user:
            clean_message = clean_text(current_message)
            if len(clean_message) >= min_length and not any(keyword in clean_message.lower() for keyword in excluded_words):
                messages.append(clean_message)
    
    return messages

def main():
    print("Discord Chat Message Extractor")
    print("Script is running. Python version:", sys.version)
    
    file_path = 'discord-channel-messages.txt';
    target_user= ''#'br0zilla' (the desired username to extract)
    min_length = 15
    #file_path = input("Enter the path to your Discord chat text file: ").strip()
    print(f"File path entered: {file_path}")
    
    #target_user = input("Enter the username of the user whose messages you want to extract: ").strip()
    print(f"Target user entered: {target_user}")
    
    #min_length = input("Enter the minimum message length (press Enter for no minimum): ").strip()
    #min_length = int(min_length) if min_length.isdigit() else 1
    print(f"Minimum length set to: {min_length}")
    
    try:
        print("Attempting to extract messages...")
        messages = extract_user_messages(file_path, target_user, min_length)
        
        if not messages:
            print(f"No messages found for user {target_user} with the specified criteria.")
            return
        
        output_file = f"{target_user}-messages.txt"
        with open(output_file, 'w', encoding='utf-8') as outfile:
            for message in messages:
                outfile.write(message + '\n')
        
        print(f"Extracted {len(messages)} messages for user {target_user}.")    
        print(f"Messages have been saved to {output_file}")
    
    except FileNotFoundError:
        print(f"Error: The file {file_path} was not found.")
    except Exception as e:
        print(f"An error occurred: {str(e)}")
        print("Error details:", sys.exc_info())

if __name__ == "__main__":
    print("Script started")
    main()
    print("Script finished")
    input("Press Enter to exit...")