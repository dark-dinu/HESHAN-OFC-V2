const fs = require('fs');
const path = require('path');
const { getSettings, updateSetting } = require('../lib/database');

let logoBuffer = null;
const logoPath = path.join(__dirname, '../logo.jpg');
if (fs.existsSync(logoPath)) {
    try {
        logoBuffer = fs.readFileSync(logoPath);
    } catch (_) {
        logoBuffer = null;
    }
}

const FOOTER = '> *ᴩᴏᴡᴇᴇʀ ʙY ʜᴇꜱʜᴀɴ ᴏꜰᴄ*';
const pendingSettingChats = new Map();
const boundSettingSockets = new WeakSet();

const OPTION_MAP = {
    '1.1': ['autoStatusSeen', true, 'Auto Status Seen ON ✔️'],
    '1.2': ['autoStatusSeen', false, 'Auto Status Seen OFF ❌'],
    '1.3': ['autoStatusReact', true, 'Auto Status React ON ✔️'],
    '1.4': ['autoStatusReact', false, 'Auto Status React OFF ❌'],
    '1.5': ['autoSave', true, 'Auto Status Save ON ✔️'],
    '1.6': ['autoSave', false, 'Auto Status Save OFF ❌'],

    '2.1': ['mode', 'private', 'Mode: PRIVATE 👤'],
    '2.2': ['mode', 'public', 'Mode: PUBLIC 👥'],
    '2.3': ['mode', 'group', 'Mode: GROUP 🗣️'],

    '3.1': ['autoVoice', true, 'Auto Voice ON ✔️'],
    '3.2': ['autoVoice', false, 'Auto Voice OFF ❌'],

    '4.1': ['autoReply', true, 'Auto Reply ON ✔️'],
    '4.2': ['autoReply', false, 'Auto Reply OFF ❌'],

    '5.1': ['antiDelete', true, 'Anti Delete ON ✔️'],
    '5.2': ['antiDelete', false, 'Anti Delete OFF ❌'],

    '6.1': ['antiViewOnce', true, 'Anti View-Once ON ✔️'],
    '6.2': ['antiViewOnce', false, 'Anti View-Once OFF ❌'],

    '7.1': ['alwaysOnline', true, 'Always Online ON ✔️'],
    '7.2': ['alwaysOnline', false, 'Always Online OFF ❌'],

    '8.1': ['antiCall', true, 'Anti Call ON ✔️'],
    '8.2': ['antiCall', false, 'Anti Call OFF ❌'],

    '9.1': ['antiSendDest', 'me', 'Anti Send Target: ME 👤 (Private Inbox)'],
    '9.2': ['antiSendDest', 'from', 'Anti Send Target: FROM 👥 (Current Chat)'],

    '10.1': ['autoRead', true, 'Auto Read Messages ON ✔️ (Blue Tick Active)'],
    '10.2': ['autoRead', false, 'Auto Read Messages OFF ❌']
};

function getMsgText(rawMsg) {
    const m =
        rawMsg?.message?.ephemeralMessage?.message ||
        rawMsg?.message?.viewOnceMessage?.message ||
        rawMsg?.message?.viewOnceMessageV2?.message ||
        rawMsg?.message ||
        {};
    return (
        m.conversation ||
        m.extendedTextMessage?.text ||
        m.imageMessage?.caption ||
        m.videoMessage?.caption ||
        ''
    ).trim();
}

function buildSettingMenu(current, botName) {
    const s = current || {};
    const status = (val) => (val ? '❤️' : '💔');
    const currentDest = String(s.antiSendDest || 'me').toUpperCase();
    const currentMode = String(s.mode || (s.publicMode === false ? 'private' : 'public')).toUpperCase();
    const name = s.botName || botName || 'HESHAN OFC';

    return (
        `⚙️⃝┅┅┅┅┅┅┅┅┅◇\n` +
        `┃ *ꜱᴇᴛᴛɪɴɢ*\n\n` +
        `1️⃣ *𝐒𝐓𝐀𝐓𝐔𝐒 𝐒𝐄𝐓𝐓𝐈𝐍𝐆 💚*\n\n` +
        `*1.1  ➥  ᴀᴜᴛᴏ ꜱᴇᴇɴ ᴏɴ ✔️*\n` +
        `*1.2  ➥  ᴀᴜᴛᴏ ꜱᴇᴇɴ ᴏꜰꜰ ❌* [${status(s.autoStatusSeen ?? s.autoSeen)}]\n\n` +
        `*1.3  ➥  ᴀᴜᴛᴏ ʀᴇᴀᴄᴛ ᴏɴ ✔️*\n` +
        `*1.4  ➥  ᴀᴜᴛᴏ ʀᴇᴀᴄᴛ ᴏꜰꜰ ❌* [${status(s.autoStatusReact)}]\n\n` +
        `*1.5  ➥  ᴀᴜᴛᴏ ꜱᴀᴠᴇ ᴏɴ ✔️*\n` +
        `*1.6  ➥  ᴀᴜᴛᴏ ꜱᴀᴠᴇ ᴏꜰꜰ ❌* [${status(s.autoSave)}]\n\n` +
        `2️⃣ *𝐌𝐎𝐃𝐄 𝐒𝐄𝐓𝐓𝐈𝐍𝐆 🔑*\n\n` +
        `*2.1  ➥ ᴩʀɪᴠᴀᴛᴇ  👤*\n` +
        `*2.2  ➥ ᴩᴜʙʟɪᴄ 👥*\n` +
        `*2.3  ➥ ɢʀᴏᴜᴩ 🗣️* [${currentMode}]\n\n` +
        `3️⃣ *𝐀𝐔𝐓𝐎 𝐕𝐎𝐈𝐂𝐄 🎙️*\n\n` +
        `*3.1  ➥ ᴏɴ ✔️*\n` +
        `*3.2  ➥ ᴏꜰꜰ ❌* [${status(s.autoVoice)}]\n\n` +
        `4️⃣ *𝐀𝐔𝐓𝐎 𝐑𝐄𝐏𝐋𝐘 ⤴️*\n\n` +
        `*4.1  ➥ ᴏɴ ✔️*\n` +
        `*4.2  ➥ ᴏꜰꜰ ❌* [${status(s.autoReply)}]\n\n` +
        `5️⃣ *𝐀𝐍𝐓𝐈 𝐃𝐄𝐋𝐄𝐓𝐄 🚮*\n\n` +
        `*5.1  ➥ ᴏɴ ✔️*\n` +
        `*5.2  ➥ ᴏꜰꜰ ❌* [${status(s.antiDelete)}]\n\n` +
        `6️⃣ *𝐀𝐍𝐓𝐈 𝐕𝐈𝐄𝐖 𝐎𝐍𝐄𝐒 👁️‍🗨️*\n\n` +
        `*6.1  ➥ ᴏɴ ✔️*\n` +
        `*6.2  ➥ ᴏꜰꜰ ❌* [${status(s.antiViewOnce)}]\n\n` +
        `7️⃣ *𝐀𝐋𝐖𝐀𝐘𝐒 𝐎𝐍𝐋𝐈𝐍𝐄 🟢*\n\n` +
        `*7.1  ➥ ᴏɴ ✔️*\n` +
        `*7.2  ➥ ᴏꜰꜰ ❌* [${status(s.alwaysOnline)}]\n\n` +
        `8️⃣ *𝐀𝐍𝐓𝐈 𝐂𝐀𝐋𝐋 🚫*\n\n` +
        `*8.1  ➥ ᴏɴ ✔️*\n` +
        `*8.2  ➥ ᴏꜰꜰ ❌* [${status(s.antiCall)}]\n\n` +
        `9️⃣ *𝐀𝐍𝐓𝐈 𝐒𝐄𝐍𝐃 𝐓𝐀𝐑𝐆𝐄𝐓 🎯*\n` +
        `_(Anti Delete & Anti View-Once Destination)_\n\n` +
        `*9.1  ➥  ᴍᴇ 👤 (Private Inbox)*\n` +
        `*9.2  ➥  ꜰʀᴏᴍ 👥 (Current Chat)* [${currentDest}]\n\n` +
        `🔟 *𝐀𝐔𝐓𝐎 𝐑𝐄𝐀𝐃 𝐌𝐄𝐒𝐒𝐀𝐆𝐄 📖*\n` +
        `_(Chat Messages Auto Read / Blue Tick)_\n\n` +
        `*10.1 ➥  ᴏɴ ✔️*\n` +
        `*10.2 ➥  ᴏꜰꜰ ❌* [${status(s.autoRead)}]\n\n` +
        `> *❬ ${name} 𝐒𝐄𝐓𝐓𝐈𝐍𝐆  🛠️ ❭*\n` +
        `${FOOTER}\n\n` +
        `*💡 Quick Set:* Reply with number (e.g. *10.1*)`
    );
}

async function applyOption(sock, chatJid, msg, code) {
    const target = OPTION_MAP[code];
    if (!target) return false;

    const [field, value, label] = target;

    await sock.sendMessage(chatJid, { react: { text: '⚙️', key: msg.key } }).catch(() => {});

    // Sync publicMode alongside mode so index.js respects 2.1 / 2.2 / 2.3 immediately
    if (field === 'mode') {
        await updateSetting('mode', value);
        await updateSetting('publicMode', value !== 'private');
    } else {
        await updateSetting(field, value);
    }

    const refreshed = await getSettings(true);
    global.botSettings = refreshed;

    if (field === 'alwaysOnline') {
        await sock.sendPresenceUpdate(value ? 'available' : 'unavailable').catch(() => {});
    }

    await sock.sendMessage(chatJid, {
        text: `✅ *Setting Updated Successfully!*\n\n⚙️ *Status:* ${label}\n\n${FOOTER}`
    }, { quoted: msg });

    return true;
}

function attachSettingListener(sock) {
    if (!sock?.ev || boundSettingSockets.has(sock)) return;
    boundSettingSockets.add(sock);

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
        if (type !== 'notify') return;
        for (const msg of messages) {
            try {
                if (!msg?.message || !msg?.key?.remoteJid) continue;
                const code = getMsgText(msg);
                if (!OPTION_MAP[code]) continue;

                const chatJid = msg.key.remoteJid;
                const session = pendingSettingChats.get(chatJid);
                if (!session || Date.now() - session.at > 10 * 60 * 1000) continue;

                await applyOption(sock, chatJid, msg, code);
            } catch (err) {
                console.error('[setting-reply]', err.message);
                await sock.sendMessage(msg.key.remoteJid, {
                    text: `❌ *Setting Update Failed:* ${err.message}\n\n${FOOTER}`
                }, { quoted: msg }).catch(() => {});
            }
        }
    });
}

// Supports both calling styles: execute({ sock, msg, args, isDev, isOwner, from, settings }) OR execute(sock, msg, args, isDev, BOT_NAME, cleanSender)
module.exports = {
    name: 'setting',
    aliases: ['settings', 'config'],
    category: 'system',
    description: 'Interactive categorized settings panel (1.1 - 10.2)',
    async execute(ctxOrSock, msgArg, argsArg, isDevArg, botNameArg, cleanSenderArg) {
        const isObj = ctxOrSock && typeof ctxOrSock.sendMessage !== 'function';
        const sock = isObj ? ctxOrSock.sock : ctxOrSock;
        const msg = isObj ? ctxOrSock.msg : msgArg;
        const args = isObj ? (ctxOrSock.args || []) : (argsArg || []);
        const chatJid = msg?.key?.remoteJid || (isObj ? ctxOrSock.from : null);
        if (!chatJid || !sock) return;

        attachSettingListener(sock);

        const isDev = isObj ? Boolean(ctxOrSock.isDev || ctxOrSock.isOwner) : Boolean(isDevArg);
        const senderDisplay = isObj
            ? (ctxOrSock.senderNumber || ctxOrSock.sender || '')
            : (cleanSenderArg || '');

        if (!isDev) {
            return sock.sendMessage(chatJid, {
                text: `❌ *Only Developers can change settings!*\n\n📱 *Your ID:* \`${senderDisplay}\`\n\n${FOOTER}`
            }, { quoted: msg });
        }

        const current = (isObj && ctxOrSock.settings) || (await getSettings()) || global.botSettings || {};
        global.botSettings = current;

        const action = String(args[0] || '').trim();
        const botName = (isObj && ctxOrSock.settings?.botName) || botNameArg || 'HESHAN OFC';

        if (!action) {
            await sock.sendMessage(chatJid, { react: { text: '🛠️', key: msg.key } }).catch(() => {});
            pendingSettingChats.set(chatJid, { at: Date.now() });

            const menu = buildSettingMenu(current, botName);
            if (logoBuffer) {
                return sock.sendMessage(chatJid, { image: logoBuffer, caption: menu }, { quoted: msg });
            }
            return sock.sendMessage(chatJid, { text: menu }, { quoted: msg });
        }

        if (!OPTION_MAP[action]) {
            return sock.sendMessage(chatJid, {
                text: `⚠️ Invalid option! Type *.setting* to view menu.\n\n${FOOTER}`
            }, { quoted: msg });
        }

        pendingSettingChats.set(chatJid, { at: Date.now() });
        await applyOption(sock, chatJid, msg, action);
    }
};
