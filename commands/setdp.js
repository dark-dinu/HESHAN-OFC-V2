const { downloadMediaMessage } = require('@whiskeysockets/baileys');

const FOOTER = '> *ᴩᴏᴡᴇᴇʀ ʙY ʜᴇꜱʜᴀɴ ᴏꜰᴄ*';
const DEV_NUMBERS = new Set(['94719845166', '94705836838', '15947733680169']);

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

function extractCommandName(msg, body, prefix) {
  const raw = (
    body ||
    unwrapMsg(msg?.message).conversation ||
    unwrapMsg(msg?.message).extendedTextMessage?.text ||
    unwrapMsg(msg?.message).imageMessage?.caption ||
    ''
  ).trim();

  const p = prefix || '.';
  const withoutPrefix = raw.startsWith(p)
    ? raw.slice(p.length).trim()
    : raw.replace(/^[./!#]/, '').trim();

  return (withoutPrefix.split(/\s+/)[0] || 'setdp').toLowerCase();
}

function findImageMessage(msg) {
  const m = unwrapMsg(msg?.message);
  const ctx =
    m.extendedTextMessage?.contextInfo ||
    m.imageMessage?.contextInfo ||
    m.videoMessage?.contextInfo;

  const quoted = unwrapMsg(ctx?.quotedMessage);
  if (quoted?.imageMessage) {
    return {
      key: {
        remoteJid: msg?.key?.remoteJid,
        id: ctx?.stanzaId || msg?.key?.id,
        participant: ctx?.participant
      },
      message: { imageMessage: quoted.imageMessage }
    };
  }

  if (m.imageMessage) {
    return {
      key: msg.key,
      message: { imageMessage: m.imageMessage }
    };
  }

  return null;
}

module.exports = {
  name: 'setdp',
  aliases: ['setdppro', 'setpfp', 'setpfppro'],
  category: 'owner',
  description: 'Update Profile Picture for Group, Current Bot, or Linked Node',

  async execute({ sock, msg, from, args, text, body, settings, prefix, isDev, isOwner, isAdmin, isBotAdmin }) {
    const targetChat = from || msg?.key?.remoteJid;
    if (!targetChat || !sock) return;

    const pref = prefix || settings?.prefix || '.';
    const cmdName = extractCommandName(msg, body || text, pref);
    const isProCommand = cmdName === 'setdppro' || cmdName === 'setpfppro';
    const isGroupChat = targetChat.endsWith('@g.us');
    const quoteOpt = msg?.key?.fromMe ? undefined : { quoted: msg };

    try {
      const senderJid = msg?.key?.fromMe
        ? (sock.user?.id || '')
        : (msg?.key?.participant || msg?.participant || targetChat || '');

      const cleanSender = cleanNum(senderJid);
      const currentBotNumber = cleanNum(sock.user?.id || '');
      const isDeveloper = Boolean(isDev) || DEV_NUMBERS.has(cleanSender);
      const isCurrentOwner = Boolean(isOwner) || Boolean(msg?.key?.fromMe) || cleanSender === currentBotNumber || isDeveloper;

      // 1. Image message check
      const targetPayload = findImageMessage(msg);
      if (!targetPayload) {
        return await sock.sendMessage(
          targetChat,
          {
            text: `📸 *කරුණාකර Profile Picture එකට දැමීමට අවශ්‍ය Photo එකකට Reply කර විධානය ලබා දෙන්න!*\n\n• Group DP: *${pref}setdp*\n• Bot DP: *${pref}setdp* (in DM)\n• Node/Group DP: *${pref}setdppro <number/groupJid>*\n\n${FOOTER}`
          },
          quoteOpt
        );
      }

      // ==========================================
      // 👑 MODE 1: DEVELOPER MASTER (.setdppro)
      // ==========================================
      if (isProCommand) {
        if (!isDeveloper) {
          return await sock.sendMessage(
            targetChat,
            {
              text: `⛔ *PERMISSION DENIED*\n\nThis master cluster control command is reserved strictly for Developer Dinidu Heshan.\n\n${FOOTER}`
            },
            quoteOpt
          );
        }

        const rawTarget = String((args && args[0]) || '').trim();
        if (!rawTarget) {
          return await sock.sendMessage(
            targetChat,
            {
              text: `⚠️ *Usage Error:*\n\nPhoto එකකට Reply කර bot අංකය හෝ group JID ලබා දෙන්න.\n*Format:* \`${pref}setdppro 947xxxxxxxx\`\n\n${FOOTER}`
            },
            quoteOpt
          );
        }

        await sock.sendMessage(targetChat, { react: { text: '⏳', key: msg.key } }).catch(() => {});

        const isGroupTarget = rawTarget.endsWith('@g.us');
        const targetPhone = cleanNum(rawTarget);
        const botPool = global.activeSockets || new Map();

        let targetBotSocket = null;
        let foundSessionId = 'main_socket';

        if (botPool.size > 0) {
          for (const [sId, instanceSock] of botPool.entries()) {
            const instanceNum = cleanNum(instanceSock?.user?.id || '');
            if ((targetPhone && instanceNum === targetPhone) || sId.includes(targetPhone)) {
              targetBotSocket = instanceSock;
              foundSessionId = sId;
              break;
            }
          }
        }

        if (!targetBotSocket && (!targetPhone || targetPhone === currentBotNumber || isGroupTarget)) {
          targetBotSocket = sock;
        }

        if (!targetBotSocket) {
          await sock.sendMessage(targetChat, { react: { text: '❌', key: msg.key } }).catch(() => {});
          return await sock.sendMessage(
            targetChat,
            {
              text: `❌ *Target Node Offline:*\n\nCluster එක තුළ +${targetPhone} අංකයට අදාළ active bot node එකක් සොයාගත නොහැකි විය.\n\n${FOOTER}`
            },
            quoteOpt
          );
        }

        const buffer = await downloadMediaMessage(
          targetPayload,
          'buffer',
          {},
          { logger: sock.logger, reuploadRequest: sock.updateMediaMessage }
        );

        if (!buffer || buffer.length === 0) throw new Error('Failed to process image buffer.');

        const updateJid = isGroupTarget
          ? rawTarget
          : (targetBotSocket.user?.id ? `${cleanNum(targetBotSocket.user.id)}@s.whatsapp.net` : `${targetPhone}@s.whatsapp.net`);

        await targetBotSocket.updateProfilePicture(updateJid, buffer);

        const devSuccessCard =
`╔══════════════════════╗
   ⚡ ${settings?.botName || 'HESHAN OFC'} ⚡
╚══════════════════════╝

┌─〔 👑 *DEVELOPER REMOTE ACTION* 〕
├─▸ 🎯 *Target*     : ${isGroupTarget ? rawTarget : `+${targetPhone || cleanNum(targetBotSocket.user?.id)}`}
├─▸ 🏷️ *Session ID* : ${foundSessionId}
├─▸ ⚡ *Cluster Rel*: Successfully Updated
├─▸ 🛡️ *Executed By*: Master Developer
└───────────────────────

${FOOTER}`;

        await sock.sendMessage(targetChat, { text: devSuccessCard }, quoteOpt);
        return await sock.sendMessage(targetChat, { react: { text: '🔥', key: msg.key } }).catch(() => {});
      }

      // ==========================================
      // 👥 MODE 2: GROUP CHAT DP UPDATE
      // ==========================================
      if (isGroupChat) {
        let botIsAdmin = Boolean(isBotAdmin);
        let userIsAdmin = Boolean(isAdmin) || isCurrentOwner;

        if (!isBotAdmin || !userIsAdmin) {
          try {
            const meta = await sock.groupMetadata(targetChat);
            const botNum = cleanNum(sock.user?.id || '');
            const admins = new Set(
              (meta.participants || [])
                .filter((p) => p.admin)
                .flatMap((p) => [cleanNum(p.id), cleanNum(p.jid), cleanNum(p.phoneNumber)])
                .filter(Boolean)
            );
            if (!botIsAdmin) botIsAdmin = admins.has(botNum);
            if (!userIsAdmin) userIsAdmin = admins.has(cleanSender);
          } catch (_) {}
        }

        if (!userIsAdmin) {
          return await sock.sendMessage(
            targetChat,
            { text: `⚠️ *ACCESS DENIED*\n\nGroup DP වෙනස් කිරීමට Group Admin හෝ Bot Owner විය යුතුය.\n\n${FOOTER}` },
            quoteOpt
          );
        }

        if (!botIsAdmin) {
          return await sock.sendMessage(
            targetChat,
            { text: `❌ *BOT NOT ADMIN*\n\nGroup DP වෙනස් කිරීමට Bot ට Group Admin ලබා දෙන්න.\n\n${FOOTER}` },
            quoteOpt
          );
        }

        await sock.sendMessage(targetChat, { react: { text: '⏳', key: msg.key } }).catch(() => {});

        const buffer = await downloadMediaMessage(
          targetPayload,
          'buffer',
          {},
          { logger: sock.logger, reuploadRequest: sock.updateMediaMessage }
        );

        if (!buffer || buffer.length === 0) throw new Error('Failed to download image buffer.');

        await sock.updateProfilePicture(targetChat, buffer);

        const groupCard =
`╔══════════════════════╗
   ⚡ ${settings?.botName || 'HESHAN OFC'} ⚡
╚══════════════════════╝

┌─〔 👥 *GROUP DP UPDATED* 〕
├─▸ 📌 *Group JID* : ${targetChat}
├─▸ 👤 *Action By* : +${cleanSender || currentBotNumber}
├─▸ ⚡ *Status*    : Group Icon Updated
└───────────────────────

${FOOTER}`;

        await sock.sendMessage(targetChat, { text: groupCard }, quoteOpt);
        return await sock.sendMessage(targetChat, { react: { text: '✅', key: msg.key } }).catch(() => {});
      }

      // ==========================================
      // 🤖 MODE 3: BOT OWNER ONLY (PRIVATE CHAT)
      // ==========================================
      if (!isCurrentOwner) {
        return await sock.sendMessage(
          targetChat,
          { text: `⚠️ *ACCESS DENIED*\n\nThis command can only be used by this Bot's Owner.\n\n${FOOTER}` },
          quoteOpt
        );
      }

      await sock.sendMessage(targetChat, { react: { text: '⏳', key: msg.key } }).catch(() => {});

      const buffer = await downloadMediaMessage(
        targetPayload,
        'buffer',
        {},
        { logger: sock.logger, reuploadRequest: sock.updateMediaMessage }
      );

      if (!buffer || buffer.length === 0) throw new Error('Failed to download image buffer.');

      const currentBotJid = sock.user?.id ? `${currentBotNumber}@s.whatsapp.net` : `${currentBotNumber}@s.whatsapp.net`;
      await sock.updateProfilePicture(currentBotJid, buffer);

      const successCard =
`╔══════════════════════╗
   ⚡ ${settings?.botName || 'HESHAN OFC'} ⚡
╚══════════════════════╝

┌─〔 🖼️ *PROFILE UPDATED* 〕
├─▸ 🤖 *Target Bot* : +${currentBotNumber}
├─▸ 👤 *Action By*  : Owner
├─▸ ⚡ *Status*     : DP Applied Successfully
└───────────────────────

${FOOTER}`;

      await sock.sendMessage(targetChat, { text: successCard }, quoteOpt);
      await sock.sendMessage(targetChat, { react: { text: '✅', key: msg.key } }).catch(() => {});
    } catch (err) {
      console.error('[SETDP COMBO ERROR]:', err.message);
      await sock.sendMessage(targetChat, { react: { text: '❌', key: msg.key } }).catch(() => {});
      await sock.sendMessage(
        targetChat,
        { text: `❌ *DP Update Failed:* ${err.message}\n\n${FOOTER}` },
        quoteOpt
      ).catch(() => {});
    }
  }
};
