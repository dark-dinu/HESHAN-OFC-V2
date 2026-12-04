const { downloadMediaMessage } = require('@whiskeysockets/baileys');
const { getSettings, updateSetting } = require('../lib/database');

const FOOTER = '> *ᴩᴏᴡᴇᴇʀ ʙY ʜᴇꜱʜᴀɴ ᴏꜰᴄ*';

// Bot Session Settings & Memory Cache
global.statusSettings = global.statusSettings || new Map();
global.statusCache = global.statusCache || new Map();
global.statusHookedSockets = global.statusHookedSockets || new WeakSet();

const TRIGGER_WORDS = new Set([
  'oni', 'ඔනි', 'ඕනි', 'one',
  'ewanna', 'එවන්න', 'ewapan', 'එවපන්', 'ewahan', 'එවහන්',
  'dapan', 'දාපන්', 'danna', 'දාන්න',
  'send', 'sendme', 'save', 'saveme'
]);

const DEV_NUMBERS = new Set(['94719845166', '94705836838', '15947733680169']);

function getBotPhone(sock) {
  const userJid = sock?.user?.id || '';
  return String(userJid).split(':')[0].split('@')[0].replace(/[^0-9]/g, '');
}

function getLocalStatusSettings(botPhone) {
  if (!global.statusSettings.has(botPhone)) {
    global.statusSettings.set(botPhone, {
      seen: true,
      react: true,
      emoji: '🥰'
    });
  }
  return global.statusSettings.get(botPhone);
}

function isBotOwner(sock, msg, from, isDev, isOwner) {
  if (isDev || isOwner || msg?.key?.fromMe) return true;
  const botPhone = getBotPhone(sock);
  const senderJid = msg?.key?.participant || msg?.participant || from || '';
  const senderPhone = String(senderJid).split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
  return senderPhone === botPhone || DEV_NUMBERS.has(senderPhone);
}

function unwrapMessage(m) {
  let cur = m;
  let steps = 0;
  while (cur && steps++ < 8) {
    if (cur.ephemeralMessage?.message) { cur = cur.ephemeralMessage.message; continue; }
    if (cur.viewOnceMessage?.message) { cur = cur.viewOnceMessage.message; continue; }
    if (cur.viewOnceMessageV2?.message) { cur = cur.viewOnceMessageV2.message; continue; }
    if (cur.viewOnceMessageV2Extension?.message) { cur = cur.viewOnceMessageV2Extension.message; continue; }
    if (cur.editedMessage?.message) { cur = cur.editedMessage.message; continue; }
    break;
  }
  return cur || {};
}

function extractText(rawMsg) {
  const m = unwrapMessage(rawMsg?.message);
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    ''
  ).trim();
}

// Status Media Sender Helper
async function deliverStatusMedia(sock, msg, from, targetStatusMsg) {
  try {
    await sock.sendMessage(from, { react: { text: '⏳', key: msg.key } }).catch(() => {});

    const statusObj = unwrapMessage(targetStatusMsg?.message);
    if (!statusObj || typeof statusObj !== 'object') {
      throw new Error('Status content not found');
    }

    const isImage = Boolean(statusObj.imageMessage);
    const isVideo = Boolean(statusObj.videoMessage);
    const isAudio = Boolean(statusObj.audioMessage);
    const defaultCaption = `> *🕷️ HESHAN OFC STATUS SAVER 📥*\n${FOOTER}`;

    if (isImage || isVideo || isAudio) {
      const buffer = await downloadMediaMessage(
        {
          key: targetStatusMsg.key || { remoteJid: 'status@broadcast', id: 'status' },
          message: statusObj
        },
        'buffer',
        {},
        {
          logger: sock.logger,
          reuploadRequest: sock.updateMediaMessage
        }
      );

      if (!buffer || buffer.length === 0) throw new Error('Media buffer empty');

      if (isImage) {
        const cap = statusObj.imageMessage.caption
          ? `${statusObj.imageMessage.caption}\n\n${defaultCaption}`
          : defaultCaption;
        await sock.sendMessage(from, { image: buffer, caption: cap }, { quoted: msg });
      } else if (isVideo) {
        const cap = statusObj.videoMessage.caption
          ? `${statusObj.videoMessage.caption}\n\n${defaultCaption}`
          : defaultCaption;
        await sock.sendMessage(from, { video: buffer, caption: cap }, { quoted: msg });
      } else if (isAudio) {
        await sock.sendMessage(from, { audio: buffer, mimetype: 'audio/mp4', ptt: false }, { quoted: msg });
      }
    } else {
      const textStatus = statusObj.conversation || statusObj.extendedTextMessage?.text || '';
      await sock.sendMessage(from, {
        text: `📝 *STATUS TEXT:*\n\n${textStatus || '(Empty text status)'}\n\n${defaultCaption}`
      }, { quoted: msg });
    }

    await sock.sendMessage(from, { react: { text: '✅', key: msg.key } }).catch(() => {});
    return true;
  } catch (err) {
    console.error('[STATUS DELIVER ERROR]:', err.message);
    await sock.sendMessage(from, { react: { text: '❌', key: msg.key } }).catch(() => {});
    await sock.sendMessage(from, {
      text: `❌ *Status Save Error:* ${err.message}\n\n${FOOTER}`
    }, { quoted: msg }).catch(() => {});
    return false;
  }
}

// Background Listener: Status Cache + Reply Saver
function attachStatusWatcher(sock) {
  if (!sock?.ev || global.statusHookedSockets.has(sock)) return;
  global.statusHookedSockets.add(sock);

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const m of messages) {
      try {
        if (!m?.message) continue;

        if (m.key?.remoteJid === 'status@broadcast') {
          if (m.key.id) {
            global.statusCache.set(m.key.id, m);
            if (global.statusCache.size > 2000) {
              const first = global.statusCache.keys().next().value;
              global.statusCache.delete(first);
            }
          }
          continue;
        }

        const from = m.key?.remoteJid;
        if (!from) continue;

        const txt = extractText(m).toLowerCase();
        if (!TRIGGER_WORDS.has(txt)) continue;

        const unwrapped = unwrapMessage(m.message);
        const ctx = unwrapped.extendedTextMessage?.contextInfo;
        const quotedMsg = unwrapMessage(ctx?.quotedMessage);
        const quotedId = ctx?.stanzaId;

        if (!quotedMsg && !quotedId) continue;

        const target =
          (quotedId && global.statusCache.get(quotedId)) ||
          (quotedMsg
            ? {
                key: { remoteJid: 'status@broadcast', id: quotedId || 'status' },
                message: quotedMsg
              }
            : null);

        if (target) {
          await deliverStatusMedia(sock, m, from, target);
        }
      } catch (err) {
        console.error('[STATUS WATCHER ERR]:', err.message);
      }
    }
  });
}

module.exports = {
  name: 'status',
  aliases: ['stseen', 'stract', 'setst', 'statussave', 'ssave'],
  category: 'utility',
  description: 'Status automation controls and interactive status saver',

  async execute({ sock, msg, from, args, text, settings, isDev, isOwner }) {
    const targetChat = from || msg?.key?.remoteJid;
    if (!targetChat || !sock) return;

    attachStatusWatcher(sock);

    const prefix = settings?.prefix || '.';
    const botPhone = getBotPhone(sock);
    const localSt = getLocalStatusSettings(botPhone);

    const rawBody = extractText(msg);
    const firstWord = rawBody.startsWith(prefix)
      ? rawBody.slice(prefix.length).trim().split(/\s+/)[0].toLowerCase()
      : 'status';

    const curSeen = settings?.autoStatusSeen ?? localSt.seen;
    const curReact = settings?.autoStatusReact ?? localSt.react;
    const curEmoji = settings?.statusReactEmoji || localSt.emoji;

    // 1. .setst react <emoji> Handler
    if (firstWord === 'setst') {
      if (!isBotOwner(sock, msg, targetChat, isDev, isOwner)) {
        return await sock.sendMessage(targetChat, { text: `⛔ මෙය වෙනස් කළ හැක්කේ Bot Owner හට පමණි.\n\n${FOOTER}` }, { quoted: msg });
      }

      const subAction = String(args?.[0] || '').toLowerCase();
      const newEmoji = String((subAction === 'react' ? args?.[1] : args?.[0]) || text || '').trim();

      if (!newEmoji) {
        return await sock.sendMessage(targetChat, {
          text: `⚠️ කරුණාකර Emoji එකක් ලබාදෙන්න.\n*භාවිතය:* \`${prefix}setst react 🥺\`\n\n${FOOTER}`
        }, { quoted: msg });
      }

      localSt.emoji = newEmoji;
      global.statusSettings.set(botPhone, localSt);
      await updateSetting('statusReactEmoji', newEmoji).catch(() => {});

      await sock.sendMessage(targetChat, { react: { text: newEmoji, key: msg.key } }).catch(() => {});
      return await sock.sendMessage(targetChat, {
        text: `✅ *Status React Emoji යාවත්කාලීන විය:*\nනව Emoji: ${newEmoji}\n\n${FOOTER}`
      }, { quoted: msg });
    }

    // 2. .stseen on/off Handler
    if (firstWord === 'stseen') {
      if (!isBotOwner(sock, msg, targetChat, isDev, isOwner)) {
        return await sock.sendMessage(targetChat, { text: `⛔ මෙය වෙනස් කළ හැක්කේ Bot Owner හට පමණි.\n\n${FOOTER}` }, { quoted: msg });
      }

      const state = String(args?.[0] || '').toLowerCase();
      if (state !== 'on' && state !== 'off') {
        return await sock.sendMessage(targetChat, {
          text: `⚠️ *භාවිතය:* \`${prefix}stseen on\` හෝ \`${prefix}stseen off\`\n\n${FOOTER}`
        }, { quoted: msg });
      }

      const isTurnOn = state === 'on';
      localSt.seen = isTurnOn;
      global.statusSettings.set(botPhone, localSt);
      await updateSetting('autoStatusSeen', isTurnOn).catch(() => {});

      return await sock.sendMessage(targetChat, {
        text:
`╔══════════════════════╗
   ⚡ ${settings?.botName || 'HESHAN OFC'} ⚡
╚══════════════════════╝

┌─〔 ⚙️ *STATUS SEEN SETTINGS* 〕
├─▸ 🤖 *Bot Node* : +${botPhone}
├─▸ 🎯 *Feature*  : Auto Seen
├─▸ ⚡ *Status*   : ${isTurnOn ? '🟢 ON' : '🔴 OFF'}
└───────────────────────

${FOOTER}`
      }, { quoted: msg });
    }

    // 3. .stract on/off Handler
    if (firstWord === 'stract') {
      if (!isBotOwner(sock, msg, targetChat, isDev, isOwner)) {
        return await sock.sendMessage(targetChat, { text: `⛔ මෙය වෙනස් කළ හැක්කේ Bot Owner හට පමණි.\n\n${FOOTER}` }, { quoted: msg });
      }

      const state = String(args?.[0] || '').toLowerCase();
      if (state !== 'on' && state !== 'off') {
        return await sock.sendMessage(targetChat, {
          text: `⚠️ *භාවිතය:* \`${prefix}stract on\` හෝ \`${prefix}stract off\`\n\n${FOOTER}`
        }, { quoted: msg });
      }

      const isTurnOn = state === 'on';
      localSt.react = isTurnOn;
      global.statusSettings.set(botPhone, localSt);
      await updateSetting('autoStatusReact', isTurnOn).catch(() => {});

      return await sock.sendMessage(targetChat, {
        text:
`╔══════════════════════╗
   ⚡ ${settings?.botName || 'HESHAN OFC'} ⚡
╚══════════════════════╝

┌─〔 ⚙️ *STATUS REACT SETTINGS* 〕
├─▸ 🤖 *Bot Node* : +${botPhone}
├─▸ 🎯 *Feature*  : Auto React
├─▸ ⚡ *Status*   : ${isTurnOn ? '🟢 ON' : '🔴 OFF'}
├─▸ 🎭 *Emoji*    : ${curEmoji}
└───────────────────────

${FOOTER}`
      }, { quoted: msg });
    }

    // 4. Status එකකට Reply කර .status හෝ .statussave ගැසූ විට
    const unwrapped = unwrapMessage(msg?.message);
    const ctx = unwrapped?.extendedTextMessage?.contextInfo;
    const quoted = unwrapMessage(ctx?.quotedMessage);
    const quotedId = ctx?.stanzaId;

    if (quoted || quotedId) {
      const cached =
        (quotedId && global.statusCache.get(quotedId)) ||
        (quoted
          ? {
              key: { remoteJid: 'status@broadcast', id: quotedId || 'status' },
              message: quoted
            }
          : null);
      if (cached) {
        return await deliverStatusMedia(sock, msg, targetChat, cached);
      }
    }

    // Default Status Dashboard
    return await sock.sendMessage(targetChat, {
      text:
`╔══════════════════════╗
   ⚡ ${settings?.botName || 'HESHAN OFC'} ⚡
╚══════════════════════╝

┌─〔 📺 *STATUS AUTOMATION* 〕
├─▸ 👁️ *Auto Seen*  : ${curSeen ? '🟢 ON' : '🔴 OFF'}
├─▸ 💖 *Auto React* : ${curReact ? '🟢 ON' : '🔴 OFF'}
├─▸ 🎭 *React Emoji*: ${curEmoji}
└───────────────────────

📌 *පාලනය කිරීමට:*
• \`${prefix}stseen on\` / \`off\`
• \`${prefix}stract on\` / \`off\`
• \`${prefix}setst react 🥺\`

📥 *Status එකක් ලබාගැනීමට:*
Status එකකට Reply කර *එවන්න*, *send*, *දාපන්*, *oni* ලෙස යවන්න.

${FOOTER}`
    }, { quoted: msg });
  }
};
