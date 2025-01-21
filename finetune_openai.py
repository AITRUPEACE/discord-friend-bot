from openai import OpenAI
import os
from dotenv import load_dotenv
load_dotenv()

key = os.getenv('OPENAI_API_KEY')
client = OpenAI(api_key=key)

def create_finetune_file():
    print("Creating fine-tuning file...")
    training_file_id = client.files.create(
    file=open("fine_tuning_data.jsonl", "rb"),
    purpose="fine-tune"
    )
    print(f"Fine-tuning file created with ID: {training_file_id}")
    return training_file_id

#file-EOzjTVz3ZzciwJZBebYhgtY2
def start_finetune_job(training_file_id):
    print("Starting fine-tuning job...")
    output = client.fine_tuning.jobs.create(
        training_file=training_file_id, 
        model="gpt-4o-mini-2024-07-18"
        )
    return output
    

def main():
    # Create Training File
    # training_file_id = create_finetune_file()
    # print(f"returned training_file_id: {training_file_id}")

    # Start Fine-tuning Job
    output = start_finetune_job("file-EOzjTVz3ZzciwJZBebYhgtY2")
    print(f"returned output: {output}")

if __name__ == "__main__":
    main()