module.exports = {
    name: 'ping',
    aliases: ['speed'],
    description: 'Check bot response speed',
    async execute({ sock, msg }) {
        // 1. Prevent bot from responding to its own output messages (fixes random chat spam)
        const text =
            msg.message?.conversation ||
            msg.message?.extendedTextMessage?.text ||
            '';
        if (text.includes('𝐇𝐄𝐒𝐇𝐀𝐍 𝐎𝐅𝐂 𝐁𝐎𝐓')) return;

        const start = Date.now();

        // 2. React ❄️ to the user's ping command
        await sock.sendMessage(msg.key.remoteJid, {
            react: {
                text: '❄️',
                key: msg.key
            }
        });

        const latency = Date.now() - start;

        // 3. Send direct clean reply (no message edit, so it never gets stuck on waiting)
        const reply = `*𝐇𝐄𝐒𝐇𝐀𝐍 𝐎𝐅𝐂 𝐁𝐎𝐓🔥*\n> *➥ ꜱᴩᴇᴇᴅ ${latency} 𝐦𝐬*`;

        await sock.sendMessage(
            msg.key.remoteJid,
            { text: reply },
            { quoted: msg }
        );
    }
};
