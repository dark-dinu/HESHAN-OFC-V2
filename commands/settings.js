const FOOTER = '> *ᴩᴏᴡᴇᴇʀ ʙY ʜᴇꜱʜᴀɴ ᴏꜰᴄ*';
const pendingByChat = new Map();
const boundSockets = new WeakSet();

// Categorized settings map: 1.x = Bot Core, 2.x = Media & Status, 3.x = Protection & Group
const SETTING_MAP = {
    '1.1': { scope: 'bot', key: 'publicMode', type: 'bool', label: 'Public Mode' },
    '1.2': { scope: 'bot', key: 'alwaysOnline', type: 'bool', label: 'Always Online' },
    '1.3': { scope: 'bot', key: 'autoRead', type: 'bool', label: 'Auto Read Messages' },
    '1.4': { scope: 'bot', key: 'autoTyping', type: 'bool', label: 'Auto Typing Presence' },
    '1.5': { scope: 'bot', key: 'autoRecording', type: 'bool', label: 'Auto Recording Presence' },
    '1.6': { scope: 'bot', key: 'prefix', type: 'string', label: 'Command Prefix' },
    '1.7': { scope: 'bot', key: 'botName', type: 'string', label: 'Bot Display Name' },

    '2.1': { scope: 'bot', key: 'autoStatusSeen', type: 'bool', label: 'Auto Status Seen' },
    '2.2': { scope: 'bot', key: 'autoStatusReact', type: 'bool', label: 'Auto Status React' },
    '2.3': { scope: 'bot', key: 'statusReactEmoji', type: 'string', label: 'Status React Emoji' },
    '2.4': { scope: 'bot', key: 'autoReact', type: 'bool', label: 'Auto Chat React' },

    '3.1': { scope: 'bot', key: 'antiCall', type: 'bool', label: 'Anti-Call (Auto Reject)' },
    '3.2': { scope: 'bot', key: 'antiDelete', type: 'bool', label: 'Anti-Delete Recovery' },
    '3.3': { scope: 'bot', key: 'antiEdit', type: 'bool', label: 'Anti-Edit Alert' },
    '3.4': { scope: 'group', key: 'welcome', type: 'bool', label: 'Group Welcome' },
    '3.5': { scope: 'group', key: 'goodbye', type: 'bool', label: 'Group Goodbye' },
    '3.6': { scope: 'group', key: 'antilink', type: 'bool', label: 'Group Anti-Link' },
    '3.7': { scope: 'group', key: 'antibadword', type: 'bool', label: 'Group Anti-Badword' },
    '3.8': { scope: 'group', key: 'muted', type: 'bool', label: 'Group Mute' }
};

function formatState(val) {
    if (typeof val === 'boolean') return val ? 'ON ✅' : 'OFF ❌';
    return `*${val}*`;
}

async function buildPanel(settings, groupDb, prefix) {
    const g = groupDb || {};
    return (
        `╭━━━〔 ⚙️ *HESHAN OFC SETTINGS* 〕━━━╮\n` +
        `┃\n` +
        `┃ *1. BOT CORE & PRESENCE*\n` +
        `┃  *1.1* Public Mode: ${formatState(settings.publicMode)}\n` +
        `┃  *1.2* Always Online: ${formatState(settings.alwaysOnline)}\n` +
        `┃  *1.3* Auto Read: ${formatState(settings.autoRead)}\n` +
        `┃  *1.4* Auto Typing: ${formatState(settings.autoTyping)}\n` +
        `┃  *1.5* Auto Recording: ${formatState(settings.autoRecording)}\n` +
        `┃  *1.6* Prefix: ${formatState(settings.prefix)}\n` +
        `┃  *1.7* Bot Name: ${formatState(settings.botName)}\n` +
        `┃\n` +
        `┃ *2. STATUS & REACTIONS*\n` +
        `┃  *2.1* Auto Status Seen: ${formatState(settings.autoStatusSeen)}\n` +
        `┃  *2.2* Auto Status React: ${formatState(settings.autoStatusReact)}\n` +
        `┃  *2.3* Status Emoji: ${formatState(settings.statusReactEmoji)}\n` +
        `┃  *2.4* Auto Chat React: ${formatState(settings.autoReact)}\n` +
        `┃\n` +
        `┃ *3. SECURITY & GROUP*\n` +
        `┃  *3.1* Anti-Call: ${formatState(settings.antiCall)}\n` +
        `┃  *3.2* Anti-Delete: ${formatState(settings.antiDelete)}\n` +
        `┃  *3.3* Anti-Edit: ${formatState(settings.antiEdit)}\n` +
        `┃  *3.4* Welcome: ${formatState(!!g.welcome)}\n` +
        `┃  *3.5* Goodbye: ${formatState(!!g.goodbye)}\n` +
        `┃  *3.6* Anti-Link: ${formatState(!!g.antilink)}\n` +
        `┃  *3.7* Anti-Badword: ${formatState(!!g.antibadword)}\n` +
        `┃  *3.8* Group Mute: ${formatState(!!g.muted)}\n` +
        `┃\n` +
        `╰━━━━━━━━━━━━━━━━━━━━━━━━━━━╯\n\n` +
        `✍️ *Reply with code & value:*\n` +
        `• Toggle ON/OFF: *1.1* or *1.1 on* / *1.1 off*\n` +
        `• Change text/emoji: *1.6 !* or *2.3 🔥*\n` +
        `• Direct usage: *${prefix}set 1.1*\n\n` +
        `${FOOTER}`
    );
}

function getText(msg) {
    const m = msg?.message?.ephemeralMessage?.message || msg?.message || {};
    return (m.conversation || m.extendedTextMessage?.text || '').trim();
}

async function applySettingCode(rawInput, { chatId, isGroup, updateSetting, updateGroup, getGroup }) {
    const parts = rawInput.trim().split(/\s+/);
    const code = parts[0];
    const item = SETTING_MAP[code];
    if (!item) return null;

    const argVal = parts.slice(1).join(' ').trim();

    if (item.scope === 'group') {
        if (!isGroup) throw new Error(`Setting *${code}* (${item.label}) works only inside a group.`);
        const curG = await getGroup(chatId);
        let nextBool = !curG[item.key];
        if (/^(on|true|1|enable)$/i.test(argVal)) nextBool = true;
        else if (/^(off|false|0|disable)$/i.test(argVal)) nextBool = false;
        const updatedG = await updateGroup(chatId, { [item.key]: nextBool });
        return `✅ *${item.label}* (${code}) updated to *${updatedG[item.key] ? 'ON' : 'OFF'}*`;
    }

    if (item.type === 'bool') {
        const { getSettings } = require('../lib/database');
        const curS = await getSettings();
        let nextBool = !curS[item.key];
        if (/^(on|true|1|enable)$/i.test(argVal)) nextBool = true;
        else if (/^(off|false|0|disable)$/i.test(argVal)) nextBool = false;
        const updatedS = await updateSetting(item.key, nextBool);
        return `✅ *${item.label}* (${code}) updated to *${updatedS[item.key] ? 'ON' : 'OFF'}*`;
    }

    if (!argVal) {
        throw new Error(`Provide a value for *${code}* (${item.label}). Example: *${code} NEW_VALUE*`);
    }
    const updatedS = await updateSetting(item.key, argVal);
    return `✅ *${item.label}* (${code}) updated to *${updatedS[item.key]}*`;
}

function attachListener(sock, helpers) {
    if (!sock?.ev || boundSockets.has(sock)) return;
    boundSockets.add(sock);

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
        if (type !== 'notify') return;
        for (const msg of messages) {
            try {
                if (!msg?.message || !msg?.key?.remoteJid) continue;
                const txt = getText(msg);
                const code = txt.split(/\s+/)[0];
                if (!SETTING_MAP[code]) continue;

                const chatId = msg.key.remoteJid;
                const session = pendingByChat.get(chatId);
                if (!session || Date.now() - session.at > 10 * 60 * 1000) continue;

                const statusMsg = await applySettingCode(txt, {
                    chatId,
                    isGroup: chatId.endsWith('@g.us'),
                    ...helpers
                });
                if (statusMsg) {
                    await sock.sendMessage(chatId, { text: `${statusMsg}\n\n${FOOTER}` }, { quoted: msg });
                }
            } catch (err) {
                await sock.sendMessage(msg.key.remoteJid, {
                    text: `❌ *Settings Error:* ${err.message}\n\n${FOOTER}`
                }, { quoted: msg }).catch(() => {});
            }
        }
    });
}

module.exports = {
    name: 'settings',
    aliases: ['set', 'setting', 'config'],
    ownerOnly: true,
    category: 'system',
    description: 'Categorized numbered bot & group settings (1.1, 1.2, 2.1...)',
    async execute({ sock, msg, text, from, isGroup, settings, updateSetting, updateGroup }) {
        const { getGroup } = require('../lib/database');
        attachListener(sock, { updateSetting, updateGroup, getGroup });

        if (text && SETTING_MAP[text.trim().split(/\s+/)[0]]) {
            const out = await applySettingCode(text, { chatId: from, isGroup, updateSetting, updateGroup, getGroup });
            return sock.sendMessage(from, { text: `${out}\n\n${FOOTER}` }, { quoted: msg });
        }

        const g = isGroup ? await getGroup(from) : null;
        const panel = await buildPanel(settings, g, settings.prefix);
        await sock.sendMessage(from, { text: panel }, { quoted: msg });
        pendingByChat.set(from, { at: Date.now() });
    }
};
