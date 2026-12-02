const FOOTER = '> *ᴩᴏᴡᴇᴇʀ ʙY ʜᴇꜱʜᴀɴ ᴏꜰᴄ*';

function extractInviteCode(input = '') {
    const match = String(input).match(/chat\.whatsapp\.com\/([A-Za-z0-9_-]+)/i);
    if (match) return match[1];
    const clean = String(input).trim();
    return /^[A-Za-z0-9_-]{10,40}$/.test(clean) ? clean : '';
}

function extractNewsletterJid(input = '') {
    const str = String(input || '').trim();
    const jidMatch = str.match(/([0-9]+@newsletter)/i);
    if (jidMatch) return jidMatch[1];
    return '';
}

function extractChannelCode(input = '') {
    const match = String(input).match(/whatsapp\.com\/channel\/([A-Za-z0-9_-]+)/i);
    return match ? match[1] : '';
}

async function resolveNewsletterJid(sock, input) {
    const directJid = extractNewsletterJid(input);
    if (directJid) return directJid;

    const code = extractChannelCode(input);
    if (code && typeof sock.newsletterMetadata === 'function') {
        try {
            const meta = await sock.newsletterMetadata('invite', code);
            if (meta?.id) return meta.id;
            if (meta?.thread_metadata?.id) return meta.thread_metadata.id;
        } catch (_) {}
    }
    return '';
}

module.exports = [
    {
        name: 'join',
        aliases: ['join group', 'joingc'],
        description: 'Join a WhatsApp group using an invite link or code',
        ownerOnly: true,
        async execute({ sock, msg, text, settings, reply, react }) {
            const code = extractInviteCode(text);
            if (!code) {
                return reply(
                    `🔗 *${settings.botName} GROUP JOIN*\n\n` +
                    `Usage: *${settings.prefix}join <group invite link>*\n` +
                    `Example: *${settings.prefix}join https://chat.whatsapp.com/AbCdEfGhIjK*\n\n${FOOTER}`
                );
            }

            await react('🔗');
            try {
                const joinedId = await sock.groupAcceptInvite(code);
                return reply(
                    `✅ *Successfully joined the group!*\n` +
                    (joinedId ? `🆔 *Group JID:* ${joinedId}\n` : '') +
                    `\n${FOOTER}`
                );
            } catch (err) {
                await react('❌');
                return reply(`❌ *Failed to join group:* ${err.message}\n\n${FOOTER}`);
            }
        }
    },
    {
        name: 'leave',
        aliases: ['left', 'leavegc', 'exit'],
        description: 'Leave the current group or a specified group JID',
        ownerOnly: true,
        async execute({ sock, msg, text, from, reply, react }) {
            const targetJid = (text || '').trim().endsWith('@g.us') ? (text || '').trim() : from;

            if (!targetJid || !targetJid.endsWith('@g.us')) {
                return reply(`❌ *Use this inside a group or provide a Group JID (\`@g.us\`).*\n\n${FOOTER}`);
            }

            await react('👋');
            try {
                if (targetJid !== from) {
                    await reply(`👋 *Leaving group:* ${targetJid}\n\n${FOOTER}`);
                } else {
                    await sock.sendMessage(targetJid, {
                        text: `👋 *Goodbye everyone! Bot is leaving this group.*\n\n${FOOTER}`
                    }, { quoted: msg });
                }
                await sock.groupLeave(targetJid);
            } catch (err) {
                await react('❌');
                return reply(`❌ *Failed to leave group:* ${err.message}\n\n${FOOTER}`);
            }
        }
    },
    {
        name: 'follow',
        aliases: ['sub', 'subscribe', 'followch'],
        description: 'Follow a WhatsApp channel using link or @newsletter JID',
        ownerOnly: true,
        async execute({ sock, text, settings, reply, react }) {
            if (!text) {
                return reply(
                    `📡 *${settings.botName} CHANNEL FOLLOW*\n\n` +
                    `Usage:\n` +
                    `• *${settings.prefix}follow https://whatsapp.com/channel/...*\n` +
                    `• *${settings.prefix}follow 120363xxxxx@newsletter*\n\n${FOOTER}`
                );
            }

            await react('📡');
            try {
                const jid = await resolveNewsletterJid(sock, text);
                if (!jid) {
                    throw new Error('Could not resolve channel JID. Provide a valid @newsletter JID or channel link.');
                }

                if (typeof sock.newsletterFollow === 'function') {
                    await sock.newsletterFollow(jid);
                } else if (typeof sock.newsletterAction === 'function') {
                    await sock.newsletterAction(jid, 'follow');
                } else {
                    throw new Error('This Baileys build does not support newsletterFollow.');
                }

                return reply(`✅ *Now following channel!*\n📡 *Channel JID:* ${jid}\n\n${FOOTER}`);
            } catch (err) {
                await react('❌');
                return reply(`❌ *Failed to follow channel:* ${err.message}\n\n${FOOTER}`);
            }
        }
    },
    {
        name: 'unfollow',
        aliases: ['unsub', 'unsubscribe', 'unfollowch'],
        description: 'Unfollow a WhatsApp channel using link or @newsletter JID',
        ownerOnly: true,
        async execute({ sock, text, settings, reply, react }) {
            if (!text) {
                return reply(
                    `🔕 *${settings.botName} CHANNEL UNFOLLOW*\n\n` +
                    `Usage:\n` +
                    `• *${settings.prefix}unfollow https://whatsapp.com/channel/...*\n` +
                    `• *${settings.prefix}unfollow 120363xxxxx@newsletter*\n\n${FOOTER}`
                );
            }

            await react('🔕');
            try {
                const jid = await resolveNewsletterJid(sock, text);
                if (!jid) {
                    throw new Error('Could not resolve channel JID. Provide a valid @newsletter JID or channel link.');
                }

                if (typeof sock.newsletterUnfollow === 'function') {
                    await sock.newsletterUnfollow(jid);
                } else if (typeof sock.newsletterAction === 'function') {
                    await sock.newsletterAction(jid, 'unfollow');
                } else {
                    throw new Error('This Baileys build does not support newsletterUnfollow.');
                }

                return reply(`✅ *Unfollowed channel!*\n🔕 *Channel JID:* ${jid}\n\n${FOOTER}`);
            } catch (err) {
                await react('❌');
                return reply(`❌ *Failed to unfollow channel:* ${err.message}\n\n${FOOTER}`);
            }
        }
    }
];
