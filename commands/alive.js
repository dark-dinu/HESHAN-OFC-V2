const fs = require('fs');
const path = require('path');

// 👉 PUT YOUR CUSTOM ALIVE LOGO URL HERE (optional)
const ALIVE_LOGO_URL = '';

let cachedLogoBuffer = null;

(function loadLocalLogo() {
    const candidates = [
        path.join(__dirname, '..', 'logo.jpg'),
        path.join(__dirname, '..', 'logo.png'),
        path.join(process.cwd(), 'logo.jpg'),
        path.join(process.cwd(), 'logo.png'),
        path.join(process.cwd(), 'assets', 'logo.jpg'),
        path.join(process.cwd(), 'assets', 'logo.png')
    ];

    for (const p of candidates) {
        try {
            if (fs.existsSync(p)) {
                const buf = fs.readFileSync(p);
                if (buf && buf.length > 0) {
                    cachedLogoBuffer = buf;
                    return;
                }
            }
        } catch (_) {}
    }
})();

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
        const chatJid = (isObj && ctxOrSock.from) || msg.key.remoteJid;
        if (!chatJid) return;

        const BOT_NAME =
            (isObj && (ctxOrSock.settings?.botName || ctxOrSock.settings?.BOT_NAME)) ||
            botNameArg ||
            'HESHAN OFC';

        const quoteOption = isMe ? undefined : { quoted: msg };

        sock.sendMessage(chatJid, { react: { text: '👤', key: msg.key } }).catch(() => {});

        const aliveText =
            `👨🏻‍💻⃝➥❬ ʜᴇꜱʜᴀɴ ᴏꜰᴄ ❭\n\n` +
            `> *➥ɴᴀᴍᴇ ◅◇▻ ${BOT_NAME} 👑*\n` +
            `> *➥ꜰʀᴏᴍ ◅◇▻ 𝐄𝐌𝐁𝐈𝐋𝐈𝐏𝐈𝐓𝐈𝐘𝐀 ☘️*\n` +
            `> *➥ᴀɢᴇ   ◅◇▻ 18 📍*\n` +
            `> *➥ɢᴇɴᴅᴇʀ ◅◇▻ 𝐁𝐎𝐘 👤*\n\n` +
            `> *❬“Talk is cheap. I write code that speaks for itself.”❭*\n` +
            `> *❬Crafting the digital future, one line at a time.❭*\n\n` +
            `*© ${BOT_NAME} 2026 𝐔𝐏𝐃𝐀𝐓𝐄 ❄️*`;

        try {
            const mediaSource =
                (ALIVE_LOGO_URL && /^https?:\/\//i.test(ALIVE_LOGO_URL) && { url: ALIVE_LOGO_URL }) ||
                (cachedLogoBuffer && cachedLogoBuffer.length > 0 && cachedLogoBuffer) ||
                null;

            if (mediaSource) {
                try {
                    await sock.sendMessage(
                        chatJid,
                        { image: mediaSource, caption: aliveText },
                        quoteOption
                    );
                    return;
                } catch (_) {
                    // Fallback to text if image upload fails
                }
            }

            await sock.sendMessage(chatJid, { text: aliveText }, quoteOption);
        } catch (err) {
            console.error('[ALIVE ERROR]:', err.message);
            await sock.sendMessage(chatJid, { text: aliveText }).catch(() => {});
        }
    }
};
