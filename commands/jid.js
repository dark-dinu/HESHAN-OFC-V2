const { jidDecode } = require('@whiskeysockets/baileys');
const { jidNum } = require('../lib/utils');

const FOOTER = '> *ᴩᴏᴡᴇᴇʀ ʙY ʜᴇꜱʜᴀɴ ᴏꜰᴄ*';

function cleanId(jid) {
    if (!jid) return null;
    if (/:\d+@/gi.test(jid)) {
        const d = jidDecode(jid) || {};
        if (d.user && d.server) return `${d.user}@${d.server}`;
    }
    return jid;
}

function parsePhoneInput(text = '') {
    const cleaned = String(text).trim();
    if (!cleaned || cleaned.includes('http') || cleaned.includes('@')) return '';
    let digits = cleaned.replace(/[^0-9]/g, '');
    if (digits.startsWith('0') && digits.length === 10) {
        digits = '94' + digits.slice(1);
    }
    return digits.length >= 9 && digits.length <= 15 ? digits : '';
}

module.exports = {
    name: 'jid',
    aliases: ['lid', 'id', 'getjid', 'chatid'],
    description: 'Get JID and LID of a phone number, replied/mentioned user, channel, or current chat',
    async execute({ sock, msg, text, from, sender, isGroup, groupMetadata, settings, reply, react }) {
        await react('🆔');

        const ctx = msg.message?.extendedTextMessage?.contextInfo || {};
        const mentionedJid = ctx.mentionedJid?.[0] || null;
        const quotedParticipant = ctx.participant || null;
        const inputText = String(text || '').trim();

        // 1. If a WhatsApp Channel link is passed
        const channelMatch = inputText.match(/whatsapp\.com\/channel\/([A-Za-z0-9_-]+)/i);
        if (channelMatch && typeof sock.newsletterMetadata === 'function') {
            try {
                const meta = await sock.newsletterMetadata('invite', channelMatch[1]);
                const chJid = meta?.id || meta?.thread_metadata?.id || 'Not found';
                const chName = meta?.name || meta?.thread_metadata?.name?.text || 'WhatsApp Channel';

                return reply(
                    `╭━━━〔 📡 *CHANNEL JID INFO* 〕━━━╮\n` +
                    `┃\n` +
                    `┃ 🏷️ *Name:* ${chName}\n` +
                    `┃ 🆔 *JID:* \`${chJid}\`\n` +
                    `┃\n` +
                    `╰━━━━━━━━━━━━━━━━━━━━━━╯\n\n${FOOTER}`
                );
            } catch (err) {
                return reply(`❌ *Failed to fetch Channel JID:* ${err.message}\n\n${FOOTER}`);
            }
        }

        // 2. If a phone number is typed directly (e.g. .lid 94719845166 or .jid 0719845166)
        const directNumber = parsePhoneInput(inputText);
        if (directNumber) {
            let resolvedJid = `${directNumber}@s.whatsapp.net`;
            let resolvedLid = null;
            let exists = true;

            if (typeof sock.onWhatsApp === 'function') {
                try {
                    const [info] = await sock.onWhatsApp(directNumber);
                    if (info) {
                        exists = !!info.exists;
                        if (info.jid) resolvedJid = cleanId(info.jid);
                        if (info.lid) resolvedLid = cleanId(info.lid);
                    }
                } catch (_) {}
            }

            // Also check group participants if in a group (fallback for LID)
            if (!resolvedLid && isGroup && groupMetadata?.participants) {
                const found = groupMetadata.participants.find(p =>
                    jidNum(p.phoneNumber || p.jid || p.id) === directNumber
                );
                if (found) {
                    const pLid = cleanId(found.lid || (String(found.id).endsWith('@lid') ? found.id : null));
                    if (pLid) resolvedLid = pLid;
                }
            }

            return sock.sendMessage(from, {
                text:
                    `╭━━━〔 🆔 *NUMBER JID & LID* 〕━━━╮\n` +
                    `┃\n` +
                    `┃ 📞 *Number:* +${directNumber}\n` +
                    `┃ ✅ *On WhatsApp:* ${exists ? 'Yes' : 'No'}\n` +
                    `┃ 🆔 *JID:* \`${resolvedJid}\`\n` +
                    `┃ 🔐 *LID:* \`${resolvedLid || 'Not Available'}\`\n` +
                    `┃\n` +
                    `╰━━━━━━━━━━━━━━━━━━━━━━╯\n\n${FOOTER}`,
                mentions: exists ? [resolvedJid] : []
            }, { quoted: msg });
        }

        // 3. If user replied to someone or mentioned someone
        const targetRaw = mentionedJid || quotedParticipant;
        if (targetRaw) {
            const target = cleanId(targetRaw);
            let resolvedJid = target.endsWith('@s.whatsapp.net') ? target : null;
            let resolvedLid = target.endsWith('@lid') ? target : null;

            if (isGroup && groupMetadata?.participants) {
                const found = groupMetadata.participants.find(p =>
                    cleanId(p.id) === target ||
                    cleanId(p.lid) === target ||
                    cleanId(p.jid) === target ||
                    cleanId(p.phoneNumber) === target
                );
                if (found) {
                    const pJid = cleanId(found.phoneNumber || found.jid || (String(found.id).endsWith('@s.whatsapp.net') ? found.id : null));
                    const pLid = cleanId(found.lid || (String(found.id).endsWith('@lid') ? found.id : null));
                    if (pJid) resolvedJid = pJid;
                    if (pLid) resolvedLid = pLid;
                }
            }

            if (resolvedJid && !resolvedLid && typeof sock.onWhatsApp === 'function') {
                try {
                    const [info] = await sock.onWhatsApp(jidNum(resolvedJid));
                    if (info?.lid) resolvedLid = cleanId(info.lid);
                } catch (_) {}
            }

            const num = resolvedJid ? `+${jidNum(resolvedJid)}` : 'Hidden (LID Privacy)';

            return sock.sendMessage(from, {
                text:
                    `╭━━━〔 🆔 *USER JID & LID* 〕━━━╮\n` +
                    `┃\n` +
                    `┃ 👤 *User:* @${jidNum(target)}\n` +
                    `┃ 📞 *Number:* ${num}\n` +
                    `┃ 🆔 *JID:* \`${resolvedJid || 'Not Available'}\`\n` +
                    `┃ 🔐 *LID:* \`${resolvedLid || 'Not Available'}\`\n` +
                    `┃\n` +
                    `╰━━━━━━━━━━━━━━━━━━━━━━╯\n\n${FOOTER}`,
                mentions: [target]
            }, { quoted: msg });
        }

        // 4. Otherwise show current Chat / Group / Channel JID & Sender JID/LID
        const chatJid = cleanId(from);
        const senderClean = cleanId(sender);
        let myJid = senderClean.endsWith('@s.whatsapp.net') ? senderClean : null;
        let myLid = senderClean.endsWith('@lid') ? senderClean : null;

        if (isGroup && groupMetadata?.participants) {
            const me = groupMetadata.participants.find(p =>
                cleanId(p.id) === senderClean ||
                cleanId(p.lid) === senderClean ||
                cleanId(p.jid) === senderClean ||
                cleanId(p.phoneNumber) === senderClean
            );
            if (me) {
                const pJid = cleanId(me.phoneNumber || me.jid || (String(me.id).endsWith('@s.whatsapp.net') ? me.id : null));
                const pLid = cleanId(me.lid || (String(me.id).endsWith('@lid') ? me.id : null));
                if (pJid) myJid = pJid;
                if (pLid) myLid = pLid;
            }
        }

        if (myJid && !myLid && typeof sock.onWhatsApp === 'function') {
            try {
                const [info] = await sock.onWhatsApp(jidNum(myJid));
                if (info?.lid) myLid = cleanId(info.lid);
            } catch (_) {}
        }

        const chatType = chatJid.endsWith('@g.us')
            ? 'Group Chat'
            : chatJid.endsWith('@newsletter')
            ? 'WhatsApp Channel'
            : 'Private Chat';

        return reply(
            `╭━━━〔 🆔 *${settings.botName} ID INFO* 〕━━━╮\n` +
            `┃\n` +
            `┃ 📌 *Type:* ${chatType}\n` +
            (isGroup && groupMetadata?.subject ? `┃ 🏷️ *Group:* ${groupMetadata.subject}\n` : '') +
            `┃ 💬 *Chat JID:* \`${chatJid}\`\n` +
            `┃ 👤 *Your JID:* \`${myJid || 'Not Available'}\`\n` +
            `┃ 🔐 *Your LID:* \`${myLid || 'Not Available'}\`\n` +
            `┃\n` +
            `╰━━━━━━━━━━━━━━━━━━━━━━╯\n\n${FOOTER}`
        );
    }
};
