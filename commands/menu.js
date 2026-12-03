const { runtime } = require('../lib/utils');

// 👉 PUT YOUR MENU IMAGE URL HERE (e.g. 'https://files.catbox.moe/xxxxxx.jpg')
const MENU_IMG_URL = '';

const FOOTER = '> *ᴩᴏᴡᴇᴇʀ ʙY ʜᴇꜱʜᴀɴ ᴏꜰᴄ*';

module.exports = {
    name: 'menu',
    aliases: ['help', 'list', 'cmds'],
    category: 'main',
    description: 'Show full HESHAN OFC command menu',
    async execute({ sock, msg, from, settings, commands, isDev, isOwner }) {
        const p = settings.prefix;
        const uniqueCmds = [...new Set(commands.values())];

        const menuText =
            `╭━━━〔 ⚡ *${settings.botName} MENU* 〕━━━╮\n` +
            `┃\n` +
            `┃ 👑 *Developer:* HESHAN OFC\n` +
            `┃ 🧩 *Prefix:* ${p}\n` +
            `┃ 📦 *Commands:* ${uniqueCmds.length} (200+ w/ aliases)\n` +
            `┃ ⏱️ *Uptime:* ${runtime()}\n` +
            `┃ 🔐 *Role:* ${isDev ? 'System Dev' : (isOwner ? 'Owner' : 'User')}\n` +
            `┃\n` +
            `╰━━━━━━━━━━━━━━━━━━━━━━━━━╯\n\n` +
            `📌 *MAIN & SYSTEM*\n` +
            `• ${p}menu • ${p}alive • ${p}ping • ${p}runtime • ${p}settings\n\n` +
            `🎵 *MEDIA & DOWNLOADERS*\n` +
            `• ${p}song <query> (1: MP3, 2: Doc, 3: PTT)\n` +
            `• ${p}tiktok <url> / ${p}tt (1: No-WM, 2: WM, 3: Audio)\n` +
            `• ${p}sticker / ${p}s • ${p}soundsticker / ${p}sstick • ${p}toimg\n\n` +
            `👥 *GROUP MANAGEMENT*\n` +
            `• ${p}kick • ${p}add • ${p}promote • ${p}demote\n` +
            `• ${p}mute • ${p}unmute • ${p}tagall • ${p}hidetag\n` +
            `• ${p}warn • ${p}unwarn • ${p}antilink • ${p}antibadword\n` +
            `• ${p}welcome • ${p}goodbye • ${p}ginfo • ${p}link\n\n` +
            `🛡️ *PROTECTION & TOOLS*\n` +
            `• Anti-Delete • Anti-Edit • Anti-Call • ${p}vv (ViewOnce)\n\n` +
            `${FOOTER}`;

        if (MENU_IMG_URL && /^https?:\/\//i.test(MENU_IMG_URL)) {
            try {
                return await sock.sendMessage(from, {
                    image: { url: MENU_IMG_URL },
                    caption: menuText
                }, { quoted: msg });
            } catch (_) {}
        }

        await sock.sendMessage(from, { text: menuText }, { quoted: msg });
    }
};
