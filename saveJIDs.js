// import makeWASocket, { useMultiFileAuthState } from "@whiskeysockets/baileys";
// import fs from "fs";
// import path from "path";

// const jidsDir = path.join(process.cwd(), "jids");
// if (!fs.existsSync(jidsDir)) fs.mkdirSync(jidsDir);

// async function saveJIDs() {
//   try {
//     const { state, saveCreds } = await useMultiFileAuthState("session");

//     const sock = makeWASocket({
//       auth: state,
//       printQRInTerminal: true,
//     });

//     sock.ev.on("creds.update", saveCreds);

//     sock.ev.on("connection.update", async (update) => {
//       const { connection } = update;
//       if (connection === "open") {
//         console.log("✅ Connected to WhatsApp!");

//         // Fetch contacts
//         const contacts = await sock.contacts;
//         console.log("Contacts", contacts)
//         for (const contactId in contacts) {
//           const contact = contacts[contactId];
//           console.log("Contact", contact)
//           if (contact && contact.name) {
//             const jidFile = path.join(jidsDir, `${contact.name}.txt`);
//             fs.writeFileSync(jidFile, contactId, "utf8");
//             console.log(`Saved JID for contact ${contact.name}: ${contactId}`);
//           }
//         }

//         // Fetch groups
//         const groups = await sock.groupFetchAllParticipating();
//         for (const jid in groups) {
//           const group = groups[jid];
//           if (group && group.subject) {
//             const jidFile = path.join(jidsDir, `${group.subject}.txt`);
//             fs.writeFileSync(jidFile, jid, "utf8");
//             console.log(`Saved JID for group ${group.subject}: ${jid}`);
//           }
//         }

//         console.log("✅ All JIDs saved!");
//         sock.end()
//       } else if (connection === "close") {
//         console.log("Connection closed.");
//       }
//     });
//   } catch (error) {
//     console.error("Error saving JIDs:", error);
//   }
// }

// saveJIDs();
import makeWASocket, { useMultiFileAuthState, DisconnectReason } from "@whiskeysockets/baileys";
import { Boom } from "@hapi/boom";
import fs from "fs";
import path from "path";

async function startBot() {
    // 🔑 Reuse your existing session folder
    const { state, saveCreds } = await useMultiFileAuthState("session")

    const sock = makeWASocket({
        auth: state,
        printQRInTerminal: true // only shows QR if session is invalid
    })

    // save creds when updated
    sock.ev.on("creds.update", saveCreds)

    // log connection status
    sock.ev.on("connection.update", async (update) => {
        const { connection, lastDisconnect } = update
        if (connection === "close") {
            const reason = new Boom(lastDisconnect?.error)?.output.statusCode
            if (reason === DisconnectReason.loggedOut) {
                console.log("❌ Logged out, delete session and scan QR again.")
            } else {
                console.log("⚠️ Connection closed, reconnecting...")
                startBot()
            }
        } else if (connection === "open") {
            console.log("✅ Connected to WhatsApp!")

            const jidsDir = path.join(process.cwd(), "jids");
            if (!fs.existsSync(jidsDir)) fs.mkdirSync(jidsDir);

            // Fetch and save contact JIDs
            try {
                const contacts = await sock.store.contacts;
                console.log("Contacts:", contacts);
                for (const contactId in contacts) {
                    if (!contacts.hasOwnProperty(contactId)) continue;
                    const contact = contacts[contactId];
                    console.log("Contact:", contact);
                    if (contact && contact.name) {
                        const jidFile = path.join(jidsDir, `${contact.name}.txt`);
                        fs.writeFileSync(jidFile, contactId, "utf8");
                        console.log(`Saved JID for contact ${contact.name}: ${contactId}`);
                    }
                }
            } catch (error) {
                console.error("Error saving contact JIDs:", error);
            }

            // Fetch and save group JIDs
            try {
                const groups = await sock.groupFetchAllParticipating();
                console.log("📂 Your Groups:")
                for (const jid in groups) {
                    if (!groups.hasOwnProperty(jid)) continue;
                    const group = groups[jid];
                    if (group && group.subject) {
                        const jidFile = path.join(jidsDir, `${group.subject}.txt`);
                        fs.writeFileSync(jidFile, jid, "utf8");
                        console.log(`➡️ Saved JID for group ${group.subject} | JID: ${jid}`)
                    }
                }
            } catch (error) {
                console.error("Error saving group JIDs:", error);
            }
            sock.end();
        }
    })

    // listen to messages
    sock.ev.on("messages.upsert", async (m) => {
        const msg = m.messages[0]
        if (!msg.message || msg.key.fromMe) return

        const sender = msg.key.remoteJid
        const text = msg.message.conversation || msg.message.extendedTextMessage?.text || ""

        console.log(`💬 New message from ${sender}: ${text}`)
    })
}

startBot();
