# whatsapp-jarvis

This project is a WhatsApp bot that uses the `@whiskeysockets/baileys` library to interact with the WhatsApp API. It connects to WhatsApp, listens for new messages in a specified group, and saves those messages to a file. It also uses Ollama to generate jokes and send them to the group.

## Installation

1.  Install Node.js and npm.
2.  Clone this repository.
3.  Run `npm install` to install the dependencies.
4.  Install Ollama: [https://ollama.com/download](https://ollama.com/download)
5.  Run `ollama pull gemma3` to download the gemma3 model.

## Usage

1.  Create a `.env` file in the project root.
2.  Add any sensitive information to the `.env` file.
3.  Create a `jids` directory in the project root.
4.  Create a text file in the `jids` directory with the name of the chat you want to interact with (e.g., `Amigos.txt`).
5.  Add the JID of the chat to the text file.
6.  Run `npm start` to start the bot.

The bot will connect to WhatsApp and display a QR code in the terminal. Scan the QR code with your WhatsApp app to authenticate the bot.

Once the bot is connected, it will listen for new messages in the specified chat and save them to the `messages/amigos_messages.txt` file. It will also generate a joke every time it connects and send it to the chat.

## Ollama

This project uses the Ollama model `gemma3` to generate jokes. The `generateJoke()` function in `index.js` uses the `child_process` module to spawn an Ollama process and pass it a prompt to generate a joke. The joke is then sent to the WhatsApp group.