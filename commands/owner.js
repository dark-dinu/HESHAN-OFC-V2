module.exports = {
    name: 'owner',
    aliases: ['dev', 'creator', 'reload'],
    description: 'Show bot owner contact card or reload commands',
    async execute({ sock, msg, settings, isOwner, reloadCommands }) {
        const body = (msg.message?.conversation || msg.message?.extendedTextMessage?.text || '').toLowerCase();

        if (body.includes('reload')) {
            if (!isOwner) return;
            reloadCommands();
            return await sock.sendMessage(msg.key.remoteJid, {
                text: '🔄 *All commands reloaded successfully without restarting!*'
            }, { quoted: msg });
        }

        const ownerNum = settings.ownerNumber || '94719845166';
        const vcard =
            'BEGIN:VCARD\n' +
            'VERSION:3.0\n' +
            'FN:HESHAN OFC (Owner)\n' +
            'ORG:HESHAN OFC DEV;\n' +
            `TEL;type=CELL;type=VOICE;waid=${ownerNum}:+${ownerNum}\n` +
            'END:VCARD';

        await sock.sendMessage(msg.key.remoteJid, {
            contacts: {
                displayName: 'HESHAN OFC',
                contacts: [{ vcard }]
            }
        }, { quoted: msg });
    }
};
