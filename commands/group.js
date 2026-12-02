const { updateGroup, getGroup } = require('../lib/database');
const { jidNum } = require('../lib/utils');

const FOOTER = '> *ᴩᴏᴡᴇᴇʀ ʙY ʜᴇꜱʜᴀɴ ᴏꜰᴄ*';
const attachedSockets = new WeakSet();

function resolveTarget(msg, args) {
    const mentioned = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0];
    if (mentioned) return mentioned;

    const quotedSender = msg.message?.extendedTextMessage?.contextInfo?.participant;
    if (quotedSender) return quotedSender;

    const rawNum = (args.find(a => /\d{7,15}/.test(a)) || '').replace(/[^0-9]/g, '');
    if (rawNum) return `${rawNum}@s.whatsapp.net`;

    return null;
}

function attachGroupEvents(sock) {
    if (!sock?.ev || attachedSockets.has(sock)) return;
    attachedSockets.add(sock);

    sock.ev.on('group-participants.update', async (ev) => {
        try {
            const g = await getGroup(ev.id);
            if (!g.welcome && !g.goodbye) return;

            const meta = await sock.groupMetadata(ev.id);
            const timeNow = new Date().toLocaleString('en-LK', { timeZone: 'Asia/Colombo' });

            for (const p of ev.participants) {
                const jid = typeof p === 'string' ? p : (p.phoneNumber || p.jid || p.id);
                const num = jidNum(jid);

                if (ev.action === 'add' && g.welcome) {
                    let pp = null;
                    try { pp = await sock.profilePictureUrl(jid, 'image'); } catch {}
                    if (!pp) {
                        try { pp = await sock.profilePictureUrl(ev.id, 'image'); } catch {}
                    }

                    const welcomeText =
                        `╭━━━〔 🎉 *WELCOME TO GROUP* 〕━━━╮\n` +
                        `┃\n` +
                        `┃ 👋 *Member:* @${num}\n` +
                        `┃ 🏷️ *Group:* ${meta.subject}\n` +
                        `┃ 👥 *Members:* ${meta.participants.length}\n` +
                        `┃ 🕒 *Time:* ${timeNow}\n` +
                        `┃\n` +
                        `╰━━━━━━━━━━━━━━━━━━━━━━╯\n` +
                        `${meta.desc ? `\n📜 *Group Rules / Info:*\n${meta.desc}\n` : ''}\n` +
                        `${FOOTER}`;

                    if (pp) {
                        await sock.sendMessage(ev.id, { image: { url: pp }, caption: welcomeText, mentions: [jid] });
                    } else {
                        await sock.sendMessage(ev.id, { text: welcomeText, mentions: [jid] });
                    }
                } else if (ev.action === 'remove' && g.goodbye) {
                    let pp = null;
                    try { pp = await sock.profilePictureUrl(jid, 'image'); } catch {}

                    const goodbyeText =
                        `╭━━━〔 👋 *MEMBER LEFT* 〕━━━╮\n` +
                        `┃\n` +
                        `┃ 🚶 *Member:* @${num}\n` +
                        `┃ 🏷️ *Group:* ${meta.subject}\n` +
                        `┃ 👥 *Remaining:* ${meta.participants.length}\n` +
                        `┃ 🕒 *Time:* ${timeNow}\n` +
                        `┃\n` +
                        `╰━━━━━━━━━━━━━━━━━━━━╯\n\n` +
                        `See you around, @${num}!\n\n${FOOTER}`;

                    if (pp) {
                        await sock.sendMessage(ev.id, { image: { url: pp }, caption: goodbyeText, mentions: [jid] });
                    } else {
                        await sock.sendMessage(ev.id, { text: goodbyeText, mentions: [jid] });
                    }
                }
            }
        } catch (e) {
            console.error('[group-events]', e.message);
        }
    });
}

module.exports = [
    {
        name: 'group',
        aliases: ['gc', 'g', 'welcome', 'goodbye', 'antilink', 'antibadword'],
        description: 'Full group management & auto welcome/goodbye',
        groupOnly: true,
        adminOnly: true,
        async execute({ sock, msg, args, from, isBotAdmin, groupMetadata, settings, reply, react }) {
            attachGroupEvents(sock);

            const rawCmd = (
                msg.message?.conversation ||
                msg.message?.extendedTextMessage?.text ||
                ''
            )
                .slice(settings.prefix.length)
                .trim()
                .split(/\s+/)[0]
                .toLowerCase();

            let subCmd = (args[0] || '').toLowerCase();
            let subVal = (args[1] || '').toLowerCase();

            if (['welcome', 'goodbye', 'antilink', 'antibadword'].includes(rawCmd)) {
                subVal = subCmd;
                subCmd = rawCmd;
            }

            const toggleMap = {
                welcome: 'welcome',
                goodbye: 'goodbye',
                antilink: 'antilink',
                antibadword: 'antibadword'
            };

            if (toggleMap[subCmd]) {
                const field = toggleMap[subCmd];
                let nextState;
                if (subVal === 'on' || subVal === 'enable' || subVal === '1') nextState = true;
                else if (subVal === 'off' || subVal === 'disable' || subVal === '0') nextState = false;
                else {
                    return reply(
                        `⚙️ *${subCmd.toUpperCase()} SETTING*\n\n` +
                        `• *${settings.prefix}group ${subCmd} on*\n` +
                        `• *${settings.prefix}group ${subCmd} off*\n\n${FOOTER}`
                    );
                }

                await react('⚙️');
                await updateGroup(from, { [field]: nextState });
                return reply(
                    `✅ *${subCmd.toUpperCase()}* is now *${nextState ? 'ON 🟢' : 'OFF 🔴'}* for *${groupMetadata.subject}*.\n\n${FOOTER}`
                );
            }

            if (subCmd === 'open' || subCmd === 'unlock') {
                if (!isBotAdmin) return reply(`❌ Make the bot a group admin first.\n\n${FOOTER}`);
                await react('🔓');
                await sock.groupSettingUpdate(from, 'not_announcement');
                return reply(`🔓 *Group Opened!*\nAll members can now send messages.\n\n${FOOTER}`);
            }

            if (subCmd === 'close' || subCmd === 'lock') {
                if (!isBotAdmin) return reply(`❌ Make the bot a group admin first.\n\n${FOOTER}`);
                await react('🔒');
                await sock.groupSettingUpdate(from, 'announcement');
                return reply(`🔒 *Group Closed!*\nOnly admins can send messages now.\n\n${FOOTER}`);
            }

            if (subCmd === 'kick' || subCmd === 'remove') {
                if (!isBotAdmin) return reply(`❌ Make the bot a group admin first.\n\n${FOOTER}`);
                const target = resolveTarget(msg, args.slice(1));
                if (!target) return reply(`❌ Tag a user or reply to their message to kick.\n\n${FOOTER}`);
                await react('👢');
                await sock.groupParticipantsUpdate(from, [target], 'remove');
                return sock.sendMessage(from, {
                    text: `👢 Removed @${jidNum(target)} from *${groupMetadata.subject}*.\n\n${FOOTER}`,
                    mentions: [target]
                }, { quoted: msg });
            }

            if (subCmd === 'add') {
                if (!isBotAdmin) return reply(`❌ Make the bot a group admin first.\n\n${FOOTER}`);
                const num = (args[1] || '').replace(/[^0-9]/g, '');
                if (!num || num.length < 10) {
                    return reply(`❌ Provide a valid number with country code.\nExample: *${settings.prefix}group add 94719845166*\n\n${FOOTER}`);
                }
                const targetJid = `${num}@s.whatsapp.net`;
                await react('➕');
                await sock.groupParticipantsUpdate(from, [targetJid], 'add');
                return sock.sendMessage(from, {
                    text: `➕ Added @${num} to *${groupMetadata.subject}*.\n\n${FOOTER}`,
                    mentions: [targetJid]
                }, { quoted: msg });
            }

            if (subCmd === 'promote') {
                if (!isBotAdmin) return reply(`❌ Make the bot a group admin first.\n\n${FOOTER}`);
                const target = resolveTarget(msg, args.slice(1));
                if (!target) return reply(`❌ Tag a user or reply to their message to promote.\n\n${FOOTER}`);
                await react('👑');
                await sock.groupParticipantsUpdate(from, [target], 'promote');
                return sock.sendMessage(from, {
                    text: `👑 @${jidNum(target)} is now a Group Admin!\n\n${FOOTER}`,
                    mentions: [target]
                }, { quoted: msg });
            }

            if (subCmd === 'demote') {
                if (!isBotAdmin) return reply(`❌ Make the bot a group admin first.\n\n${FOOTER}`);
                const target = resolveTarget(msg, args.slice(1));
                if (!target) return reply(`❌ Tag a user or reply to their message to demote.\n\n${FOOTER}`);
                await react('📉');
                await sock.groupParticipantsUpdate(from, [target], 'demote');
                return sock.sendMessage(from, {
                    text: `📉 @${jidNum(target)} is no longer a Group Admin.\n\n${FOOTER}`,
                    mentions: [target]
                }, { quoted: msg });
            }

            if (subCmd === 'tagall' || subCmd === 'everyone') {
                await react('📢');
                const members = groupMetadata.participants.map(p => p.phoneNumber || p.jid || p.id).filter(Boolean);
                const note = args.slice(1).join(' ') || 'Attention everyone!';
                let out = `╭━━━〔 📢 *GROUP MENTION* 〕━━━╮\n┃\n┃ 💬 *Message:* ${note}\n┃ 👥 *Total:* ${members.length}\n┃\n╰━━━━━━━━━━━━━━━━━━━━━━╯\n\n`;
                for (const m of members) {
                    out += `▸ @${jidNum(m)}\n`;
                }
                out += `\n${FOOTER}`;
                return sock.sendMessage(from, { text: out, mentions: members }, { quoted: msg });
            }

            const p = settings.prefix;
            return reply(
                `╭━━━〔 🛡️ *${settings.botName} GROUP* 〕━━━╮\n` +
                `┃\n` +
                `┃ • *${p}group welcome on/off*\n` +
                `┃ • *${p}group goodbye on/off*\n` +
                `┃ • *${p}group antilink on/off*\n` +
                `┃ • *${p}group antibadword on/off*\n` +
                `┃ • *${p}group open / close*\n` +
                `┃ • *${p}group kick @user*\n` +
                `┃ • *${p}group add 947xxxxxxxx*\n` +
                `┃ • *${p}group promote / demote @user*\n` +
                `┃ • *${p}group tagall [text]*\n` +
                `┃\n` +
                `╰━━━━━━━━━━━━━━━━━━━━━━╯\n\n${FOOTER}`
            );
        }
    },
    {
        name: 'tagall',
        aliases: ['everyone'],
        description: 'Mention all members in the group',
        groupOnly: true,
        adminOnly: true,
        async execute({ sock, msg, text, groupMetadata, react }) {
            attachGroupEvents(sock);
            await react('📢');
            const members = groupMetadata.participants.map(p => p.phoneNumber || p.jid || p.id).filter(Boolean);
            const note = text || 'Attention everyone!';
            let out = `╭━━━〔 📢 *GROUP MENTION* 〕━━━╮\n┃\n┃ 💬 *Message:* ${note}\n┃ 👥 *Total:* ${members.length}\n┃\n╰━━━━━━━━━━━━━━━━━━━━━━╯\n\n`;
            for (const m of members) {
                out += `▸ @${jidNum(m)}\n`;
            }
            out += `\n${FOOTER}`;
            return sock.sendMessage(msg.key.remoteJid, { text: out, mentions: members }, { quoted: msg });
        }
    }
];
