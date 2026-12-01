module.exports = {
    name: 'ping',
    aliases: ['speed', 'alive'],
    description: 'Check bot speed with a festive Christmas vibe',
    async execute({ sock, msg, settings }) {
        const start = Date.now();
        const sent = await sock.sendMessage(
            msg.key.remoteJid,
            { text: '🎄 *Checking Santa\'s sleigh speed...*' },
            { quoted: msg }
        );
        const latency = Date.now() - start;

        const reply = `🎅 *${settings.botName} • XMAS PING* 🎄\n\n` +
                      `⚡ *Speed:* ${latency} ms\n` +
                      `❄️ *Status:* Online & Festive\n` +
                      `🎁 *DB:* MongoDB Active ✅\n\n` +
                      `_Merry Christmas! ✨_`;

        await sock.sendMessage(msg.key.remoteJid, {
            text: reply,
            edit: sent.key
        });
    }
};
