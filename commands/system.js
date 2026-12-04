const os = require('os');

const FOOTER = '> *ᴩᴏᴡᴇᴇʀ ʙY ʜᴇꜱʜᴀɴ ᴏꜰᴄ*';

module.exports = {
  name: 'system',
  aliases: ['node', 'ram', 'uptime'],
  category: 'system',
  description: 'Check system resources and active bot instances',

  async execute({ sock, msg, from, settings, activeBotsCount }) {
    const targetChat = from || msg?.key?.remoteJid;
    if (!targetChat || !sock) return;

    const quoteOpt = msg?.key?.fromMe ? undefined : { quoted: msg };

    try {
      const uptimeSec = process.uptime();
      const hours = Math.floor(uptimeSec / 3600);
      const mins = Math.floor((uptimeSec % 3600) / 60);
      const secs = Math.floor(uptimeSec % 60);

      const usedMem = (process.memoryUsage().heapUsed / 1024 / 1024).toFixed(2);
      const totalMem = (os.totalmem() / 1024 / 1024 / 1024).toFixed(2);

      const botNumber = String(sock.user?.id || '').split(':')[0].split('@')[0].replace(/[^0-9]/g, '');
      const currentNode = botNumber ? `bot_${botNumber}` : 'cluster_node_main';
      const nodesCount = global.activeSockets?.size || activeBotsCount || 1;
      const botName = settings?.botName || 'HESHAN OFC';

      const dashboard =
`⚡ *${botName} CORE ENGINE* ⚡

🤖 *Active Node:* \`${currentNode}\`
🌐 *Total Connected Nodes:* \`${nodesCount}\`
⏳ *Uptime:* \`${hours}h ${mins}m ${secs}s\`
🧠 *Memory Usage:* \`${usedMem} MB\`
🖥️ *Total Host RAM:* \`${totalMem} GB\`
🖤 *Status:* \`OPTIMAL\`

${FOOTER}`;

      await sock.sendMessage(targetChat, { text: dashboard }, quoteOpt);
      await sock.sendMessage(targetChat, { react: { text: '⚡', key: msg.key } }).catch(() => {});
    } catch (e) {
      console.error('[SYSTEM ERROR]:', e.message);
    }
  }
};
