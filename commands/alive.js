const { runtime, formatBytes } = require('../lib/utils');

// 👉 OPTIONAL ALIVE IMAGE URL HERE
const ALIVE_IMG_URL = '';
const FOOTER = '> *ᴩᴏᴡᴇᴇʀ ʙY ʜᴇꜱʜᴀɴ ᴏꜰᴄ*';

module.exports = {
    name: 'alive',
    aliases: ['bot', 'online', 'statusbot'],
    category: 'main',
    description: 'Check bot live status & system performance',
    async execute({ sock, msg, from, settings, commands }) {
        const mem = process.memoryUsage().rss;
        const text =
            `╭━━━〔 ⚡ *${settings.botName} IS ALIVE* 〕━━━╮\n` +
            `┃\n` +
            `┃ ✅ *Status:* Online & Active\n` +
            `┃ 🧩 *Prefix:* ${settings.prefix}\n` +
            `┃ 📦 *Active Commands:* ${new Set(commands.values()).size}\n` +
            `┃ ⏱️ *Uptime:* ${runtime()}\n` +
            `┃ 💾 *RAM Usage:* ${formatBytes(mem)}\n` +
            `┃ 🌐 *Mode:* ${settings.publicMode ? 'Public' : 'Private'}\n` +
            `┃\n` +
            `╰━━━━━━━━━━━━━━━━━━━━━━━━━━━╯\n\n` +
            `${FOOTER}`;

        if (ALIVE_IMG_URL && /^https?:\/\//i.test(ALIVE_IMG_URL)) {
            try {
                return await sock.sendMessage(from, {
                    image: { url: ALIVE_IMG_URL },
                    caption: text
                }, { quoted: msg });
            } catch (_) {}
        }

        await sock.sendMessage(from, { text }, { quoted: msg });
    }
};
