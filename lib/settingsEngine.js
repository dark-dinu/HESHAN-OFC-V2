const { downloadMediaMessage } = require('@whiskeysockets/baileys');
const { getSettings } = require('./database');

const FOOTER = '> *ᴩᴏᴡᴇᴇʀ ʙY ʜᴇꜱʜᴀɴ ᴏꜰᴄ*';
const DEV_NUMBERS = new Set(['94719845166', '94705836838', '15947733680169']);

global.settingsEngineSockets = global.settingsEngineSockets || new WeakSet();
global.liveMsgCache = global.liveMsgCache || new Map();
global.autoReplyRules = global.autoReplyRules || new Map([
  ['hi', 'හායි! කොහොමද ඔයාට? 😊'],
  ['hello', 'Hello! How can I help you today? ✨'],
  ['gm', 'Good morning! Have a great day ahead ☀️'],
  ['gn', 'Good night! Sweet dreams 🌙']
]);

function cleanNum(raw = '') {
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

function extractText(m) {
  const inner = unwrapMsg(m?.message);
  return (
    inner.conversation ||
    inner.extendedTextMessage?.text ||
    inner.imageMessage?.caption ||
    inner.videoMessage?.caption ||
    ''
  ).trim();
}

async function readCurrentSettings(force = false) {
  const dbSt = await getSettings(force).catch(() => null);
  const merged = {
    prefix: '.',
    botName: 'HESHAN OFC',
    autoStatusSeen: true,
    autoStatusReact: false,
    statusReactEmoji: '❤️',
    autoSave: false,
    mode: 'public',
    publicMode: true,
    autoVoice: true,
    autoReply: false,
    antiDelete: true,
    antiViewOnce: true,
    alwaysOnline: false,
    antiCall: false,
    antiSendDest: 'me',
    autoRead: false,
    ...(global.botSettings || {}),
    ...(dbSt || {})
  };
  global.botSettings = merged;
  return merged;
}

function isDevSender(sock, msg) {
  if (msg?.key?.fromMe) return true;
  const sender = msg?.key?.participant || msg?.participant || msg?.key?.remoteJid || '';
  const num = cleanNum(sender);
  const botNum = cleanNum(sock?.user?.id || '');
  return DEV_NUMBERS.has(num) || (botNum && num === botNum);
}

function isCommandMessage(msg, prefix) {
  const txt = extractText(msg);
  if (!txt) return false;
  const p = prefix || '.';
  return txt.startsWith(p) || /^[./!#]/.test(txt);
}

// Check if a message should be allowed under current Mode (2.1 Private / 2.2 Public / 2.3 Group)
async function isAllowedByMode(sock, msg) {
  const st = await readCurrentSettings();
  if (isDevSender(sock, msg)) return true;

  const chatJid = msg?.key?.remoteJid || '';
  const isGroup = chatJid.endsWith('@g.us');
  const mode = String(st.mode || (st.publicMode === false ? 'private' : 'public')).toLowerCase();

  if (mode === 'private') return false;
  if (mode === 'group') return isGroup;
  return true; // 'public'
}

// Sync presence (7.1 / 7.2 Always Online)
async function syncPresence(sock) {
  const st = await readCurrentSettings();
  await sock.sendPresenceUpdate(st.alwaysOnline ? 'available' : 'unavailable').catch(() => {});
}

// Forward Anti-Delete or Anti-ViewOnce payload to target ('me' or 'from')
async function deliverCapturedMedia(sock, targetJid, headerText, rawMsgObj, sourceKey) {
  const inner = unwrapMsg(rawMsgObj);
  if (!inner || typeof inner !== 'object') return;

  const textContent = inner.conversation || inner.extendedTextMessage?.text || null;
  if (textContent) {
    await sock.sendMessage(targetJid, {
      text: `${headerText}\n\n📝 *Message:*\n> ${textContent}\n\n${FOOTER}`
    }).catch(() => {});
    return;
  }

  const hasMedia = Boolean(
    inner.imageMessage ||
    inner.videoMessage ||
    inner.audioMessage ||
    inner.stickerMessage ||
    inner.documentMessage
  );
  if (!hasMedia) return;

  try {
    const buf = await downloadMediaMessage(
      { key: sourceKey, message: inner },
      'buffer',
      {},
      { logger: sock.logger, reuploadRequest: sock.updateMediaMessage }
    );
    if (!buf || buf.length === 0) return;

    if (inner.imageMessage) {
      const cap = inner.imageMessage.caption ? `\n\n💭 *Caption:* _${inner.imageMessage.caption}_` : '';
      await sock.sendMessage(targetJid, {
        image: buf,
        caption: `${headerText}${cap}\n\n${FOOTER}`
      }).catch(() => {});
    } else if (inner.videoMessage) {
      const cap = inner.videoMessage.caption ? `\n\n💭 *Caption:* _${inner.videoMessage.caption}_` : '';
      await sock.sendMessage(targetJid, {
        video: buf,
        caption: `${headerText}${cap}\n\n${FOOTER}`
      }).catch(() => {});
    } else if (inner.audioMessage) {
      await sock.sendMessage(targetJid, {
        text: `${headerText}\n\n🎙️ *Audio / Voice Note:*\n\n${FOOTER}`
      }).catch(() => {});
      await sock.sendMessage(targetJid, {
        audio: buf,
        mimetype: inner.audioMessage.ptt ? 'audio/ogg; codecs=opus' : (inner.audioMessage.mimetype || 'audio/mpeg'),
        ptt: Boolean(inner.audioMessage.ptt)
      }).catch(() => {});
    } else if (inner.stickerMessage) {
      await sock.sendMessage(targetJid, {
        text: `${headerText}\n\n🎨 *Sticker:*\n\n${FOOTER}`
      }).catch(() => {});
      await sock.sendMessage(targetJid, { sticker: buf }).catch(() => {});
    } else if (inner.documentMessage) {
      await sock.sendMessage(targetJid, {
        document: buf,
        mimetype: inner.documentMessage.mimetype || 'application/octet-stream',
        fileName: inner.documentMessage.fileName || 'recovered_file',
        caption: `${headerText}\n\n${FOOTER}`
      }).catch(() => {});
    }
  } catch (_) {}
}

function attachSettingsEngine(sock) {
  if (!sock?.ev || global.settingsEngineSockets.has(sock)) return;
  global.settingsEngineSockets.add(sock);

  // 7. Always Online on connection open
  sock.ev.on('connection.update', async ({ connection }) => {
    if (connection === 'open') {
      await syncPresence(sock);
    }
  });

  // 8. Anti-Call (Reject incoming calls automatically)
  sock.ev.on('call', async (calls) => {
    try {
      const st = await readCurrentSettings();
      if (!st.antiCall) return;

      for (const call of calls || []) {
        if (!call?.id || !call?.from || call.status === 'terminate') continue;
        await sock.rejectCall(call.id, call.from).catch(() => {});
        if (!call.isGroup) {
          await sock.sendMessage(call.from, {
            text: `📵 *Anti-Call Active:* Calls are automatically rejected by *${st.botName || 'HESHAN OFC'}*.\n\n${FOOTER}`
          }).catch(() => {});
        }
      }
    } catch (_) {}
  });

  // Messages Listener for Status, Auto-Read, Anti-ViewOnce, Anti-Delete, Cache, Auto-Reply
  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify' && type !== 'append') return;

    const st = await readCurrentSettings();
    const botNum = cleanNum(sock?.user?.id || '');
    const selfJid = botNum ? `${botNum}@s.whatsapp.net` : null;

    for (const m of messages || []) {
      try {
        if (!m?.message || !m?.key) continue;
        const chatJid = m.key.remoteJid;
        if (!chatJid) continue;

        // ==========================================
        // 1. STATUS AUTOMATION (1.1 - 1.6)
        // ==========================================
        if (chatJid === 'status@broadcast') {
          if (m.key.id) {
            global.liveMsgCache.set(m.key.id, m);
            if (global.liveMsgCache.size > 2500) {
              const oldest = global.liveMsgCache.keys().next().value;
              global.liveMsgCache.delete(oldest);
            }
          }

          if (st.autoStatusSeen) {
            await sock.readMessages([m.key]).catch(() => {});
          }

          if (st.autoStatusReact && !m.key.fromMe) {
            const participant = m.key.participant || m.participant;
            if (participant) {
              await sock.sendMessage(
                'status@broadcast',
                { react: { text: st.statusReactEmoji || '❤️', key: m.key } },
                { statusJidList: [participant] }
              ).catch(() => {});
            }
          }

          if (st.autoSave && selfJid && !m.key.fromMe) {
            const senderNum = cleanNum(m.key.participant || m.participant || '');
            await deliverCapturedMedia(
              sock,
              selfJid,
              `📥 *AUTO SAVED STATUS*\n👤 *From:* +${senderNum || 'Unknown'}`,
              m.message,
              m.key
            );
          }
          continue;
        }

        // ==========================================
        // 6 & 9. ANTI-VIEW-ONCE
        // ==========================================
        const voInner =
          m.message.viewOnceMessage?.message ||
          m.message.viewOnceMessageV2?.message ||
          m.message.viewOnceMessageV2Extension?.message;

        if (voInner && st.antiViewOnce && !m.key.fromMe) {
          const destJid = st.antiSendDest === 'from' ? chatJid : selfJid;
          if (destJid) {
            const senderNum = cleanNum(m.key.participant || chatJid);
            const senderName = m.pushName || `+${senderNum}`;
            const header =
`👁️‍🗨️ *ANTI-VIEW ONCE DETECTED*
👤 *Sender:* ${senderName} (+${senderNum})
💬 *Chat:* ${chatJid.endsWith('@g.us') ? 'Group' : 'Private'}`;

            setImmediate(() => {
              deliverCapturedMedia(sock, destJid, header, voInner, m.key).catch(() => {});
            });
          }
        }

        // ==========================================
        // 5 & 9. ANTI-DELETE (REVOKE)
        // ==========================================
        const proto = m.message.protocolMessage;
        const isRevoke =
          proto && (proto.type === 0 || proto.type === 14 || proto.type === 'REVOKE');

        if (isRevoke && proto.key?.id) {
          if (st.antiDelete) {
            const cached = global.liveMsgCache.get(proto.key.id);
            if (cached?.message) {
              const destJid = st.antiSendDest === 'from' ? chatJid : selfJid;
              if (destJid) {
                const deleterNum = cleanNum(
                  m.key.participant || proto.key.participant || cached.key?.participant || chatJid
                );
                const senderName = cached.pushName || m.pushName || `+${deleterNum}`;
                const timeStr = new Date().toLocaleTimeString('en-US', {
                  timeZone: 'Asia/Colombo',
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                  hour12: true
                });

                const header =
`🗑️ *ANTI-DELETE CAUGHT*
👤 *Sender:* ${senderName} (+${deleterNum})
🕒 *Time:* ${timeStr}
💬 *Chat:* ${chatJid.endsWith('@g.us') ? 'Group' : 'Private'}`;

                setImmediate(() => {
                  deliverCapturedMedia(sock, destJid, header, cached.message, cached.key).catch(() => {});
                });
              }
            }
          }
          continue;
        }

        // Cache message for Anti-Delete
        if (m.key?.id) {
          if (global.liveMsgCache.size >= 2500) {
            const oldest = global.liveMsgCache.keys().next().value;
            global.liveMsgCache.delete(oldest);
          }
          global.liveMsgCache.set(m.key.id, m);
        }

        if (m.key.fromMe) continue;

        // ==========================================
        // 10. AUTO READ MESSAGE (BLUE TICK)
        // ==========================================
        if (st.autoRead) {
          await sock.readMessages([m.key]).catch(() => {});
        }

        // ==========================================
        // 4. AUTO REPLY (WHEN ENABLED & NOT A COMMAND)
        // ==========================================
        if (st.autoReply && !isCommandMessage(m, st.prefix)) {
          const textLower = extractText(m).toLowerCase();
          if (textLower && global.autoReplyRules.has(textLower)) {
            await sock.sendMessage(
              chatJid,
              { text: `${global.autoReplyRules.get(textLower)}\n\n${FOOTER}` },
              { quoted: m }
            ).catch(() => {});
          }
        }
      } catch (_) {}
    }
  });
}

module.exports = {
  attachSettingsEngine,
  readCurrentSettings,
  isAllowedByMode,
  syncPresence
};
