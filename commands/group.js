module.exports = {
    name: 'group',
    aliases: ['gc', 'g'],
    description: 'Manage group settings (open, close, kick, promote, demote)',
    async execute({ sock, msg, args, settings, isOwner }) {
        const jid = msg.key.remoteJid;
        if (!jid.endsWith('@g.us')) {
            return await sock.sendMessage(jid, { text: '❌ Group command only.' }, { quoted: msg });
        }

        const metadata = await sock.groupMetadata(jid);
        const sender = msg.key.participant || jid;
        const isAdmin = metadata.participants.some(p => p.id === sender && (p.admin === 'admin' || p.admin === 'superadmin'));

        if (!isAdmin && !isOwner) {
            return await sock.sendMessage(jid, { text: '❌ Only Group Admins can use this.' }, { quoted: msg });
        }

        const action = (args[0] || '').toLowerCase();
        const target =
            msg.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0] ||
            msg.message?.extendedTextMessage?.contextInfo?.participant;

        if (action === 'open' || action === 'unmute') {
            await sock.groupSettingUpdate(jid, 'not_announcement');
            return await sock.sendMessage(jid, { text: '🔓 *Group Opened!* All members can send messages.' });
        }

        if (action === 'close' || action === 'mute') {
            await sock.groupSettingUpdate(jid, 'announcement');
            return await sock.sendMessage(jid, { text: '🔒 *Group Closed!* Only admins can send messages.' });
        }

        if (action === 'kick' && target) {
            await sock.groupParticipantsUpdate(jid, [target], 'remove');
            return await sock.sendMessage(jid, { text: `👢 Removed @${target.split('@')[0]}`, mentions: [target] });
        }

        if (action === 'promote' && target) {
            await sock.groupParticipantsUpdate(jid, [target], 'promote');
            return await sock.sendMessage(jid, { text: `👑 Promoted @${target.split('@')[0]} to Admin`, mentions: [target] });
        }

        if (action === 'demote' && target) {
            await sock.groupParticipantsUpdate(jid, [target], 'demote');
            return await sock.sendMessage(jid, { text: `📉 Demoted @${target.split('@')[0]}`, mentions: [target] });
        }

        await sock.sendMessage(jid, {
            text: `⚙️ *GROUP CONTROLS*\n\n• *${settings.prefix}group open*\n• *${settings.prefix}group close*\n• *${settings.prefix}group kick @user*\n• *${settings.prefix}group promote @user*\n• *${settings.prefix}group demote @user*`
        }, { quoted: msg });
    }
};
