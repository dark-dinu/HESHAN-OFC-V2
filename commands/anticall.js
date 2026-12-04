const { getSettings, updateSetting } = require('../lib/database');

const FOOTER = '> *ᴩᴏᴡᴇᴇʀ ʙY ʜᴇꜱʜᴀɴ ᴏꜰᴄ*';

function cleanPhone(raw = '') {
  return String(raw || '').split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
}

module.exports = {
  name: 'anticall',
  aliases: ['nocall', 'blockcall', 'callblock'],
  category: 'owner',
  description: 'Auto reject WhatsApp calls & prevent bot lag',

  async execute({ sock, msg, from, args, settings, isDev, isOwner }) {
    const targetChat = from || msg?.key?.remoteJid;
    if (!targetChat || !sock) return;

    const pref = settings?.prefix || '.';
    const botPhone = cleanPhone(sock.user?.id || '');
    const quoteOpt = msg?.key?.fromMe ? undefined : { quoted: msg };

    // Owner / Developer validation
    if (!isDev && !isOwner && !msg?.key?.fromMe) {
      return await sock.sendMessage(
        targetChat,
        { text: `⛔ *ප්‍රවේශය නොමැත:* මෙම විධානය Owner සඳහා පමණි.\n\n${FOOTER}` },
        quoteOpt
      );
    }

    const currentSettings = settings || (await getSettings().catch(() => ({}))) || {};
    const option = String((args && args[0]) || '').toLowerCase();

    // Default status & help text
    if (!option || !['on', 'off', 'status'].includes(option)) {
      sock.sendMessage(targetChat, { react: { text: '🛡️', key: msg.key } }).catch(() => {});

      const currentStatus = Boolean(currentSettings.antiCall);
      return await sock.sendMessage(
        targetChat,
        {
          text:
`*ANTI-CALL SHIELD* 🛡️

• Status: ${currentStatus ? '🟢 *Active*' : '🔴 *Disabled*'}
• Node: \`+${botPhone}\`

*භාවිතය:*
› \`${pref}anticall on\` — සක්‍රීය කරන්න
› \`${pref}anticall off\` — අක්‍රීය කරන්න
› \`${pref}anticall status\` — තත්ත්වය බලන්න

> _ඇමතුම් ලැබුණු සැණින් ස්වයංක්‍රීයව reject කරනු ලැබේ._

${FOOTER}`
        },
        quoteOpt
      );
    }

    // Status query
    if (option === 'status') {
      const currentStatus = Boolean(currentSettings.antiCall);
      return await sock.sendMessage(
        targetChat,
        {
          text: `🛡️ *Anti-Call Shield:* ${currentStatus ? '🟢 *Active*' : '🔴 *Disabled*'}\n\n${FOOTER}`
        },
        quoteOpt
      );
    }

    const isEnable = option === 'on';

    // Persist to MongoDB via updateSetting
    await updateSetting('antiCall', isEnable);
    const refreshed = await getSettings(true).catch(() => null);
    if (refreshed) global.botSettings = refreshed;

    sock.sendMessage(targetChat, { react: { text: isEnable ? '🟢' : '🔴', key: msg.key } }).catch(() => {});

    return await sock.sendMessage(
      targetChat,
      {
        text:
`*ANTI-CALL UPDATED* 🛡️

• Status: ${isEnable ? '🟢 *Active*' : '🔴 *Disabled*'}
• Action: ${isEnable ? '_ඇමතුම් ස්වයංක්‍රීයව ප්‍රතික්ෂේප කෙරේ._' : '_ඇමතුම් සාමාන්‍ය පරිදි ලැබෙනු ඇත._'}
• Persistence: _Saved to MongoDB_

${FOOTER}`
      },
      quoteOpt
    );
  }
};
