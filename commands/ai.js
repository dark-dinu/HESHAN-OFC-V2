const axios = require('axios');

module.exports = {
    name: 'ai',
    aliases: ['gpt', 'ask', 'bot'],
    description: 'Ask anything from AI Assistant',
    async execute({ sock, msg, text, settings }) {
        if (!text) {
            return await sock.sendMessage(msg.key.remoteJid, {
                text: `🤖 Usage: *${settings.prefix}ai <your question>*`
            }, { quoted: msg });
        }

        await sock.sendMessage(msg.key.remoteJid, { react: { text: '🧠', key: msg.key } });

        try {
            const res = await axios.post(
                'https://text.pollinations.ai/',
                {
                    messages: [{ role: 'user', content: text }],
                    model: 'openai'
                },
                {
                    headers: { 'Content-Type': 'application/json' },
                    timeout: 25000
                }
            );

            const answer = String(res.data || '').trim();
            if (!answer) throw new Error('Empty AI response');

            await sock.sendMessage(msg.key.remoteJid, {
                text: `🤖 *${settings.botName} AI*\n\n${answer}`
            }, { quoted: msg });
        } catch (err) {
            console.error('[ai]', err.message);
            await sock.sendMessage(msg.key.remoteJid, {
                text: `❌ AI Error: ${err.message}`
            }, { quoted: msg });
        }
    }
};
