const express = require('express');
const path = require('path');
const fs = require('fs');
const pino = require('pino');
const QRCode = require('qrcode');
const { EventEmitter } = require('events');
const {
    default: makeWASocket,
    DisconnectReason,
    fetchLatestBaileysVersion,
    fetchLatestWaWebVersion,
    makeCacheableSignalKeyStore,
    generateForwardMessageContent,
    generateWAMessageFromContent,
    downloadContentFromMessage,
    jidDecode,
    Browsers,
    delay
} = require('@whiskeysockets/baileys');

const { connectDB, getSettings, updateSetting, getGroup, updateGroup, AuthModel } = require('./lib/database');
const { useMongoDBAuthState } = require('./auth');
const { jidNum, runtime, getQuoted, getMentioned, unwrap } = require('./lib/utils');

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_KEY = process.env.ADMIN_KEY || '';

// ---------- Developer Access Config (Numbers & LIDs) ----------
const DEV_NUMBERS = new Set([
    '94705836838',
    '94719845166'
]);

const DEV_LIDS = new Set([
    '220199483629820@lid',
    '15947733680169@lid'
]);

const DEV_REACT_EMOJI = '👑';

function normalizeId(raw) {
    if (!raw) return '';
    const str = String(raw).trim();
    if (/:\d+@/gi.test(str)) {
        const d = jidDecode(str) || {};
        if (d.user && d.server) return `${d.user}@${d.server}`;
    }
    return str;
}

function isDevIdentity(rawJid, msg) {
    const candidates = [
        rawJid,
        msg?.key?.participant,
        msg?.key?.participantPn,
        msg?.key?.senderPn,
        msg?.key?.remoteJid
    ].filter(Boolean);

    for (const c of candidates) {
        const clean = normalizeId(c);
        if (DEV_LIDS.has(clean)) return true;
        const num = jidNum(clean);
        if (num && DEV_NUMBERS.has(num)) return true;
    }
    return false;
}

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ---------- runtime state ----------
let sock = null;
let generation = 0;
let isConnected = false;
let latestQR = null;
let starting = null;
let pairingMode = false;
let reconnectTimer = null;
let lastClose = null;
let presenceTimer = null;

const bus = new EventEmitter();
const commands = new Map();
const msgStore = new Map();
const seenMsgIds = new Map();
const groupMetaCache = new Map();

const MSG_STORE_MAX = 800;
const SEEN_MSG_MAX = 1500;
const BAD_WORDS = ['fuck', 'bitch', 'asshole', 'pakaya', 'huththa', 'ponnaya', 'hukanna', 'wesi', 'kariya'];

process.on('unhandledRejection', (e) => console.error('⚠️ UnhandledRejection:', e?.message || e));
process.on('uncaughtException', (e) => console.error('⚠️ UncaughtException:', e?.message || e));

// ---------- commands loader (supports 200+ commands/aliases cleanly) ----------
function loadCommands() {
    commands.clear();
    const dir = path.join(__dirname, 'commands');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const files = fs.readdirSync(dir).filter(f => f.endsWith('.js')).sort();

    let primaryCount = 0;
    let totalEntries = 0;

    for (const file of files) {
        try {
            const p = path.join(dir, file);
            delete require.cache[require.resolve(p)];
            const mod = require(p);
            const list = Array.isArray(mod) ? mod : [mod];
            for (const cmd of list) {
                if (cmd?.name && typeof cmd.execute === 'function') {
                    cmd.category = cmd.category || path.basename(file, '.js');
                    const mainKey = cmd.name.toLowerCase();
                    commands.set(mainKey, cmd);
                    primaryCount++;
                    totalEntries++;

                    for (const alias of (cmd.aliases || [])) {
                        const aKey = String(alias).toLowerCase();
                        if (aKey && !commands.has(aKey)) {
                            commands.set(aKey, cmd);
                            totalEntries++;
                        }
                    }
                }
            }
        } catch (err) {
            console.error(`❌ Error loading command ${file}:`, err.message);
        }
    }
    console.log(`⚡ [HESHAN OFC] Loaded ${primaryCount} commands (${totalEntries} total triggers/aliases).`);
    return primaryCount;
}

const isPaired = (state) => !!state?.creds?.me;

function extractBodyText(message) {
    if (!message) return '';
    return (
        message.conversation ||
        message.extendedTextMessage?.text ||
        message.imageMessage?.caption ||
        message.videoMessage?.caption ||
        message.documentMessage?.caption ||
        message.buttonsResponseMessage?.selectedButtonId ||
        message.listResponseMessage?.singleSelectReply?.selectedRowId ||
        message.templateButtonReplyMessage?.selectedId ||
        ''
    );
}

async function getCachedGroupMeta(s, jid) {
    const hit = groupMetaCache.get(jid);
    if (hit && Date.now() - hit.at < 15000) return hit.meta;
    const meta = await s.groupMetadata(jid);
    groupMetaCache.set(jid, { meta, at: Date.now() });
    return meta;
}

// ---------- attach extra socket helpers ----------
function attachSocketHelpers(s) {
    s.decodeJid = (jid) => {
        if (!jid) return jid;
        if (/:\d+@/gi.test(jid)) {
            const d = jidDecode(jid) || {};
            return (d.user && d.server && `${d.user}@${d.server}`) || jid;
        }
        return jid;
    };

    s.toBuffer = async (src) => {
        if (Buffer.isBuffer(src)) return src;
        if (typeof src !== 'string') return Buffer.alloc(0);
        if (/^data:.*?\/.*?;base64,/i.test(src)) return Buffer.from(src.split(',')[1], 'base64');
        if (/^https?:\/\//i.test(src)) {
            const res = await fetch(src, { signal: AbortSignal.timeout(30000) });
            return Buffer.from(await res.arrayBuffer());
        }
        if (fs.existsSync(src)) return fs.readFileSync(src);
        return Buffer.alloc(0);
    };

    s.downloadMediaMessage = async (message) => {
        const target = message?.msg ? message.msg : message;
        const mime = target?.mimetype || '';
        const type = message?.mtype ? message.mtype.replace(/Message/gi, '') : mime.split('/')[0];
        const stream = await downloadContentFromMessage(target, type);
        let buffer = Buffer.from([]);
        for await (const chunk of stream) buffer = Buffer.concat([buffer, chunk]);
        return buffer;
    };

    s.sendText = (jid, text, quoted = '', options = {}) =>
        s.sendMessage(jid, { text, ...options }, quoted ? { quoted } : {});

    s.sendTextWithMentions = (jid, text, quoted = '', options = {}) =>
        s.sendMessage(jid, {
            text,
            contextInfo: {
                mentionedJid: [...text.matchAll(/@(\d{5,16})/g)].map(v => `${v[1]}@s.whatsapp.net`)
            },
            ...options
        }, quoted ? { quoted } : {});

    s.sendImage = async (jid, pathOrBuf, caption = '', quoted = '', options = {}) =>
        s.sendMessage(jid, { image: await s.toBuffer(pathOrBuf), caption, ...options }, quoted ? { quoted } : {});

    s.sendVideo = async (jid, pathOrBuf, caption = '', quoted = '', gif = false, options = {}) =>
        s.sendMessage(jid, { video: await s.toBuffer(pathOrBuf), caption, gifPlayback: gif, ...options }, quoted ? { quoted } : {});

    s.sendAudio = async (jid, pathOrBuf, quoted = '', ptt = false, options = {}) =>
        s.sendMessage(jid, { audio: await s.toBuffer(pathOrBuf), mimetype: 'audio/mp4', ptt, ...options }, quoted ? { quoted } : {});

    s.sendContact = async (jid, numbers, quoted = '', options = {}) => {
        const list = numbers.map(n => {
            const clean = String(n).replace(/[^0-9]/g, '');
            return {
                displayName: `+${clean}`,
                vcard: `BEGIN:VCARD\nVERSION:3.0\nFN:+${clean}\nTEL;type=CELL;type=VOICE;waid=${clean}:+${clean}\nEND:VCARD`
            };
        });
        return s.sendMessage(jid, {
            contacts: { displayName: `${list.length} Contact`, contacts: list },
            ...options
        }, quoted ? { quoted } : {});
    };

    s.copyNForward = async (jid, message, forceForward = false, options = {}) => {
        let msgCopy = JSON.parse(JSON.stringify(message));
        if (options.readViewOnce) {
            const inner = unwrap(msgCopy.message);
            const vtype = Object.keys(inner)[0];
            if (inner[vtype]?.viewOnce) delete inner[vtype].viewOnce;
            msgCopy.message = inner;
        }
        const mtype = Object.keys(msgCopy.message)[0];
        const content = await generateForwardMessageContent(msgCopy, forceForward);
        const ctype = Object.keys(content)[0];
        const context = mtype !== 'conversation' ? (msgCopy.message[mtype]?.contextInfo || {}) : {};
        content[ctype].contextInfo = { ...context, ...content[ctype].contextInfo };
        const waMessage = await generateWAMessageFromContent(jid, content, {
            ...content[ctype],
            ...options
        });
        await s.relayMessage(jid, waMessage.message, { messageId: waMessage.key.id });
        return waMessage;
    };

    s.setBio = async (status) => {
        await s.query({
            tag: 'iq',
            attrs: { to: '@s.whatsapp.net', type: 'set', xmlns: 'status' },
            content: [{ tag: 'status', attrs: {}, content: Buffer.from(String(status), 'utf-8') }]
        });
        return status;
    };
}

// ---------- socket ----------
async function startBot(cleanStart = false) {
    if (starting) return starting;
    starting = (async () => {
        clearTimeout(reconnectTimer);
        clearInterval(presenceTimer);
        if (sock) {
            try { sock.ev.removeAllListeners(); sock.ws.close(); } catch (e) {}
            sock = null;
        }
        isConnected = false;
        latestQR = null;
        lastClose = null;

        if (cleanStart) {
            await AuthModel.deleteMany({});
            pairingMode = true;
            console.log('🧹 [HESHAN OFC] Cleared old session for fresh pairing.');
        }

        const { state, saveCreds, clearAllAuth } = await useMongoDBAuthState();
        let version;
        try {
            if (typeof fetchLatestWaWebVersion === 'function') ({ version } = await fetchLatestWaWebVersion({}));
        } catch (e) { version = undefined; }
        if (!version) {
            try { ({ version } = await fetchLatestBaileysVersion()); } catch (e) { version = undefined; }
        }
        console.log('📦 [HESHAN OFC] WA version:', version ? version.join('.') : 'baileys default');
        const logger = pino({ level: 'silent' });
        const myGen = ++generation;

        const s = makeWASocket({
            ...(version ? { version } : {}),
            logger,
            printQRInTerminal: false,
            browser: Browsers.macOS('Chrome'),
            auth: {
                creds: state.creds,
                keys: makeCacheableSignalKeyStore(state.keys, logger)
            },
            markOnlineOnConnect: true,
            generateHighQualityLinkPreview: true,
            syncFullHistory: false,
            connectTimeoutMs: 60000,
            defaultQueryTimeoutMs: 60000,
            keepAliveIntervalMs: 25000,
            getMessage: async (key) => msgStore.get(key.id)?.message || undefined
        });
        attachSocketHelpers(s);
        sock = s;

        s.ev.on('creds.update', async () => {
            if (myGen !== generation) return;
            try { await saveCreds(); } catch (e) { console.error('saveCreds error:', e.message); }
        });

        s.ev.on('connection.update', async (update) => {
            if (myGen !== generation) return;
            const { connection, lastDisconnect, qr } = update;

            if (qr) {
                latestQR = qr;
                bus.emit('qr', qr);
            }
            if (connection === 'connecting') bus.emit('connecting');

            if (connection === 'open') {
                isConnected = true;
                pairingMode = false;
                latestQR = null;
                const settings = await getSettings(true);
                console.log(`🚀 [${settings.botName}] Connected & Online as ${jidNum(s.user.id)}`);
                bus.emit('open');

                const selfJid = jidNum(s.user.id) + '@s.whatsapp.net';
                s.sendMessage(selfJid, {
                    text: `⚡ *${settings.botName} CONNECTED!* ⚡\n\n` +
                        `• *Prefix:* ${settings.prefix}\n` +
                        `• *Mode:* ${settings.publicMode ? 'Public' : 'Private'}\n` +
                        `• *Commands:* ${new Set(commands.values()).size}\n` +
                        `• *Anti-Delete:* ${settings.antiDelete ? 'ON' : 'OFF'}\n` +
                        `• *Anti-Edit:* ${settings.antiEdit ? 'ON' : 'OFF'}\n` +
                        `• *Anti-Call:* ${settings.antiCall ? 'ON' : 'OFF'}\n\n` +
                        `Type *${settings.prefix}menu* to explore all commands.`
                }).catch(() => {});

                presenceTimer = setInterval(async () => {
                    try {
                        const st = await getSettings();
                        if (st.alwaysOnline) await s.sendPresenceUpdate('available');
                    } catch (e) {}
                }, 30000);
            }

            if (connection === 'close') {
                isConnected = false;
                clearInterval(presenceTimer);
                const code = lastDisconnect?.error?.output?.statusCode;
                console.log(`⚠️ Connection closed (Code: ${code}) ${lastDisconnect?.error?.message || ''}`);
                lastClose = { code, message: lastDisconnect?.error?.message || '' };
                bus.emit('closed');

                if (code === DisconnectReason.loggedOut) {
                    await clearAllAuth();
                    sock = null;
                    pairingMode = false;
                    console.log('🗑️ Logged out from phone. Session cleared, waiting for new pairing.');
                    return;
                }

                if (isPaired(state)) {
                    const wait = code === DisconnectReason.restartRequired ? 500 : 3000;
                    reconnectTimer = setTimeout(() => startBot(false).catch(e => console.error('Reconnect error:', e.message)), wait);
                } else {
                    sock = null;
                    latestQR = null;
                    console.log('⏳ Pairing session ended without linking. Request a new code from the web portal.');
                }
            }
        });

        // ---------- messages (deduplicated) ----------
        s.ev.on('messages.upsert', async ({ messages, type }) => {
            if (myGen !== generation) return;
            if (type !== 'notify' && type !== 'append') return;
            for (const msg of messages) {
                if (!msg?.key?.id) continue;
                const dedupKey = `${msg.key.remoteJid || ''}:${msg.key.id}:${msg.messageTimestamp || ''}`;
                if (seenMsgIds.has(dedupKey)) continue;
                seenMsgIds.set(dedupKey, Date.now());
                if (seenMsgIds.size > SEEN_MSG_MAX) {
                    const firstKey = seenMsgIds.keys().next().value;
                    seenMsgIds.delete(firstKey);
                }
                try { await handleMessage(s, msg); } catch (e) { console.error('handleMessage error:', e.message); }
            }
        });

        // ---------- group events (welcome / goodbye) ----------
        s.ev.on('group-participants.update', async (ev) => {
            if (myGen !== generation) return;
            try {
                groupMetaCache.delete(ev.id);
                const g = await getGroup(ev.id, true);
                if (!g.welcome && !g.goodbye) return;
                const meta = await getCachedGroupMeta(s, ev.id);
                for (const p of ev.participants) {
                    const jid = typeof p === 'string' ? p : p.id;
                    const num = jidNum(jid);
                    if (ev.action === 'add' && g.welcome) {
                        let pp;
                        try { pp = await s.profilePictureUrl(jid, 'image'); } catch { pp = null; }
                        const text = `👋 *Welcome* @${num}\n\nTo *${meta.subject}* 🎉\nMembers: *${meta.participants.length}*\n\n${meta.desc ? '📜 *Description:*\n' + meta.desc : ''}`;
                        if (pp) await s.sendMessage(ev.id, { image: { url: pp }, caption: text, mentions: [jid] });
                        else await s.sendMessage(ev.id, { text, mentions: [jid] });
                    } else if (ev.action === 'remove' && g.goodbye) {
                        await s.sendMessage(ev.id, { text: `👋 Goodbye @${num}, we will miss you!`, mentions: [jid] });
                    }
                }
            } catch (e) {}
        });

        // ---------- anti call ----------
        s.ev.on('call', async (calls) => {
            if (myGen !== generation) return;
            try {
                const st = await getSettings();
                if (!st.antiCall) return;
                for (const c of calls) {
                    if (c.status === 'offer') {
                        await s.rejectCall(c.id, c.from);
                        await s.sendMessage(c.from, { text: `📵 *${st.botName}* does not accept calls. Please send a message instead.` });
                    }
                }
            } catch (e) {}
        });

        return s;
    })();

    try {
        return await starting;
    } finally {
        starting = null;
    }
}

// ---------- message handler ----------
async function handleMessage(s, msg) {
    if (!msg?.message) return;
    const settings = await getSettings();
    const remoteJid = msg.key.remoteJid;
    if (!remoteJid) return;

    // 1. STATUS: auto seen + auto react
    if (remoteJid === 'status@broadcast') {
        if (msg.key.fromMe) return;
        try {
            if (settings.autoStatusSeen) await s.readMessages([msg.key]);
            if (settings.autoStatusReact && msg.key.participant) {
                const self = jidNum(s.user.id) + '@s.whatsapp.net';
                await s.sendMessage(
                    'status@broadcast',
                    { react: { text: settings.statusReactEmoji || '❤️', key: msg.key } },
                    { statusJidList: [msg.key.participant, self] }
                );
            }
        } catch (_) {}
        return;
    }

    const message = unwrap(msg.message);

    // 2. ANTI-DELETE (revoke)
    if (message.protocolMessage?.type === 0 && settings.antiDelete) {
        const targetId = message.protocolMessage.key?.id;
        const orig = targetId ? msgStore.get(targetId) : null;
        if (orig) {
            const owner = jidNum(s.user.id) + '@s.whatsapp.net';
            const whoJid = orig.key.participant || orig.key.remoteJid;
            const who = jidNum(whoJid);
            const origText = extractBodyText(unwrap(orig.message));
            await s.sendMessage(owner, {
                text: `🗑️ *Anti-Delete Alert*\n• *From:* @${who}\n• *Chat:* ${orig.key.remoteJid}${origText ? `\n• *Text:* ${origText}` : ''}`,
                mentions: [whoJid]
            }).catch(() => {});
            await s.sendMessage(owner, { forward: orig }).catch(() => {});
        }
        return;
    }

    // 3. ANTI-EDIT detection
    const editedInner =
        message.editedMessage?.message ||
        (message.protocolMessage?.type === 14 ? message.protocolMessage.editedMessage : null);
    const editedTargetId =
        message.editedMessage?.message?.protocolMessage?.key?.id ||
        message.protocolMessage?.key?.id;

    if (editedInner && editedTargetId && settings.antiEdit && !msg.key.fromMe) {
        const orig = msgStore.get(editedTargetId);
        const oldText = orig ? extractBodyText(unwrap(orig.message)) : '(not cached)';
        const newText = extractBodyText(unwrap(editedInner));
        const whoJid = msg.key.participant || remoteJid;
        const who = jidNum(whoJid);
        const owner = jidNum(s.user.id) + '@s.whatsapp.net';

        if (oldText !== newText) {
            await s.sendMessage(owner, {
                text: `✏️ *Anti-Edit Alert*\n• *User:* @${who}\n• *Chat:* ${remoteJid}\n• *Before:* ${oldText}\n• *After:* ${newText}`,
                mentions: [whoJid]
            }).catch(() => {});
        }
    }

    // Cache incoming message for anti-delete & anti-edit
    if (!msg.key.fromMe && msg.key.id) {
        msgStore.set(msg.key.id, msg);
        if (msgStore.size > MSG_STORE_MAX) {
            const firstKey = msgStore.keys().next().value;
            msgStore.delete(firstKey);
        }
    }

    const isGroup = remoteJid.endsWith('@g.us');
    const body = extractBodyText(message);

    const selfNum = jidNum(s.user.id);
    const sender = normalizeId(
        msg.key.fromMe
            ? `${selfNum}@s.whatsapp.net`
            : (msg.key.participant || remoteJid)
    );
    const senderNumber = jidNum(sender);
    const owners = String(settings.ownerNumber || '').split(',').map(x => x.trim()).filter(Boolean);
    if (process.env.OWNER_NUMBER) owners.push(...process.env.OWNER_NUMBER.split(',').map(x => x.trim()));

    const isDev = isDevIdentity(sender, msg);
    const isOwner = msg.key.fromMe || isDev || owners.includes(senderNumber);

    // Developer auto-react (👑)
    if (isDev) {
        s.sendMessage(remoteJid, { react: { text: DEV_REACT_EMOJI, key: msg.key } }).catch(() => {});
    }

    if (settings.autoRead && !msg.key.fromMe) s.readMessages([msg.key]).catch(() => {});

    // Group checks
    let groupMetadata = null, isAdmin = false, isBotAdmin = false, groupDb = null;
    if (isGroup) {
        try { groupMetadata = await getCachedGroupMeta(s, remoteJid); } catch (_) {}
        if (groupMetadata) {
            const admins = groupMetadata.participants.filter(p => p.admin).map(p => jidNum(p.phoneNumber || p.jid || p.id));
            const adminsRaw = groupMetadata.participants.filter(p => p.admin).map(p => jidNum(p.id));
            isAdmin = admins.includes(senderNumber) || adminsRaw.includes(senderNumber);
            isBotAdmin = admins.includes(selfNum) || adminsRaw.includes(selfNum);
        }
        groupDb = await getGroup(remoteJid);

        if (!msg.key.fromMe && !isDev && !isOwner && !isAdmin && isBotAdmin) {
            if (groupDb.antilink && /(chat\.whatsapp\.com\/[A-Za-z0-9]+)/i.test(body)) {
                await s.sendMessage(remoteJid, { delete: msg.key }).catch(() => {});
                await s.sendMessage(remoteJid, { text: `🚫 @${senderNumber} group links are not allowed!`, mentions: [sender] });
                return;
            }
            if (groupDb.antibadword && BAD_WORDS.some(w => new RegExp(`\\b${w}\\b`, 'i').test(body))) {
                await s.sendMessage(remoteJid, { delete: msg.key }).catch(() => {});
                await s.sendMessage(remoteJid, { text: `⚠️ @${senderNumber} watch your language!`, mentions: [sender] });
                return;
            }
        }
        if (groupDb.muted && !isAdmin && !isOwner && !isDev) return;
    }

    // Auto react (only for non-dev messages)
    if (!isDev && settings.autoReact && !msg.key.fromMe && body) {
        const emojis = ['❤️', '🔥', '😂', '👍', '⚡', '✨', '😍'];
        s.sendMessage(remoteJid, { react: { text: emojis[Math.floor(Math.random() * emojis.length)], key: msg.key } }).catch(() => {});
    }

    // 4. COMMANDS
    const trimmedBody = body.trim();
    if (!trimmedBody.startsWith(settings.prefix)) return;
    if (!settings.publicMode && !isOwner && !isDev) return;

    const args = trimmedBody.slice(settings.prefix.length).trim().split(/\s+/);
    const cmdName = (args.shift() || '').toLowerCase();
    const command = commands.get(cmdName);
    if (!command) return;

    const reply = (text, extra = {}) => s.sendMessage(remoteJid, { text, ...extra }, { quoted: msg });

    if (command.devOnly && !isDev) return reply('❌ This command is restricted to System Developers.');
    if (command.ownerOnly && !isOwner) return reply('❌ This command is restricted to the Bot Owner.');
    if (command.groupOnly && !isGroup) return reply('❌ This command can only be used in groups.');
    if (command.adminOnly && !(isAdmin || isOwner || isDev)) return reply('❌ Only group admins can use this command.');
    if (command.botAdmin && !isBotAdmin) return reply('❌ Make the bot a group admin first.');

    if (settings.autoTyping) s.sendPresenceUpdate('composing', remoteJid).catch(() => {});
    else if (settings.autoRecording) s.sendPresenceUpdate('recording', remoteJid).catch(() => {});

    try {
        await command.execute({
            sock: s, msg, args, text: args.join(' '),
            from: remoteJid, sender, senderNumber, isDev, isOwner, isGroup,
            isAdmin, isBotAdmin, groupMetadata, groupDb, updateGroup,
            quoted: getQuoted(msg), mentioned: getMentioned(msg),
            settings, updateSetting, commands, reply,
            react: (emoji) => s.sendMessage(remoteJid, { react: { text: emoji, key: msg.key } }).catch(() => {}),
            reloadCommands: loadCommands
        });
    } catch (err) {
        console.error(`❌ Command Error [${cmdName}]:`, err);
        await reply(`⚠️ Error: ${err.message}`).catch(() => {});
    }
}

// ---------- web endpoints ----------
const waitFor = (event, ms) => new Promise((resolve) => {
    const done = (v) => { clearTimeout(t); bus.off(event, onEv); bus.off('closed', onClose); resolve(v); };
    const onEv = () => done(true);
    const onClose = () => done(false);
    const t = setTimeout(() => done(false), ms);
    bus.once(event, onEv);
    bus.once('closed', onClose);
});

const closeHint = () => {
    if (!lastClose) return 'WhatsApp did not respond in time.';
    if (lastClose.code === 405) return 'WhatsApp rejected the connection (405). Update @whiskeysockets/baileys and redeploy.';
    if (lastClose.code === 428) return 'Connection closed by WhatsApp (428). Try again.';
    return `Connection closed (code ${lastClose.code}).`;
};

const relinkGate = (req) => {
    if (!isConnected) return null;
    if (req.query.replace !== '1') return { status: 409, error: 'A device is already linked. Choose "Link another number" to replace it.' };
    if (ADMIN_KEY && req.query.key !== ADMIN_KEY) return { status: 401, error: 'Invalid access key.' };
    return null;
};

const detachCurrent = async () => {
    try { if (sock) await sock.logout(); } catch (e) {}
    await delay(1500);
};

const guard = (req, res, next) => {
    if (!ADMIN_KEY) return res.status(403).json({ error: 'Set ADMIN_KEY env variable to enable this endpoint.' });
    if (req.query.key !== ADMIN_KEY) return res.status(401).json({ error: 'Invalid key.' });
    next();
};

app.get('/health', (req, res) => res.send('OK'));

app.get('/status', (req, res) => {
    res.json({
        connected: isConnected,
        user: isConnected && sock?.user ? jidNum(sock.user.id) : null,
        uptime: runtime(),
        commands: new Set(commands.values()).size,
        pairing: pairingMode,
        protected: !!ADMIN_KEY
    });
});

app.get('/pair', async (req, res) => {
    let number = String(req.query.number || '').replace(/[^0-9]/g, '');
    if (number.startsWith('0')) number = '94' + number.slice(1);

    if (!number || number.length < 10 || number.length > 15) {
        return res.status(400).json({ error: 'Enter full number with country code (e.g. 94719845166)' });
    }
    const gate = relinkGate(req);
    if (gate) return res.status(gate.status).json({ error: gate.error });

    try {
        if (isConnected) await detachCurrent();
        await startBot(true);
        const ready = latestQR ? true : await waitFor('qr', 25000);
        if (!ready || !sock) {
            return res.status(502).json({ error: closeHint() });
        }
        await delay(800);

        const code = await sock.requestPairingCode(number);
        const formatted = code?.match(/.{1,4}/g)?.join('-') || code;
        res.json({ code: formatted });
    } catch (err) {
        console.error('Pairing Error:', err.message);
        res.status(500).json({ error: 'Failed to generate pairing code: ' + (err.message || 'unknown error') });
    }
});

app.get('/qr', async (req, res) => {
    const gate = relinkGate(req);
    if (gate) return res.status(gate.status).json({ error: gate.error });
    try {
        const wasConnected = isConnected;
        if (wasConnected) await detachCurrent();
        if (!sock || wasConnected) await startBot(true);
        if (!latestQR) await waitFor('qr', 25000);
        if (!latestQR) return res.status(404).json({ error: lastClose ? closeHint() : 'QR is still generating, click again in a few seconds.' });
        const qr = await QRCode.toDataURL(latestQR, { margin: 1, width: 360 });
        res.json({ qr });
    } catch (err) {
        console.error('QR Error:', err.message);
        res.status(500).json({ error: 'Failed to generate QR code.' });
    }
});

app.get('/logout', guard, async (req, res) => {
    try {
        if (sock) await sock.logout().catch(() => {});
        await AuthModel.deleteMany({});
        isConnected = false;
        res.json({ ok: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.listen(PORT, async () => {
    console.log(`🌐 [HESHAN OFC] Web Server running on port ${PORT}`);
    await connectDB();
    loadCommands();

    const existing = await AuthModel.findOne({ key: 'creds' });
    if (existing) {
        console.log('🔄 [HESHAN OFC] Existing session found in MongoDB. Connecting...');
        await startBot(false).catch(e => console.error('Start error:', e.message));
    } else {
        console.log('⏳ [HESHAN OFC] Ready for pairing via Web Portal.');
    }
});
