const fs = require('fs');
const path = require('path');

// 👉 PUT YOUR CUSTOM MENU IMAGE URL HERE (optional)
const MENU_IMG_URL = 'https://files.catbox.moe/g9m3i1.png';

// Active Menu Reply Sessions (O(1) Hash Map)
global.menuTracker = global.menuTracker || new Map();
global.menuHookedSockets = global.menuHookedSockets || new WeakSet();

// 🔒 PERMANENT LOCKED OFFICIAL LOGO (Local -> Custom URL -> Default)
let lockedLogoMedia = null;

(function initLockedLogo() {
  if (MENU_IMG_URL && /^https?:\/\//i.test(MENU_IMG_URL)) {
    lockedLogoMedia = { url: MENU_IMG_URL };
    return;
  }

  const localCandidates = [
    path.join(process.cwd(), 'logo.jpg'),
    path.join(process.cwd(), 'logo.png'),
    path.join(process.cwd(), 'assets', 'logo.jpg'),
    path.join(process.cwd(), 'assets', 'logo.png')
  ];

  for (const p of localCandidates) {
    if (fs.existsSync(p)) {
      try {
        lockedLogoMedia = fs.readFileSync(p);
        return;
      } catch (_) {}
    }
  }

  lockedLogoMedia = { url: 'https://files.catbox.moe/k315x4.jpg' };
})();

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

function getChoiceText(rawMsg) {
  const m = unwrapMessage(rawMsg?.message);
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    m.buttonsResponseMessage?.selectedButtonId ||
    m.listResponseMessage?.singleSelectReply?.selectedRowId ||
    ''
  ).trim();
}

function getQuotedStanzaId(rawMsg) {
  const m = unwrapMessage(rawMsg?.message);
  return (
    m.extendedTextMessage?.contextInfo?.stanzaId ||
    m.imageMessage?.contextInfo?.stanzaId ||
    m.videoMessage?.contextInfo?.stanzaId ||
    m.audioMessage?.contextInfo?.stanzaId ||
    m.documentMessage?.contextInfo?.stanzaId ||
    null
  );
}

function buildCategoryText(choice, { p, bName, link }) {
  switch (choice) {
    case '1':
      return {
        reactIcon: '❄️',
        subText:
`🎀 ｡ﾟ•┈୨ *GENERAL & INFO* ୧┈•ﾟ｡ 🐾
━━━━━━━━━━━━━━━━━━━━━━

  🌸 *${p}ping*       ➔ Check bot response latency ✨
  🍰 *${p}menu*       ➔ Display aesthetic dashboard 📜
  💖 *${p}alive*      ➔ Server heartbeat & cute card 🐾
  🍬 *${p}runtime*    ➔ Live bot uptime & stats ⚡
  🏷️ *${p}jid*        ➔ Extract instant chat/user JID 🍬

━━━━━━━━━━━━━━━━━━━━━━
🐾 *${bName}* • ${link}`
      };

    case '2':
      return {
        reactIcon: '📥',
        subText:
`🎀 ｡ﾟ•┈୨ *MEDIA DOWNLOADER* ୧┈•ﾟ｡ 🐾
━━━━━━━━━━━━━━━━━━━━━━

  🎵 *${p}song*       ➔ High quality MP3 & Voice notes (PTT) 🎧
  🎬 *${p}video*      ➔ Crisp multi-quality YouTube videos 📺
  🍿 *${p}fb*         ➔ Facebook HD/SD video downloader 💌
  🍭 *${p}tiktok*     ➔ TikTok watermark-free HD videos 🫧
  📸 *${p}insta*      ➔ Instagram Reels & Carousels 🌷
  🔍 *${p}img*        ➔ Google image search & downloader 🖼️
  👁️ *${p}vv*         ➔ Decrypt secret ViewOnce media 🔓

━━━━━━━━━━━━━━━━━━━━━━
🐾 *${bName}* • ${link}`
      };

    case '3':
      return {
        reactIcon: '🛡️',
        subText:
`🎀 ｡ﾟ•┈୨ *STEALTH & CONFIG* ୧┈•ﾟ｡ 🐾
━━━━━━━━━━━━━━━━━━━━━━

  🎛️ *${p}setting*    ➔ All-in-one Master Settings Dashboard ⚙️
  🎯 *${p}mode*       ➔ Switch Public / Private / Group / Inbox 🌐
  🛡️ *${p}antisend*   ➔ Auto delete messages (me/from/all) 🚫
  📸 *${p}getdp*      ➔ Download user/group profile picture 🖼️
  💌 *${p}addmsg*     ➔ Save permanent auto-reply trigger ✨
  🗑️ *${p}delmsg*     ➔ Remove saved auto-reply trigger 🧹
  📑 *${p}allmsg*     ➔ View all stored auto-replies 📋

━━━━━━━━━━━━━━━━━━━━━━
🐾 *${bName}* • ${link}`
      };

    case '4':
      return {
        reactIcon: '👑',
        subText:
`🎀 ｡ﾟ•┈୨ *SYSTEM & CLUSTER* ୧┈•ﾟ｡ 🐾
━━━━━━━━━━━━━━━━━━━━━━

  🤖 *${p}bots*       ➔ View active connected bot instances 📊
  🔄 *${p}reload*     ➔ Reload bot command modules ⚡
  💤 *${p}restart*    ➔ Gracefully reboot bot session 💤

━━━━━━━━━━━━━━━━━━━━━━
🐾 *${bName}* • ${link}`
      };

    case '5':
      return {
        reactIcon: '⏰',
        subText:
`🎀 ｡ﾟ•┈୨ *AUTOMATION & TIMERS* ୧┈•ﾟ｡ 🐾
━━━━━━━━━━━━━━━━━━━━━━

  ⏰ *${p}settime*     ➔ Set daily recurring timed message 💌
     _Ex: \`${p}settime <number>,<msg>,<HH:mm>\`_
  🗑️ *${p}deltime*     ➔ Remove daily timed message 🛑
  📋 *${p}time list*   ➔ View active scheduled timers 📑

  🚀 *${p}autosend*    ➔ Reply to post & set recurring interval ⏱️
     _Ex: Reply post with \`${p}autosend <channel_link>\`_
  🛑 *${p}delautosend* ➔ Cancel recurring post for channel 🧹
  📑 *${p}listautosend*➔ View all active recurring channel posts 📋

  📢 *${p}autoch*      ➔ Set text interval broadcast to channel 💬
     _Ex: \`${p}autoch <channel_link>,<msg>,30m\`_

━━━━━━━━━━━━━━━━━━━━━━
🐾 *${bName}* • ${link}`
      };

    case '6':
      return {
        reactIcon: '📜',
        subText:
`🎀 ｡ﾟ•┈୨ *COMPLETE INDEX* ୧┈•ﾟ｡ 🐾
━━━━━━━━━━━━━━━━━━━━━━

  🌸 *${p}ping • ${p}menu • ${p}alive • ${p}runtime • ${p}jid*
  📥 *${p}song • ${p}video • ${p}fb • ${p}tiktok • ${p}insta • ${p}img • ${p}vv*
  🛡️ *${p}setting • ${p}mode • ${p}antisend • ${p}addmsg • ${p}delmsg • ${p}allmsg*
  👑 *${p}bots • ${p}reload • ${p}restart*
  ⏰ *${p}settime • ${p}deltime • ${p}autosend • ${p}autoch*

━━━━━━━━━━━━━━━━━━━━━━
🐾 *${bName}* • ${link}`
      };

    default:
      return null;
  }
}

async function sendMenuMedia(sock, from, msg, caption) {
  const quoteOpt = msg?.key?.fromMe ? undefined : { quoted: msg };
  if (lockedLogoMedia) {
    try {
      return await sock.sendMessage(from, { image: lockedLogoMedia, caption }, quoteOpt);
    } catch (_) {}
  }
  return await sock.sendMessage(from, { text: caption }, quoteOpt);
}

// Fast Listener Hook (Supports both quoted reply and direct 1-6 selection in chat)
function attachMenuReplyEngine(sock) {
  if (!sock?.ev || global.menuHookedSockets.has(sock)) return;
  global.menuHookedSockets.add(sock);

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const m of messages) {
      try {
        if (!m?.message) continue;
        const from = m.key?.remoteJid;
        if (!from || from === 'status@broadcast') continue;

        const choice = getChoiceText(m);
        if (!['1', '2', '3', '4', '5', '6'].includes(choice)) continue;

        const session = global.menuTracker.get(from);
        if (!session) continue;
        if (Date.now() - session.time > 5 * 60 * 1000) {
          global.menuTracker.delete(from);
          continue;
        }

        const quotedId = getQuotedStanzaId(m);
        if (quotedId && session.menuId && quotedId !== session.menuId) continue;

        const payload = buildCategoryText(choice, session);
        if (!payload) continue;

        sock.sendMessage(from, { react: { text: payload.reactIcon, key: m.key } }).catch(() => {});
        await sendMenuMedia(sock, from, m, payload.subText);
      } catch (err) {
        console.error('[MENU SELECTION ERROR]:', err.message);
      }
    }
  });
}

module.exports = {
  name: 'menu',
  aliases: ['help', 'list', 'panel', 'm'],
  category: 'general',
  description: 'Aesthetic Interactive Category Menu with Locked Logo',

  async execute({ sock, msg, from, settings, commands }) {
    const targetChat = from || msg?.key?.remoteJid;
    if (!targetChat || !sock) return;

    attachMenuReplyEngine(sock);

    sock.sendMessage(targetChat, { react: { text: '📜', key: msg.key } }).catch(() => {});

    try {
      const uptimeSec = process.uptime() | 0;
      const hours = (uptimeSec / 3600) | 0;
      const mins = ((uptimeSec % 3600) / 60) | 0;
      const secs = (uptimeSec % 60) | 0;

      const pref = settings?.prefix || '.';
      const botDisplayName = settings?.botName || 'HESHAN OFC';
      const ownerName = 'Dinidu Heshan';
      const fixedLink = 'https://heshan.devofc.top/';
      const totalCmds = commands ? new Set(commands.values()).size : 0;

      const mainCard =
`🎀 ｡ﾟ•┈୨ *${botDisplayName.toUpperCase()}* ୧┈•ﾟ｡ 🐾
━━━━━━━━━━━━━━━━━━━━━━

  👑 *Creator:* ${ownerName}
  ⚡ *Prefix:* \`[ ${pref} ]\`
  🌐 *Cloud Nodes:* \`1 Instance Online\`
  ⏱️ *Uptime:* \`${hours}h ${mins}m ${secs}s\`
  📦 *Commands Loaded:* \`${totalCmds} Modules\`

━━━━━━━━━━━━━━━━━━━━━━
🎭 *CHOOSE A CATEGORY* 🎭

  🌸 *[1️⃣]* ➔ General & Info
  📥 *[2️⃣]* ➔ Media Downloader
  🛡️ *[3️⃣]* ➔ Stealth & Config
  👑 *[4️⃣]* ➔ System & Cluster
  ⏰ *[5️⃣]* ➔ Automation & Timers ✨
  📜 *[6️⃣]* ➔ Full Command Index

━━━━━━━━━━━━━━━━━━━━━━
🪄 _Reply with *1 - 6* to view commands softly~ (˶˃ ᵕ ˂˶)_
🪅 *Official Core* • ${fixedLink}`;

      const sentMsg = await sendMenuMedia(sock, targetChat, msg, mainCard);

      global.menuTracker.set(targetChat, {
        menuId: sentMsg?.key?.id || null,
        chat: targetChat,
        pref,
        botName: botDisplayName,
        fixedLink,
        time: Date.now()
      });
    } catch (err) {
      console.error('[MENU ERROR]:', err);
      sock.sendMessage(targetChat, { react: { text: '⚠️', key: msg.key } }).catch(() => {});
      await sock.sendMessage(
        targetChat,
        { text: `🌸 *Glitch detected:* ${err.message || 'Failed to render menu softly'}` },
        msg?.key?.fromMe ? undefined : { quoted: msg }
      ).catch(() => {});
    }
  }
};
