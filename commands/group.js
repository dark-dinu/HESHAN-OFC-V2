const { jidNum, getTarget } = require('../lib/utils');

const FOOTER = '> *ᴩᴏᴡᴇᴇʀ ʙY ʜᴇꜱʜᴀɴ ᴏꜰᴄ*';

const kickCmd = {
    name: 'kick',
    aliases: ['remove', 'ban', 'gkick', 'out', 'bye'],
    groupOnly: true,
    adminOnly: true,
    botAdmin: true,
    category: 'group',
    description: 'Remove a member from group',
    async execute({ sock, msg, args, from, reply }) {
        const target = getTarget(msg, args);
        if (!target) return reply(`❌ Reply, mention, or give number to kick.\n\n${FOOTER}`);
        await sock.groupParticipantsUpdate(from, [target], 'remove');
        await reply(`✅ Removed @${jidNum(target)} from group.\n\n${FOOTER}`, { mentions: [target] });
    }
};

const addCmd = {
    name: 'add',
    aliases: ['invite', 'gadd', 'joinuser'],
    groupOnly: true,
    adminOnly: true,
    botAdmin: true,
    category: 'group',
    description: 'Add a member to group',
    async execute({ sock, msg, args, from, reply }) {
        const num = (args.join('').match(/\d{7,15}/) || [])[0];
        if (!num) return reply(`❌ Provide phone number with country code.\n\n${FOOTER}`);
        const jid = `${num}@s.whatsapp.net`;
        await sock.groupParticipantsUpdate(from, [jid], 'add');
        await reply(`✅ Added @${num} to group.\n\n${FOOTER}`, { mentions: [jid] });
    }
};

const promoteCmd = {
    name: 'promote',
    aliases: ['admin', 'makeadmin', 'up'],
    groupOnly: true,
    adminOnly: true,
    botAdmin: true,
    category: 'group',
    description: 'Promote member to admin',
    async execute({ sock, msg, args, from, reply }) {
        const target = getTarget(msg, args);
        if (!target) return reply(`❌ Reply or mention a user to promote.\n\n${FOOTER}`);
        await sock.groupParticipantsUpdate(from, [target], 'promote');
        await reply(`👑 Promoted @${jidNum(target)} to Admin.\n\n${FOOTER}`, { mentions: [target] });
    }
};

const demoteCmd = {
    name: 'demote',
    aliases: ['unadmin', 'removeadmin', 'down'],
    groupOnly: true,
    adminOnly: true,
    botAdmin: true,
    category: 'group',
    description: 'Demote admin to member',
    async execute({ sock, msg, args, from, reply }) {
        const target = getTarget(msg, args);
        if (!target) return reply(`❌ Reply or mention an admin to demote.\n\n${FOOTER}`);
        await sock.groupParticipantsUpdate(from, [target], 'demote');
        await reply(`⬇️ Demoted @${jidNum(target)} from Admin.\n\n${FOOTER}`, { mentions: [target] });
    }
};

const muteCmd = {
    name: 'mute',
    aliases: ['close', 'lock', 'gmute'],
    groupOnly: true,
    adminOnly: true,
    botAdmin: true,
    category: 'group',
    description: 'Allow only admins to send messages',
    async execute({ sock, from, updateGroup, reply }) {
        await sock.groupSettingUpdate(from, 'announcement');
        await updateGroup(from, { muted: true });
        await reply(`🔇 Group muted (Admins only).\n\n${FOOTER}`);
    }
};

const unmuteCmd = {
    name: 'unmute',
    aliases: ['open', 'unlock', 'gunmute'],
    groupOnly: true,
    adminOnly: true,
    botAdmin: true,
    category: 'group',
    description: 'Allow all members to send messages',
    async execute({ sock, from, updateGroup, reply }) {
        await sock.groupSettingUpdate(from, 'not_announcement');
        await updateGroup(from, { muted: false });
        await reply(`🔊 Group unmuted (All members can chat).\n\n${FOOTER}`);
    }
};

const tagallCmd = {
    name: 'tagall',
    aliases: ['everyone', 'all', 'mentionall'],
    groupOnly: true,
    adminOnly: true,
    category: 'group',
    description: 'Mention all group members',
    async execute({ sock, from, text, groupMetadata }) {
        const meta = groupMetadata || await sock.groupMetadata(from);
        const members = meta.participants.map(p => p.id);
        const list = members.map((id, i) => `${i + 1}. @${jidNum(id)}`).join('\n');
        await sock.sendMessage(from, {
            text: `📣 *GROUP ANNOUNCEMENT*\n${text ? `💬 *Message:* ${text}\n` : ''}\n${list}\n\n${FOOTER}`,
            mentions: members
        });
    }
};

const hidetagCmd = {
    name: 'hidetag',
    aliases: ['htag', 'silenttag', 'notag'],
    groupOnly: true,
    adminOnly: true,
    category: 'group',
    description: 'Send hidden mention to all group members',
    async execute({ sock, from, text, groupMetadata }) {
        const meta = groupMetadata || await sock.groupMetadata(from);
        const members = meta.participants.map(p => p.id);
        await sock.sendMessage(from, {
            text: text || `📢 Attention everyone!\n\n${FOOTER}`,
            mentions: members
        });
    }
};

const warnCmd = {
    name: 'warn',
    aliases: ['alert', 'strike'],
    groupOnly: true,
    adminOnly: true,
    botAdmin: true,
    category: 'group',
    description: 'Warn a member (3 warns = kick)',
    async execute({ sock, msg, args, from, text, groupDb, updateGroup, reply }) {
        const target = getTarget(msg, args);
        if (!target) return reply(`❌ Reply or mention a user to warn.\n\n${FOOTER}`);
        const warnsMap = new Map(Object.entries(groupDb?.warns ? Object.fromEntries(groupDb.warns) : {}));
        const cur = (warnsMap.get(target) || 0) + 1;
        warnsMap.set(target, cur);
        await updateGroup(from, { warns: Object.fromEntries(warnsMap) });

        if (cur >= 3) {
            warnsMap.delete(target);
            await updateGroup(from, { warns: Object.fromEntries(warnsMap) });
            await sock.groupParticipantsUpdate(from, [target], 'remove').catch(() => {});
            return reply(`🚫 @${jidNum(target)} reached *3/3* warnings and was removed!\n\n${FOOTER}`, { mentions: [target] });
        }
        await reply(`⚠️ Warning *${cur}/3* for @${jidNum(target)}\n📝 *Reason:* ${text.replace(/@\d+/g, '').trim() || 'Rule violation'}\n\n${FOOTER}`, { mentions: [target] });
    }
};

const unwarnCmd = {
    name: 'unwarn',
    aliases: ['clearwarn', 'resetwarn'],
    groupOnly: true,
    adminOnly: true,
    category: 'group',
    description: 'Reset user warnings',
    async execute({ msg, args, groupDb, from, updateGroup, reply }) {
        const target = getTarget(msg, args);
        if (!target) return reply(`❌ Reply or mention a user to reset warnings.\n\n${FOOTER}`);
        const warnsMap = new Map(Object.entries(groupDb?.warns ? Object.fromEntries(groupDb.warns) : {}));
        warnsMap.delete(target);
        await updateGroup(from, { warns: Object.fromEntries(warnsMap) });
        await reply(`✅ Warnings cleared for @${jidNum(target)}.\n\n${FOOTER}`, { mentions: [target] });
    }
};

const groupToggleCmd = {
    name: 'antilink',
    aliases: ['antibadword', 'welcome', 'goodbye'],
    groupOnly: true,
    adminOnly: true,
    category: 'group',
    description: 'Toggle group protection/welcome features',
    async execute({ msg, args, from, groupDb, updateGroup, reply }) {
        const rawCmd = (msg.message?.conversation || msg.message?.extendedTextMessage?.text || '')
            .trim().slice(1).split(/\s+/)[0].toLowerCase();
        const keyMap = {
            antilink: 'antilink',
            antibadword: 'antibadword',
            welcome: 'welcome',
            goodbye: 'goodbye'
        };
        const field = keyMap[rawCmd];
        if (!field) return;

        let val = !groupDb?.[field];
        if (/^(on|true|1)$/i.test(args[0] || '')) val = true;
        else if (/^(off|false|0)$/i.test(args[0] || '')) val = false;

        await updateGroup(from, { [field]: val });
        await reply(`✅ *${field.toUpperCase()}* is now *${val ? 'ON ✅' : 'OFF ❌'}*\n\n${FOOTER}`);
    }
};

const ginfoCmd = {
    name: 'ginfo',
    aliases: ['groupinfo', 'gcinfo', 'link', 'glink'],
    groupOnly: true,
    category: 'group',
    description: 'Show group info & invite link',
    async execute({ sock, from, groupMetadata, isBotAdmin, reply }) {
        const meta = groupMetadata || await sock.groupMetadata(from);
        let invite = 'Bot needs admin for link';
        if (isBotAdmin) {
            try {
                const code = await sock.groupInviteCode(from);
                invite = `https://chat.whatsapp.com/${code}`;
            } catch (_) {}
        }
        await reply(
            `╭━━━〔 👥 *GROUP INFO* 〕━━━╮\n` +
            `┃\n` +
            `┃ 📌 *Name:* ${meta.subject}\n` +
            `┃ 👤 *Members:* ${meta.participants.length}\n` +
            `┃ 🔗 *Link:* ${invite}\n` +
            `┃\n` +
            `╰━━━━━━━━━━━━━━━━━━━━━╯\n\n${FOOTER}`
        );
    }
};

module.exports = [
    kickCmd, addCmd, promoteCmd, demoteCmd,
    muteCmd, unmuteCmd, tagallCmd, hidetagCmd,
    warnCmd, unwarnCmd, groupToggleCmd, ginfoCmd
];
