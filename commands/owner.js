module.exports = {
    name: 'owner',
    aliases: ['dev', 'creator'],
    description: 'Show bot owner contact card',
    async execute({ sock, msg, settings }) {
        await sock.sendMessage(msg.key.remoteJid, { react: { text: '👑', key: msg.key } });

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
