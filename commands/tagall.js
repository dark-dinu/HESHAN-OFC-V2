module.exports = {
    name: 'tagall',
    aliases: ['everyone', 'hidetag'],
    description: 'Mention all members in a group',
    async execute({ sock, msg, text, isOwner }) {
        const jid = msg.key.remoteJid;
        if (!jid.endsWith('@g.us')) {
            return await sock.sendMessage(jid, { text: '❌ This command only works in groups.' }, { quoted: msg });
        }

        const metadata = await sock.groupMetadata(jid);
        const participants = metadata.participants.map(p => p.id);

        const sender = msg.key.participant || jid;
        const isAdmin = metadata.participants.some(p => p.id === sender && (p.admin === 'admin' || p.admin === 'superadmin'));

        if (!isAdmin && !isOwner) {
            return await sock.sendMessage(jid, { text: '❌ Only Group Admins can use this command.' }, { quoted: msg });
        }

        let caption = `📢 *GROUP ANNOUNCEMENT*\n\n${text || 'Attention everyone!'}\n\n`;
        participants.forEach(p => {
            caption += `▸ @${p.split('@')[0]}\n`;
        });

        await sock.sendMessage(jid, {
            text: caption,
            mentions: participants
        }, { quoted: msg });
    }
};
