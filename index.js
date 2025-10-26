import * as dotenv from 'dotenv' // see https://github.com/motdotla/dotenv#how-do-i-use-dotenv-with-import
dotenv.config()
import makeWASocket, { useMultiFileAuthState, DisconnectReason } from "@whiskeysockets/baileys";
import { Boom } from "@hapi/boom";
import fs from "fs";
import path from "path";
import { exec, spawn } from "child_process";
import readline from 'readline';
import qrcode from 'qrcode-terminal';

// const AMIGOS_JID = "120363028940588656@g.us"; // replace with your Amigos group JID

// make sure msgs folder exists
const msgsDir = path.join(process.cwd(), "msgs");
if (!fs.existsSync(msgsDir)) fs.mkdirSync(msgsDir);

async function startBot() {
  // session folder
  const { state, saveCreds } = await useMultiFileAuthState("session");

  const sock = makeWASocket({
    auth: state,
    //printQRInTerminal: true // QR shows only if session invalid
  });
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });

  let chosenJID = null;
  let chatName = null;

  const askChatName = () => {
    return new Promise((resolve) => {
      rl.question('Enter chat name (e.g., Amigos or John): ', async (chatNameInput) => {
        chatName = chatNameInput.trim();
        const jidFile = path.join(process.cwd(), "jids", `${chatName}.txt`);

        if (fs.existsSync(jidFile)) {
          try {
            chosenJID = fs.readFileSync(jidFile, "utf8").trim();
            console.log(`Using JID from saved mapping for ${chatName}: ${chosenJID}`);
            resolve();
          } catch (error) {
            console.error(`Error reading JID from ${jidFile}:`, error);
            rl.question(`Error reading JID from ${chatName}. Please enter JID (e.g., 123456789@s.whatsapp.net): `, (jidInput) => {
              if (jidInput.includes('@s.whatsapp.net')) {
                chosenJID = jidInput.trim();
                fs.writeFileSync(path.join(process.cwd(), "jids", `${chatName}.txt`), chosenJID, "utf8");
                console.log(`Saved JID for ${chatName}: ${chosenJID}`);
                resolve();
              } else {
                console.log('Invalid JID format. Please enter a valid JID (e.g., 123456789@s.whatsapp.net).');
                askChatName().then(resolve);
              }
            });
          }
        } else {
          rl.question(`No JID found for ${chatName}. Enter JID (e.g., 123456789@s.whatsapp.net): `, (jidInput) => {
            if (jidInput.includes('@s.whatsapp.net')) {
              chosenJID = jidInput.trim();
              fs.writeFileSync(path.join(process.cwd(), "jids", `${chatName}.txt`), chosenJID, "utf8");
              console.log(`Saved JID for ${chatName}: ${chosenJID}`);
              resolve();
            } else {
              console.log('Invalid JID format. Please enter a valid JID (e.g., 123456789@s.whatsapp.net).');
              askChatName().then(resolve);
            }
          });
        }
      });
    });
  };

  await askChatName();

  // save creds on update
  sock.ev.on("creds.update", saveCreds);

  // connection status
  sock.ev.on("connection.update", (update) => {
    const { connection, lastDisconnect, qr } = update;
    if (connection === "close") {
      const reason = new Boom(lastDisconnect?.error)?.output.statusCode;
      if (reason === DisconnectReason.loggedOut) {
        console.log("❌ Logged out, delete session and scan QR again.");
      } else {
        console.log("⚠️ Connection closed, reconnecting...");
        setTimeout(startBot, 5000); // Reconnect after 5 seconds
      }
    } else if (connection === "open") {
      console.log("✅ Connected to WhatsApp!");

      // Generate and send joke
      generateJoke()
        .then(joke => {
          sendMessage(sock, chosenJID, joke);
        })
        .catch(err => {
          console.error("Error generating or sending joke:", err);
        });
    }
    if (qr) {
      console.log('Scan this QR code in WhatsApp:');
      qrcode.generate(qr, { small: true });
    }
  });

  // listen to new messages & save
  sock.ev.on("messages.upsert", async (m) => {
    const msg = m.messages[0];
    if (!msg.message) return;

    const sender = msg.key.remoteJid;
    const messageContent = extractMessageContent(msg.message);
    const isChosenJID = sender === chosenJID;

    if (isChosenJID && messageContent) {
      const logLine = `[${new Date().toLocaleString()}] ${sender}: ${messageContent}\n`;
      fs.appendFileSync("messages/amigos_messages.txt", logLine, "utf8");
      console.log("💾 Saved to amigos_messages.txt:", messageContent);

      // Save message to msgs folder
      const chatMsgsDir = path.join(msgsDir, chatName);
      if (!fs.existsSync(chatMsgsDir)) fs.mkdirSync(chatMsgsDir);
      const filename = `${Date.now()}-${msg.key.id}.txt`;
      const filePath = path.join(chatMsgsDir, filename);
      fs.writeFileSync(filePath, logLine, "utf8");
      console.log("✉️ Saved message to:", filename);
    }
  });
}

// Helper function to get conversation history
function getConversationHistory(filePath, n) {
  try {
    const data = fs.readFileSync(filePath, "utf8");
    const messages = data.trim().split("\n").slice(-n);
    return messages.join("\n");
  } catch (err) {
    console.error("Error reading conversation history:", err);
    return "";
  }
}

// Helper function to generate joke using Ollama process
async function generateJoke() {
  const prompt = "Tell me a short and funny joke to send to a WhatsApp group.";
  console.log("Prompting Ollama with:", prompt);

  return new Promise((resolve, reject) => {
    const ollamaProcess = spawn("ollama", ["run", "gemma3"]);

    let joke = "";

    ollamaProcess.stdout.on("data", (data) => {
      joke += data.toString();
    });

    ollamaProcess.stderr.on("data", (data) => {
      console.error("Ollama stderr:", data.toString());
    });

    ollamaProcess.on("close", (code) => {
      if (code !== 0) {
        console.error(`Ollama process exited with code ${code}`);
        resolve("Why don't scientists trust atoms? Because they make up everything!"); // Default joke
      } else {
        resolve(joke.trim());
      }
    });

    ollamaProcess.stdin.write(prompt);
    ollamaProcess.stdin.end();

    // Timeout after 30 seconds
    setTimeout(() => {
      console.error("Ollama process timed out");
      ollamaProcess.kill();
      resolve("Why don't scientists trust atoms? Because they make up everything!"); // Default joke
    }, 30000);
  });
}


// Helper function to generate reply using Ollama
async function generateReply(history, newMessage) {
  const prompt = `Context: ${history}\\nUser: ${newMessage}\\nBot:`;
  console.log("Prompting Ollama with:", prompt);

  return new Promise((resolve, reject) => {
    exec(`ollama run gemma3 "${prompt}"`, (error, stdout, stderr) => {
      if (error) {
        console.error("Error running Ollama:", error);
        reject(error);
        return;
      }
      if (stderr) {
        console.error("Ollama stderr:", stderr);
      }
      console.log("Ollama output:", stdout);
      resolve(stdout.trim());
    });
  });
}

// Helper function to send message
async function sendMessage(sock, jid, message) {
  try {
    await sock.sendMessage(jid, {
      text: message
    });
    console.log("🚀 Replied:", message);
  } catch (err) {
    console.error("Error sending message:", err);
  }
}

// Helper function to extract message content
function extractMessageContent(message) {
  if (message.conversation) {
    return message.conversation;
  }

  if (message.extendedTextMessage) {
    return message.extendedTextMessage.text;
  }

  if (message.imageMessage) {
    return message.imageMessage.caption || "[Image]";
  }

  if (message.videoMessage) {
    return message.videoMessage.caption || "[Video]";
  }

  if (message.audioMessage) {
    return "[Audio]";
  }

  return "[Unknown Message Type]";
}

// Function to fetch last 10 messages
// async function fetchLastTenMessages(sock, jid) {
//   try {
//     const messages = await sock.chatRead(jid, 10);
//     console.log("messages", messages)
//     // Process and save messages
//     messages.forEach(async (msg) => {
//       const messageContent = extractMessageContent(msg.message);
//       if (messageContent) {
//         const logLine = `[${new Date().toLocaleString()}] ${msg.key.remoteJid}: ${messageContent}\n`;
//         fs.appendFileSync(path.join(process.cwd(), "messages", "amigos_messages.txt"), logLine, "utf8");
//         console.log("💾 Saved to amigos_messages.txt:", messageContent);
//       }
//     });
//   } catch (error) {
//     console.error("Failed to fetch last 10 messages:", error);
//   }
// }

startBot();
