import json
import os
import re
from bs4 import BeautifulSoup
import anthropic
from dotenv import load_dotenv
load_dotenv()

key = os.getenv('API_KEY')
client = anthropic.Anthropic(api_key=key)

message = client.messages.create(
    model="claude-3-sonnet-20240229",
    max_tokens=2000,
    temperature=0,
    messages=[
        {"role": "user", "content": "Hello, how are you doing today?"}
    ]
)
print(message.content[0].text)