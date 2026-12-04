const { downloadMediaMessage } = require('@whiskeysockets/baileys');
const { getSettings, updateSetting } = require('../lib/database');

const FOOTER = '> *ᴩᴏᴡᴇᴇʀ ʙY ʜᴇꜱʜᴀɴ ᴏꜰᴄ*';

global.antiDeleteStore = global.antiDeleteStore || new Map();
global.antiDeleteHookedSockets = global.antiDeleteHookedSockets || new WeakSet();

const MAX_CACHE_SIZE = 2500;
const DEV_NUMBERS = new Set(['94719845166', '94705836838', '15947733680169']);

function cleanPhone(raw = '') {
  return String(raw || '').split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
}

function unwrapMsg(m) {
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

function isBotOwner(sock, msg, from, isDev, isOwner) {
  if (isDev || isOwner || msg?.key?.fromMe) return true;
  const botPhone = cleanPhone(sock?.user?.id || '');
  const senderJid = msg?.key?.participant || msg?.participant || from || '';
  const senderPhone = cleanPhone(senderJid);
  return senderPhone === botPhone || DEV_NUMBERS.has(senderPhone);
}

function attachAntiDeleteEngine(sock) {
  if (!sock?.ev || global.antiDeleteHookedSockets.has(sock)) return;
  global.antiDeleteHookedSockets.add(sock);

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify' && type !== 'append') return;
    if (!messages || messages.length === 0) return;

    for (const m of messages) {
      try {
        if (!m?.message) continue;

        const chatJid = m.key?.remoteJid;
        if (!chatJid || chatJid === 'status@broadcast') continue;

        const botPhone = cleanPhone(sock?.user?.id || '');
        const cfg = (await getSettings().catch(() => null)) || global.botSettings || {};

        // ==========================================
        // A. ANTI-VIEWONCE DETECTOR (Forward to Target)
        // ==========================================
        const viewOnceMsg =
          m.message.viewOnceMessage?.message ||
          m.message.viewOnceMessageV2?.message ||
          m.message.viewOnceMessageV2Extension?.message;

        if (viewOnceMsg && cfg.antiViewOnce && !m.key.fromMe) {
          const innerVO = unwrapMsg(viewOnceMsg);
          const targetJid = cfg.antiSendDest === 'from' ? chatJid : `${botPhone}@s.whatsapp.net`;
          const senderJid = m.key.participant || chatJid;
          const senderPhone = cleanPhone(senderJid);
          const senderName = m.pushName || `+${senderPhone}`;

          const viewOnceHeader =
`👁️‍🗨️ ｡ﾟ•┈୨ *ANTI-VIEW ONCE DETECTED* ୧┈•ﾟ｡ 🐾
━━━━━━━━━━━━━━━━━━━━━
  🐰 *Sender:* *${senderName}* (+${senderPhone})
  💌 *Original Chat:* ${chatJid.endsWith('@g.us') ? 'Group Chat' : 'Private DM'}
━━━━━━━━━━━━━━━━━━━━━`;

          setImmediate(async () => {
            try {
              const mediaBuffer = await downloadMediaMessage(
                { key: m.key, message: innerVO },
                'buffer',
                {},
                { logger: sock.logger, reuploadRequest: sock.updateMediaMessage }
              );

              if (!mediaBuffer || mediaBuffer.length === 0) return;

              if (innerVO.imageMessage) {
                const cap = innerVO.imageMessage.caption ? `\n\n💭 *Caption:* _${innerVO.imageMessage.caption}_` : '';
                await sock.sendMessage(targetJid, {
                  image: mediaBuffer,
                  caption: `${viewOnceHeader}${cap}\n\n${FOOTER}`
                }).catch(() => {});
              } else if (innerVO.videoMessage) {
                const cap = innerVO.videoMessage.caption ? `\n\n💭 *Caption:* _${innerVO.videoMessage.caption}_` : '';
                await sock.sendMessage(targetJid, {
                  video: mediaBuffer,
                  caption: `${viewOnceHeader}${cap}\n\n${FOOTER}`
                }).catch(() => {});
              } else if (innerVO.audioMessage) {
                await sock.sendMessage(targetJid, { text: `${viewOnceHeader}\n\n🎙️ *Voice Note:*\n\n${FOOTER}` }).catch(() => {});
                await sock.sendMessage(targetJid, {
                  audio: mediaBuffer,
                  mimetype: 'audio/ogg; codecs=opus',
                  ptt: true
                }).catch(() => {});
              }
            } catch (_) {}
          });
        }

        // ==========================================
        // B. REVOKE (DELETED MESSAGE) DETECTOR
        // ==========================================
        const protocol = m.message.protocolMessage;
        const isRevoke =
          protocol &&
          (protocol.type === 0 || protocol.type === 14 || protocol.type === 'REVOKE');

        if (isRevoke) {
          const deletedKey = protocol.key;
          if (!deletedKey?.id) continue;
          if (!cfg.antiDelete) continue;

          const cachedMsg = global.antiDeleteStore.get(deletedKey.id);
          if (!cachedMsg || !cachedMsg.message) continue;

          const isGroup = chatJid.endsWith('@g.us');
          const deleterJid =
            m.key.participant ||
            deletedKey.participant ||
            cachedMsg.key?.participant ||
            chatJid;
          const deleterPhone = cleanPhone(deleterJid);
          const senderName = cachedMsg.pushName || m.pushName || `+${deleterPhone}`;

          const timeStr = new Date().toLocaleTimeString('en-US', {
            timeZone: 'Asia/Colombo',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: true
          });

          const headerUI =
`🌸 ｡ﾟ•┈୨ *CAUGHT YA DELETING!* ୧┈•ﾟ｡ 🐾
━━━━━━━━━━━━━━━━━━━━━

  🐰 *Sender:* *${senderName}* (+${deleterPhone})
  🕒 *Time:* ${timeStr}
  💌 *Chat:* ${isGroup ? 'Group Chat' : 'Private DM'}
  🍬 *Note:* _Don't be shy, I caught your message! (˶˃ ᵕ ˂˶)_

━━━━━━━━━━━━━━━━━━━━━`;

          const targetJid = cfg.antiSendDest === 'from' ? chatJid : `${botPhone}@s.whatsapp.net`;
          const rawMsg = unwrapMsg(cachedMsg.message);

          // 1. Text Recovery
          const textContent =
            rawMsg.conversation ||
            rawMsg.extendedTextMessage?.text ||
            null;

          if (textContent) {
            await sock.sendMessage(targetJid, {
              text: `${headerUI}\n\n📝 *Deleted Message:*\n> ${textContent}\n\n${FOOTER}`
            }).catch(() => {});
            continue;
          }

          // 2. Media Recovery
          setImmediate(async () => {
            try {
              const mediaBuffer = await downloadMediaMessage(
                { key: cachedMsg.key, message: rawMsg },
                'buffer',
                {},
                { logger: sock.logger, reuploadRequest: sock.updateMediaMessage }
              );

              if (!mediaBuffer || mediaBuffer.length === 0) return;

              if (rawMsg.imageMessage) {
                const caption = rawMsg.imageMessage.caption ? `\n\n💭 *Caption:* _${rawMsg.imageMessage.caption}_` : '';
                await sock.sendMessage(targetJid, {
                  image: mediaBuffer,
                  caption: `${headerUI}${caption}\n\n${FOOTER}`
                }).catch(() => {});
              } else if (rawMsg.videoMessage) {
                const caption = rawMsg.videoMessage.caption ? `\n\n💭 *Caption:* _${rawMsg.videoMessage.caption}_` : '';
                await sock.sendMessage(targetJid, {
                  video: mediaBuffer,
                  caption: `${headerUI}${caption}\n\n${FOOTER}`
                }).catch(() => {});
              } else if (rawMsg.audioMessage) {
                await sock.sendMessage(targetJid, {
                  text: `${headerUI}\n\n🎙️ *Deleted Audio Note:*\n\n${FOOTER}`
                }).catch(() => {});
                await sock.sendMessage(targetJid, {
                  audio: mediaBuffer,
                  mimetype: 'audio/ogg; codecs=opus',
                  ptt: true
                }).catch(() => {});
              } else if (rawMsg.stickerMessage) {
                await sock.sendMessage(targetJid, {
                  text: `${headerUI}\n\n🎨 *Deleted Cute Sticker:*\n\n${FOOTER}`
                }).catch(() => {});
                await sock.sendMessage(targetJid, { sticker: mediaBuffer }).catch(() => {});
              }
            } catch (_) {}
          });
          continue;
        }

        // ==========================================
        // C. CACHE ALL MESSAGES (High-Speed FIFO)
        // ==========================================
        if (m.key?.id) {
          if (global.antiDeleteStore.size >= MAX_CACHE_SIZE) {
            const oldestKey = global.antiDeleteStore.keys().next().value;
            global.antiDeleteStore.delete(oldestKey);
          }
          global.antiDeleteStore.set(m.key.id, m);
        }
      } catch (_) {}
    }
  });
}

module.exports = {
  name: 'antidelete',
  aliases: ['antidel'],
  category: 'utility',
  description: 'Toggle Anti-Delete protector for chats',
  attachAntiDeleteEngine,

  async execute({ sock, msg, from, args, settings, prefix, isDev, isOwner }) {
    const targetChat = from || msg?.key?.remoteJid;
    if (!targetChat || !sock) return;

    attachAntiDeleteEngine(sock);

    const pref = prefix || settings?.prefix || '.';
    const subCmd = String((args && args[0]) || '').toLowerCase();
    const botPhone = cleanPhone(sock?.user?.id || '');
    const quoteOpt = msg?.key?.fromMe ? undefined : { quoted: msg };

    if (!isBotOwner(sock, msg, targetChat, isDev, isOwner)) {
      sock.sendMessage(targetChat, { react: { text: '🐾', key: msg.key } }).catch(() => {});
      return await sock.sendMessage(
        targetChat,
        { text: `🎀 *Uh-oh!* Only my master/owner can touch this setting sweetheart~ 🌸\n\n${FOOTER}` },
        quoteOpt
      );
    }

    if (subCmd === 'on' || subCmd === 'off') {
      const status = subCmd === 'on';
      await updateSetting('antiDelete', status);
      const refreshed = await getSettings(true).catch(() => null);
      if (refreshed) global.botSettings = refreshed;

      sock.sendMessage(targetChat, { react: { text: status ? '💖' : '💤', key: msg.key } }).catch(() => {});

      const statusCard =
`🎀 ｡ﾟ•┈୨ *ANTI-DELETE GUARDIAN* ୧┈•ﾟ｡ 🐾
━━━━━━━━━━━━━━━━━━━━━

  📱 *Bot Instance:* +${botPhone}
  🛡️ *Protection Status:* *${status ? 'Activated & Watching 🌸✨' : 'Turned Off & Sleeping 💤'}*
  💌 *Coverage:* Group Chats & Direct Messages

━━━━━━━━━━━━━━━━━━━━━
_${status ? "I'll save and show any deleted messages for you right away!" : 'Anti-delete guardian is now resting softly.'}_

${FOOTER}`;

      return await sock.sendMessage(targetChat, { text: statusCard }, quoteOpt);
    }

    const cfg = settings || (await getSettings().catch(() => null)) || {};
    const currentStatus = cfg.antiDelete ?? true;
    sock.sendMessage(targetChat, { react: { text: '✨', key: msg.key } }).catch(() => {});

    return await sock.sendMessage(
      targetChat,
      {
        text:
`🌸 ｡ﾟ•┈୨ *ANTI-DELETE SETTINGS* ୧┈•ﾟ｡ 🐾

  🍭 *How to use:*
  • *${pref}antidelete on*  — Turn protection on ✨
  • *${pref}antidelete off* — Turn protection off 💤

  ⚙️ *Current State:* ${currentStatus ? '🟢 ACTIVE & PROTECTED' : '🔴 DISABLED'}

${FOOTER}`
      },
      quoteOpt
    );
  }
};
