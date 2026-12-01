module.exports = {
    name: 'settings',
    aliases: ['set', 'config'],
    ownerOnly: true,
    description: 'Change persistent bot settings (MongoDB saved)',
    async execute({ sock, msg, args, settings, updateSetting }) {
        const option = (args[0] || '').toLowerCase();
        const value = args[1];

        if (!option) {
            const helpText = `*⚙️ ${settings.botName} PERSISTENT SETTINGS*\n\n` +
                `Usage: *${settings.prefix}settings <option> <value>*\n\n` +
                `• *autoview on/off* (Current: ${settings.autoStatusSeen ? 'ON' : 'OFF'})\n` +
                `• *autoreact on/off* (Current: ${settings.autoStatusReact ? 'ON' : 'OFF'})\n` +
                `• *emoji <emoji>* (Current: ${settings.statusReactEmoji})\n` +
                `• *prefix <symbol>* (Current: ${settings.prefix})\n` +
                `• *mode public/private* (Current: ${settings.publicMode ? 'Public' : 'Private'})\n` +
                `• *name <bot name>* (Current: ${settings.botName})`;

            return await sock.sendMessage(msg.key.remoteJid, { text: helpText }, { quoted: msg });
        }

        if (option === 'autoview') {
            const state = value?.toLowerCase() === 'on';
            await updateSetting('autoStatusSeen', state);
            return await sock.sendMessage(msg.key.remoteJid, { text: `✅ Auto Status Seen set to *${state ? 'ON' : 'OFF'}* (Saved in MongoDB)` }, { quoted: msg });
        }

        if (option === 'autoreact') {
            const state = value?.toLowerCase() === 'on';
            await updateSetting('autoStatusReact', state);
            return await sock.sendMessage(msg.key.remoteJid, { text: `✅ Auto Status React set to *${state ? 'ON' : 'OFF'}* (Saved in MongoDB)` }, { quoted: msg });
        }

        if (option === 'emoji' && value) {
            await updateSetting('statusReactEmoji', value);
            return await sock.sendMessage(msg.key.remoteJid, { text: `✅ Status React Emoji updated to *${value}*` }, { quoted: msg });
        }

        if (option === 'prefix' && value) {
            await updateSetting('prefix', value);
            return await sock.sendMessage(msg.key.remoteJid, { text: `✅ Bot Prefix updated to *${value}*` }, { quoted: msg });
        }

        if (option === 'mode') {
            const isPub = value?.toLowerCase() === 'public';
            await updateSetting('publicMode', isPub);
            return await sock.sendMessage(msg.key.remoteJid, { text: `✅ Bot Mode set to *${isPub ? 'PUBLIC' : 'PRIVATE'}*` }, { quoted: msg });
        }

        if (option === 'name' && args.slice(1).length > 0) {
            const newName = args.slice(1).join(' ');
            await updateSetting('botName', newName);
            return await sock.sendMessage(msg.key.remoteJid, { text: `✅ Bot Name updated to *${newName}*` }, { quoted: msg });
        }

        await sock.sendMessage(msg.key.remoteJid, { text: '❌ Invalid option. Type `.settings` to view valid options.' }, { quoted: msg });
    }
};
