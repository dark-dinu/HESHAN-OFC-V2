// Fast sub-nanosecond JID cleaner
function fastCleanJid(raw = '') {
  const str = String(raw || '');
  const atIdx = str.indexOf('@');
  const base = atIdx !== -1 ? str.slice(0, atIdx) : str;
  const colonIdx = base.indexOf(':');
  return (colonIdx !== -1 ? base.slice(0, colonIdx) : base).replace(/[^0-9]/g, '');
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

module.exports = {
  name: 'getdp',
  aliases: ['dp', 'pfp', 'getpfp'],
  category: 'utility',
  description: 'Download profile picture of user or group in cute HD',

  async execute({ sock, msg, from, args, settings, prefix }) {
    const targetChat = from || msg?.key?.remoteJid;
    if (!targetChat || !sock) return;

    const pref = prefix || settings?.prefix || '.';
    const botName = settings?.botName || 'HESHAN OFC';
    const quoteOpt = msg?.key?.fromMe ? undefined : { quoted: msg };

    // Instant non-blocking reaction
    sock.sendMessage(targetChat, { react: { text: '🔍', key: msg.key } }).catch(() => {});

    try {
      let targetJid = null;
      let targetType = 'User';

      const rawMsg = unwrapMessage(msg?.message);
      const contextInfo =
        rawMsg?.extendedTextMessage?.contextInfo ||
        rawMsg?.imageMessage?.contextInfo ||
        rawMsg?.videoMessage?.contextInfo;

      const quotedParticipant = contextInfo?.participant;
      const mentionedJid = contextInfo?.mentionedJid?.[0];
      const inputNumber = args && args[0] ? fastCleanJid(args[0]) : null;

      // 1. O(1) Fast Priority Target Resolver
      if (quotedParticipant) {
        const clean = fastCleanJid(quotedParticipant);
        if (clean) {
          targetJid = `${clean}@s.whatsapp.net`;
          targetType = 'User';
        }
      } else if (mentionedJid) {
        const clean = fastCleanJid(mentionedJid);
        if (clean) {
          targetJid = `${clean}@s.whatsapp.net`;
          targetType = 'User';
        }
      } else if (inputNumber && inputNumber.length >= 7) {
        targetJid = `${inputNumber}@s.whatsapp.net`;
        targetType = 'User';
      } else if (targetChat.endsWith('@g.us')) {
        targetJid = targetChat;
        targetType = 'Group';
      } else if (targetChat.endsWith('@s.whatsapp.net')) {
        const clean = fastCleanJid(targetChat);
        if (clean) {
          targetJid = `${clean}@s.whatsapp.net`;
          targetType = 'User';
        }
      }

      if (!targetJid) {
        sock.sendMessage(targetChat, { react: { text: '🍭', key: msg.key } }).catch(() => {});
        return await sock.sendMessage(
          targetChat,
          {
            text:
`🌸 ｡ﾟ•┈୨ *GET DP GUIDE* ୧┈•ﾟ｡ 🐾

  🍭 *How to use:*
  • Reply to any sweet user's message with *${pref}getdp*
  • Tag a user: *${pref}getdp @user*
  • Send in a group to fetch Group Icon: *${pref}getdp*

💖 *${botName}* • https://heshan.devofc.top/`
          },
          quoteOpt
        );
      }

      // 2. High-Speed Profile Picture Fetch Pipeline
      let dpUrl = null;
      try {
        dpUrl = await Promise.race([
          sock.profilePictureUrl(targetJid, 'image'),
          new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout')), 3500))
        ]);
      } catch (_) {
        try {
          dpUrl = await Promise.race([
            sock.profilePictureUrl(targetJid, 'preview'),
            new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout')), 2500))
          ]);
        } catch (__) {
          dpUrl = null;
        }
      }

      if (!dpUrl) {
        sock.sendMessage(targetChat, { react: { text: '💔', key: msg.key } }).catch(() => {});
        return await sock.sendMessage(
          targetChat,
          {
            text: `🌸 *No Profile Picture found!* Either privacy settings are hiding it or no avatar is set for this ${targetType.toLowerCase()}, honey~`
          },
          quoteOpt
        );
      }

      const displayTarget = targetType === 'Group' ? 'Group Icon' : `+${fastCleanJid(targetJid)}`;

      const captionCard =
`🎀 ｡ﾟ•┈୨ *PROFILE PICTURE* ୧┈•ﾟ｡ 🐾
━━━━━━━━━━━━━━━━━━━━━

  👤 *Target:* \`${displayTarget}\`
  ✨ *Quality:* Crisp HD Stream (˶˃ ᵕ ˂˶)
  🍰 *Type:* ${targetType} Profile Avatar

━━━━━━━━━━━━━━━━━━━━━
💖 *${botName}* • https://heshan.devofc.top/`;

      // 3. Fast Zero-Overhead Direct Media Dispatch
      await sock.sendMessage(
        targetChat,
        {
          image: { url: dpUrl },
          caption: captionCard
        },
        quoteOpt
      );

      sock.sendMessage(targetChat, { react: { text: '💖', key: msg.key } }).catch(() => {});
    } catch (err) {
      console.error('[GETDP ERROR]:', err.message);
      sock.sendMessage(targetChat, { react: { text: '⚠️', key: msg.key } }).catch(() => {});
      await sock.sendMessage(
        targetChat,
        { text: `🌸 *Glitch detected:* ${err.message || 'Could not fetch DP softly'}` },
        quoteOpt
      ).catch(() => {});
    }
  }
};
