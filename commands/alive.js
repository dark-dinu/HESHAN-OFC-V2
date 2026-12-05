const fs = require('fs');
const path = require('path');

// 👉 PUT YOUR CUSTOM ALIVE LOGO URL HERE (optional)
const ALIVE_LOGO_URL = '';
const DEFAULT_LOGO_URL = 'https://files.catbox.moe/k315x4.jpg';

let lockedAliveLogo = null;

(function initAliveLogo() {
    if (ALIVE_LOGO_URL && /^https?:\/\//i.test(ALIVE_LOGO_URL)) {
        lockedAliveLogo = { url: ALIVE_LOGO_URL };
        return;
    }

    const candidates = [
        path.join(process.cwd(), 'logo.jpg'),
        path.join(process.cwd(), 'logo.png'),
        path.join(process.cwd(), 'assets', 'logo.jpg'),
        path.join(process.cwd(), 'assets', 'logo.png'),
        path.join(__dirname, '..', 'logo.jpg'),
        path.join(__dirname, '..', 'logo.png')
    ];

    for (const p of candidates) {
        try {
            if (fs.existsSync(p)) {
                const buf = fs.readFileSync(p);
                if (buf && buf.length > 0) {
                    lockedAliveLogo = buf;
                    return;
                }
            }
        } catch (_) {}
    }

    lockedAliveLogo = { url: DEFAULT_LOGO_URL };
})();

module.exports = {
    name: 'alive',
    aliases: ['bot', 'info', 'online'],
    category: 'main',
    description: 'Show HESHAN OFC live alive card with logo',

    async execute({ sock, msg, from, settings }) {
        const chatJid = from || msg?.key?.remoteJid;
        if (!sock || !msg?.key || !chatJid) return;

        const botName = settings?.botName || settings?.BOT_NAME || 'HESHAN OFC';
        const quoteOption = msg.key.fromMe ? undefined : { quoted: msg };

        sock.sendMessage(chatJid, { react: { text: '👤', key: msg.key } }).catch(() => {});

        const aliveText =
            `👨🏻‍💻⃝➥❬ ʜᴇꜱʜᴀɴ ᴏꜰᴄ ❭\n\n` +
            `> *➥ɴᴀᴍᴇ ◅◇▻ ${botName} 👑*\n` +
            `> *➥ꜰʀᴏᴍ ◅◇▻ 𝐄𝐌𝐁𝐈𝐋𝐈𝐏𝐈𝐓𝐈𝐘𝐀 ☘️*\n` +
            `> *➥ᴀɢᴇ   ◅◇▻ 18 📍*\n` +
            `> *➥ɢᴇɴᴅᴇʀ ◅◇▻ 𝐁𝐎𝐘 👤*\n\n` +
            `> *❬“Talk is cheap. I write code that speaks for itself.”❭*\n` +
            `> *❬Crafting the digital future, one line at a time.❭*\n\n` +
            `*© ${botName} 2026 𝐔𝐏𝐃𝐀𝐓𝐄 ❄️*`;

        try {
            await sock.sendMessage(
                chatJid,
                { image: lockedAliveLogo, caption: aliveText },
                quoteOption
            );
        } catch (_) {
            await sock.sendMessage(
                chatJid,
                { image: { url: DEFAULT_LOGO_URL }, caption: aliveText },
                quoteOption
            );
        }
    }
};
