const express = require('express');
const path = require('path');
const fs = require('fs');
const pino = require('pino');
const QRCode = require('qrcode');
const {
    default: makeWASocket,
    DisconnectReason,
    fetchLatestBaileysVersion,
    makeCacheableSignalKeyStore,
    Browsers,
    delay
} = require('@whiskeysockets/baileys');

const { connectDB, getSettings, updateSetting, AuthModel } = require('./lib/database');
const { useMongoDBAuthState } = require('./auth');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

let sock = null;
let isConnected = false;
let latestQR = null;
const commands = new Map();

// Load all commands dynamically from /commands folder
function loadCommands() {
    commands.clear();
    const commandsDir = path.join(__dirname, 'commands');
    if (!fs.existsSync(commandsDir)) fs.mkdirSync(commandsDir);

    const files = fs.readdirSync(commandsDir).filter(file => file.endsWith('.js'));
    for (const file of files) {
        try {
            const filePath = path.join(commandsDir, file);
            delete require.cache[require.resolve(filePath)];
            const cmd = require(filePath);
            if (cmd.name && typeof cmd.execute === 'function') {
                commands.set(cmd.name.toLowerCase(), cmd);
                if (Array.isArray(cmd.aliases)) {
                    cmd.aliases.forEach(alias => commands.set(alias.toLowerCase(), cmd));
                }
            }
        } catch (err) {
            console.error(`❌ Error loading command ${file}:`, err);
        }
    }
    console.log(`⚡ [HESHAN OFC] Loaded ${files.length} commands.`);
}

// Start WhatsApp Socket (cleanStart = true wipes stale auth before pairing)
async function startBot(cleanStart = false) {
    if (sock) {
        try {
            sock.ev.removeAllListeners();
            sock.ws.close();
        } catch (e) {}
        sock = null;
    }

    if (cleanStart) {
        await AuthModel.deleteMany({});
        console.log('🧹 [HESHAN OFC] Cleared old session for fresh pairing.');
    }

    const { state, saveCreds, clearAllAuth } = await useMongoDBAuthState();
    const { version } = await fetchLatestBaileysVersion();
    const logger = pino({ level: 'silent' });

    sock = makeWASocket({
        version,
        logger,
        printQRInTerminal: false,
        browser: Browsers.macOS('Chrome'),
        auth: {
            creds: state.creds,
            keys: makeCacheableSignalKeyStore(state.keys, logger)
        },
        markOnlineOnConnect: true,
        generateHighQualityLinkPreview: true,
        syncFullHistory: false,
        connectTimeoutMs: 60000,
        defaultQueryTimeoutMs: 0,
        keepAliveIntervalMs: 10000
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
            latestQR = qr;
        }

        if (connection === 'open') {
            isConnected = true;
            latestQR = null;
            const settings = await getSettings();
            console.log(`🚀 [${settings.botName}] Connected & Online as ${sock.user.id.split(':')[0]}`);

            const selfJid = sock.user.id.split(':')[0] + '@s.whatsapp.net';
            await sock.sendMessage(selfJid, {
                text: `🎄 *${settings.botName} CONNECTED!* 🎅\n\n• *Browser:* Google Chrome\n• *Prefix:* ${settings.prefix}\n• *Auto Status Seen:* ${settings.autoStatusSeen ? 'ON' : 'OFF'}\n• *Auto Status React:* ${settings.autoStatusReact ? 'ON' : 'OFF'}\n• *Database:* MongoDB Active ✅`
            }).catch(() => {});
        }

        if (connection === 'close') {
            isConnected = false;
            const statusCode = lastDisconnect?.error?.output?.statusCode;
            console.log(`⚠️ Connection closed (Code: ${statusCode})`);

            if (statusCode === DisconnectReason.loggedOut || statusCode === 401 || statusCode === 405) {
                await clearAllAuth();
                console.log('🗑️ Logged out. Waiting for new pairing from web portal.');
            } else if (state.creds?.registered) {
                // Only auto-reconnect if device was already registered!
                setTimeout(() => startBot(false), 3000);
            }
        }
    });

    // Message & Status Handler
    sock.ev.on('messages.upsert', async ({ messages, type }) => {
        if (type !== 'notify') return;
        const msg = messages[0];
        if (!msg || !msg.message) return;

        const settings = await getSettings();
        const remoteJid = msg.key.remoteJid;

        // 1. AUTO STATUS SEEN & AUTO STATUS REACT
        if (remoteJid === 'status@broadcast') {
            if (msg.key.fromMe) return;
            try {
                if (settings.autoStatusSeen) {
                    await sock.readMessages([msg.key]);
                }
                if (settings.autoStatusReact && msg.key.participant) {
                    await sock.sendMessage(
                        'status@broadcast',
                        {
                            react: {
                                text: settings.statusReactEmoji || '❤️',
                                key: msg.key
                            }
                        },
                        { statusJidList: [msg.key.participant] }
                    );
                }
            } catch (err) {}
            return;
        }

        // 2. DYNAMIC COMMAND EXECUTION
        const body =
            msg.message.conversation ||
            msg.message.extendedTextMessage?.text ||
            msg.message.imageMessage?.caption ||
            msg.message.videoMessage?.caption ||
            '';

        if (!body.startsWith(settings.prefix)) return;

        const sender = msg.key.fromMe
            ? sock.user.id.split(':')[0] + '@s.whatsapp.net'
            : (msg.key.participant || remoteJid);

        const senderNumber = sender.split('@')[0];
        const isOwner = msg.key.fromMe || senderNumber === settings.ownerNumber;

        if (!settings.publicMode && !isOwner) return;

        const args = body.slice(settings.prefix.length).trim().split(/\s+/);
        const cmdName = args.shift().toLowerCase();

        const command = commands.get(cmdName);
        if (!command) return;

        if (command.ownerOnly && !isOwner) {
            return await sock.sendMessage(remoteJid, { text: '❌ This command is restricted to the Bot Owner.' }, { quoted: msg });
        }

        try {
            await command.execute({
                sock,
                msg,
                args,
                text: args.join(' '),
                sender,
                isOwner,
                settings,
                updateSetting,
                commands,
                reloadCommands: loadCommands
            });
        } catch (err) {
            console.error(`❌ Command Error [${cmdName}]:`, err);
            await sock.sendMessage(remoteJid, { text: `⚠️ Error: ${err.message}` }, { quoted: msg });
        }
    });

    return sock;
}

// ==========================================
// WEB PAIRING & QR ENDPOINTS
// ==========================================
app.get('/status', (req, res) => {
    res.json({
        connected: isConnected,
        user: isConnected && sock?.user ? sock.user.id.split(':')[0] : null
    });
});

app.get('/pair', async (req, res) => {
    let number = (req.query.number || '').replace(/[^0-9]/g, '');
    if (number.startsWith('0')) {
        number = '94' + number.slice(1);
    }

    if (!number || number.length < 11) {
        return res.status(400).json({ error: 'Enter full number with country code (e.g. 94719845166)' });
    }
    if (isConnected) {
        return res.status(400).json({ error: 'Bot is already linked and connected!' });
    }

    try {
        // Initialize a completely fresh socket right when user requests the code
        await startBot(true);
        await delay(2500);

        const code = await sock.requestPairingCode(number);
        const formattedCode = code?.match(/.{1,4}/g)?.join('-') || code;
        res.json({ code: formattedCode });
    } catch (err) {
        console.error('Pairing Error:', err);
        res.status(500).json({ error: 'Failed to generate pairing code. Please try again.' });
    }
});

app.get('/qr', async (req, res) => {
    if (isConnected) {
        return res.status(400).json({ error: 'Bot is already linked and connected!' });
    }
    try {
        if (!sock || !latestQR) {
            await startBot(true);
            await delay(3000);
        }
        if (!latestQR) {
            return res.status(404).json({ error: 'QR generating, click again in 2 seconds.' });
        }
        const qrImage = await QRCode.toDataURL(latestQR);
        res.json({ qr: qrImage });
    } catch (err) {
        res.status(500).json({ error: 'Failed to generate QR code.' });
    }
});

// Boot Server & Auto-Connect if already registered in MongoDB
app.listen(PORT, async () => {
    console.log(`🌐 [HESHAN OFC] Web Server running on port ${PORT}`);
    await connectDB();
    loadCommands();

    const existingCreds = await AuthModel.findOne({ key: 'creds' });
    if (existingCreds) {
        console.log('🔄 [HESHAN OFC] Existing session found in MongoDB. Connecting...');
        await startBot(false);
    } else {
        console.log('⏳ [HESHAN OFC] Ready for pairing via Web Portal.');
    }
});
