const fs = require('fs');
const path = require('path');

// ⚡ Memory (RAM) Caching for Instant Access
const imagePath = path.join(__dirname, '..', 'logo.jpg');
let cachedLogo = null;

try {
    if (fs.existsSync(imagePath)) {
        cachedLogo = fs.readFileSync(imagePath);
    }
} catch (_) {
    cachedLogo = null;
}

// Supports both calling styles:
// 1) execute({ sock, msg, args, isDev, isOwner, from, settings })
// 2) execute(sock, msg, args, isDev, BOT_NAME)
module.exports = {
    name: 'alive',
    aliases: ['bot', 'info', 'online'],
    category: 'main',
    description: 'Show HESHAN OFC live alive card',
    async execute(ctxOrSock, msgArg, argsArg, isDevArg, botNameArg) {
        const isObj = ctxOrSock && typeof ctxOrSock.sendMessage !== 'function';
        const sock = isObj ? ctxOrSock.sock : ctxOrSock;
        const msg = isObj ? ctxOrSock.msg : msgArg;
        if (!sock || !msg?.key) return;

        const isMe = Boolean(msg.key.fromMe);
        let chatJid = msg.key.remoteJid || (isObj ? ctxOrSock.from : null);
        if (!chatJid) return;

        const BOT_NAME =
            (isObj && ctxOrSock.settings?.botName) ||
            botNameArg ||
            'HESHAN OFC';

        // 🛡️ 1. LID & Self-Chat Auto-Routing
        if (chatJid.includes('@lid') || (isMe && !chatJid.endsWith('@g.us'))) {
            const myNumber = sock.user?.id
                ? sock.user.id.split(':')[0].split('@')[0].replace(/[^0-9]/g, '')
                : '';
            if (myNumber) chatJid = `${myNumber}@s.whatsapp.net`;
        }

        // 🛡️ 2. Safe Quoted Guard (prevents WhatsApp 400 error on self-quoted messages)
        const quoteOption = isMe ? undefined : { quoted: msg };

        try {
            // Non-blocking reaction
            sock.sendMessage(chatJid, { react: { text: '👤', key: msg.key } }).catch(() => {});

            // Alive Card Template
            const aliveText =
                `👨🏻‍💻⃝➥❬ ʜᴇꜱʜᴀɴ ᴏꜰᴄ ❭\n\n` +
                `> *➥ɴᴀᴍᴇ ◅◇▻ ${BOT_NAME} 👑*\n` +
                `> *➥ꜰʀᴏᴍ ◅◇▻ 𝐄𝐌𝐁𝐈𝐋𝐈𝐏𝐈𝐓𝐈𝐘𝐀 ☘️*\n` +
                `> *➥ᴀɢᴇ   ◅◇▻ 18 📍*\n` +
                `> *➥ɢᴇɴᴅᴇʀ ◅◇▻ 𝐁𝐎𝐘 👤*\n\n` +
                `> *❬“Talk is cheap. I write code that speaks for itself.”❭*\n` +
                `> *❬Crafting the digital future, one line at a time.❭*\n\n` +
                `*© ${BOT_NAME} 2026 𝐔𝐏𝐃𝐀𝐓𝐄 ❄️*`;

            // Ultra-Fast Zero-Lag Dispatch
            if (cachedLogo && cachedLogo.length > 0) {
                await sock.sendMessage(chatJid, {
                    image: cachedLogo,
                    caption: aliveText
                }, quoteOption);
            } else {
                await sock.sendMessage(chatJid, {
                    text: aliveText
                }, quoteOption);
            }
        } catch (err) {
            console.error('[ALIVE ERROR]:', err.message);
        }
    }
};
