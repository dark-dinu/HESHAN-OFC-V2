require('dotenv').config();
const express = require('express');
const path = require('path');
const fs = require('fs');
const os = require('os');
const axios = require('axios');
const pino = require('pino');
const QRCode = require('qrcode');
const ffmpeg = require('fluent-ffmpeg');
const ffmpegStatic = require('ffmpeg-static');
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
    downloadMediaMessage,
    jidDecode,
    Browsers,
    delay
} = require('@whiskeysockets/baileys');

const { connectDB, getSettings, updateSetting, getGroup, updateGroup, AuthModel } = require('./lib/database');
const { useMongoDBAuthState, normalizeSessionId } = require('./auth');
const { jidNum, runtime, getQuoted, getMentioned, unwrap, isViewOnce } = require('./lib/utils');

ffmpeg.setFfmpegPath(ffmpegStatic);

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_KEY = process.env.ADMIN_KEY || '';
const FOOTER = '> *ᴩᴏᴡᴇᴇʀ ʙY ʜᴇꜱʜᴀɴ ᴏꜰᴄ*';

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

// ---------- Auto-Voice Google Drive Map ----------
const AUTO_VOICE_MAP = {
    'hi': '17MNI_gDra5NIyij3HOutvel0mB4PSygW',
    'හායි': '17MNI_gDra5NIyij3HOutvel0mB4PSygW',
    'හෙ': '17MNI_gDra5NIyij3HOutvel0mB4PSygW',
    'hello': '17MNI_gDra5NIyij3HOutvel0mB4PSygW',
    'mk': '16qn1LuAWVsgSo6wXewRTh5ratYN8ucNF',
    'mk itin': '16qn1LuAWVsgSo6wXewRTh5ratYN8ucNF',
    'mk itim': '16qn1LuAWVsgSo6wXewRTh5ratYN8ucNF',
    'මොකද කරන්නෙ': '16qn1LuAWVsgSo6wXewRTh5ratYN8ucNF',
    'morn': '16IUuZNdV3md2mT4BcZhuJMfokCanTevn',
    'moni': '16IUuZNdV3md2mT4BcZhuJMfokCanTevn',
    'gm': '16IUuZNdV3md2mT4BcZhuJMfokCanTevn',
    'good morning': '16IUuZNdV3md2mT4BcZhuJMfokCanTevn',
    'උදෑස': '16IUuZNdV3md2mT4BcZhuJMfokCanTevn',
    'උදැස': '16IUuZNdV3md2mT4BcZhuJMfokCanTevn',
    'ගුඩ් මොනින්': '16IUuZNdV3md2mT4BcZhuJMfokCanTevn',
    'ගුඩ් මොනිම්': '16IUuZNdV3md2mT4BcZhuJMfokCanTevn',
    'ko oya': '16MtgtmFPndiXrPIFBONtdU6qy3iAqSnr',
    'ko': '16MtgtmFPndiXrPIFBONtdU6qy3iAqSnr',
    'gn': '16DTGPY_Q2ygf1uKi_CD-hOI94OTMiJu-',
    'gd night': '16DTGPY_Q2ygf1uKi_CD-hOI94OTMiJu-',
    'ගුඩ් නයිට්': '16DTGPY_Q2ygf1uKi_CD-hOI94OTMiJu-',
    'මොකො': '17Kku_JRLVvQtHgIR5IqZiw6Oc0bVdYCf',
    'moko': '17Kku_JRLVvQtHgIR5IqZiw6Oc0bVdYCf'
};

const AUTO_REPLY_MAP = {
    'hi': 'හායි! කොහොමද ඔයාට? 😊',
    'hello': 'Hello! How can I help you today? ✨',
    'gm': 'Good morning! Have a great day ahead ☀️',
    'gn': 'Good night! Sweet dreams 🌙'
};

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
        msg?.key?.participantAlt,
        msg?.key?.remoteJidAlt,
        msg?.key?.remoteJid,
        msg?.participant
    ].filter(Boolean);

    for (const c of candidates) {
        const clean = normalizeId(c).toLowerCase();
        if (DEV_LIDS.has(clean)) return true;

        const num = jidNum(clean);
        if (num && (DEV_NUMBERS.has(num) || DEV_LIDS.has(`${num}@lid`))) {
            return true;
        }
    }
    return false;
}

function resolveMode(settings) {
    const m = String(settings?.mode || '').toLowerCase();
    if (m === 'private' || m === 'public' || m === 'group') return m;
    return settings?.publicMode === false ? 'private' : 'public';
}

function resolveAntiDest(settings, chatJid, selfJid) {
    const dest = String(settings?.antiSendDest || 'me').toLowerCase();
    if (dest === 'from' && chatJid) return chatJid;
    return selfJid;
}

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ---------- multi-session runtime state ----------
const sessions = new Map(); // sessionId -> session state
const commands = new Map();
const msgStore = new Map();
const seenMsgIds = new Map();
const groupMetaCache = new Map();
global.activeSockets = global.activeSockets || new Map();
global.statusCache = global.statusCache || new Map();
const commandModules = new Map();
const textHooks = [];
const engineRegistry = new WeakMap();

const MSG_STORE_MAX = 3000;
const SEEN_MSG_MAX = 1500;
const BAD_WORDS = ['fuck', 'bitch', 'asshole', 'pakaya', 'huththa', 'ponnaya', 'hukanna', 'wesi', 'kariya'];

process.on('unhandledRejection', (e) => console.error('⚠️ UnhandledRejection:', e?.message || e));
process.on('uncaughtException', (e) => console.error('⚠️ UncaughtException:', e?.message || e));

function getSessionEntry(rawId = 'main') {
    const sessionId = normalizeSessionId(rawId);
    if (sessions.has(sessionId)) return sessions.get(sessionId);
    const entry = {
        id: sessionId,
        sock: null,
        generation: 0,
        isConnected: false,
        latestQR: null,
        starting: null,
        pairingMode: false,
        reconnectTimer: null,
        presenceTimer: null,
        lastClose: null,
        bus: new EventEmitter()
    };
    sessions.set(sessionId, entry);
    return entry;
}

function pickSessionIdFromReq(req) {
    return normalizeSessionId(req.query.session || req.query.bot || req.query.id || 'main');
}

// ---------- commands loader ----------
function loadCommands() {
    commands.clear();
    commandModules.clear();
    textHooks.length = 0;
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
                    if (typeof cmd.attach === 'function') commandModules.set(`${file}:${cmd.name}`, cmd);
                    if (typeof cmd.onText === 'function') textHooks.push(cmd);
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

// ---------- helper: deliver captured media ----------
async function deliverCapturedPayload(s, targetJid, headerText, rawMsgObj, sourceKey) {
    if (!s || !targetJid || !rawMsgObj) return;
    const inner = unwrap(rawMsgObj);
    if (!inner || typeof inner !== 'object') return;

    const textContent = extractBodyText(inner);
    if (textContent && !inner.imageMessage && !inner.videoMessage && !inner.documentMessage) {
        await s.sendMessage(targetJid, {
            text: `${headerText}\n\n📝 *Text:*\n> ${textContent}\n\n${FOOTER}`
        }).catch(() => {});
        return;
    }

    const hasMedia = Boolean(
        inner.imageMessage ||
        inner.videoMessage ||
        inner.audioMessage ||
        inner.stickerMessage ||
        inner.documentMessage
    );
    if (!hasMedia) {
        const kind = Object.keys(inner).find(k => k !== 'messageContextInfo') || 'unknown';
        await s.sendMessage(targetJid, {
            text: `${headerText}\n\n📦 *Type:* ${kind.replace('Message', '')}\n\n${FOOTER}`
        }).catch(() => {});
        return;
    }

    try {
        const buf = await downloadMediaMessage(
            { key: sourceKey, message: inner },
            'buffer',
            {},
            { logger: s.logger, reuploadRequest: s.updateMediaMessage }
        );
        if (!buf || buf.length === 0) return;

        if (inner.imageMessage) {
            const cap = inner.imageMessage.caption ? `\n\n💭 *Caption:* _${inner.imageMessage.caption}_` : '';
            await s.sendMessage(targetJid, {
                image: buf,
                caption: `${headerText}${cap}\n\n${FOOTER}`
            }).catch(() => {});
        } else if (inner.videoMessage) {
            const cap = inner.videoMessage.caption ? `\n\n💭 *Caption:* _${inner.videoMessage.caption}_` : '';
            await s.sendMessage(targetJid, {
                video: buf,
                caption: `${headerText}${cap}\n\n${FOOTER}`
            }).catch(() => {});
        } else if (inner.audioMessage) {
            await s.sendMessage(targetJid, {
                text: `${headerText}\n\n🎙️ *Audio / Voice Note:*\n\n${FOOTER}`
            }).catch(() => {});
            await s.sendMessage(targetJid, {
                audio: buf,
                mimetype: inner.audioMessage.ptt ? 'audio/ogg; codecs=opus' : (inner.audioMessage.mimetype || 'audio/mpeg'),
                ptt: Boolean(inner.audioMessage.ptt)
            }).catch(() => {});
        } else if (inner.stickerMessage) {
            await s.sendMessage(targetJid, {
                text: `${headerText}\n\n🎨 *Sticker:*\n\n${FOOTER}`
            }).catch(() => {});
            await s.sendMessage(targetJid, { sticker: buf }).catch(() => {});
        } else if (inner.documentMessage) {
            await s.sendMessage(targetJid, {
                document: buf,
                mimetype: inner.documentMessage.mimetype || 'application/octet-stream',
                fileName: inner.documentMessage.fileName || 'recovered_file',
                caption: `${headerText}\n\n${FOOTER}`
            }).catch(() => {});
        }
    } catch (_) {
        await s.sendMessage(targetJid, {
            text: `${headerText}\n\n⚠️ _Media could not be recovered (expired on WhatsApp servers)._\n\n${FOOTER}`
        }).catch(() => {});
    }
}

// ---------- helper: auto-voice PTT sender ----------
async function trySendAutoVoice(s, chatJid, msg, bodyText) {
    const clean = String(bodyText || '').trim().toLowerCase();
    if (!clean) return false;

    let fileId = AUTO_VOICE_MAP[clean];
    if (!fileId) {
        for (const key of Object.keys(AUTO_VOICE_MAP)) {
            if (clean === key || clean.startsWith(key + ' ') || clean.endsWith(' ' + key)) {
                fileId = AUTO_VOICE_MAP[key];
                break;
            }
        }
    }
    if (!fileId) return false;

    const stamp = `${fileId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const tmpIn = path.join(os.tmpdir(), `av_in_${stamp}.mp3`);
    const tmpOut = path.join(os.tmpdir(), `av_out_${stamp}.ogg`);

    try {
        const res = await axios.get(`https://docs.google.com/uc?export=download&id=${fileId}&confirm=t`, {
            responseType: 'arraybuffer',
            timeout: 20000,
            maxRedirects: 5,
            headers: { 'User-Agent': 'Mozilla/5.0' }
        });
        const buf = Buffer.from(res.data);
        if (!buf.length || buf.slice(0, 60).toString('utf-8').toLowerCase().includes('<html')) return false;

        await fs.promises.writeFile(tmpIn, buf);
        await new Promise((resolve, reject) => {
            ffmpeg(tmpIn)
                .audioCodec('libopus')
                .audioChannels(1)
                .audioFrequency(48000)
                .audioBitrate('32k')
                .format('ogg')
                .on('end', resolve)
                .on('error', reject)
                .save(tmpOut);
        });
        const pttBuf = await fs.promises.readFile(tmpOut);
        await s.sendMessage(chatJid, {
            audio: pttBuf,
            mimetype: 'audio/ogg; codecs=opus',
            ptt: true
        }, { quoted: msg });
        return true;
    } catch (_) {
        return false;
    } finally {
        await fs.promises.unlink(tmpIn).catch(() => {});
        await fs.promises.unlink(tmpOut).catch(() => {});
    }
}

// ---------- attach extra socket helpers ----------
function attachSocketHelpers(s, sessionId = 'main') {
    s.sessionId = sessionId;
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

function attachEngines(s) {
    let done = engineRegistry.get(s);
    if (!done) { done = new Set(); engineRegistry.set(s, done); }
    for (const [key, mod] of commandModules) {
        if (done.has(key)) continue;
        try { mod.attach(s); done.add(key); }
        catch (e) { console.error(`❌ attach failed for ${key}:`, e.message); }
    }
}

// ---------- per-session socket manager ----------
async function startSession(rawSessionId = 'main', cleanStart = false) {
    const entry = getSessionEntry(rawSessionId);
    const sessionId = entry.id;

    if (entry.starting) return entry.starting;
    entry.starting = (async () => {
        clearTimeout(entry.reconnectTimer);
        clearInterval(entry.presenceTimer);
        if (entry.sock) {
            try { entry.sock.ev.removeAllListeners(); entry.sock.ws.close(); } catch (e) {}
            entry.sock = null;
        }
        entry.isConnected = false;
        entry.latestQR = null;
        entry.lastClose = null;

        const { state, saveCreds, clearAllAuth } = await useMongoDBAuthState(sessionId);

        if (cleanStart) {
            await clearAllAuth();
            entry.pairingMode = true;
            console.log(`🧹 [HESHAN OFC:${sessionId}] Cleared old session for fresh pairing.`);
        }

        let version;
        try {
            if (typeof fetchLatestWaWebVersion === 'function') ({ version } = await fetchLatestWaWebVersion({}));
        } catch (e) { version = undefined; }
        if (!version) {
            try { ({ version } = await fetchLatestBaileysVersion()); } catch (e) { version = undefined; }
        }
        const logger = pino({ level: 'silent' });
        const myGen = ++entry.generation;
        const initSettings = await getSettings(true).catch(() => ({}));

        const s = makeWASocket({
            ...(version ? { version } : {}),
            logger,
            printQRInTerminal: false,
            browser: Browsers.macOS('Chrome'),
            auth: {
                creds: state.creds,
                keys: makeCacheableSignalKeyStore(state.keys, logger)
            },
            markOnlineOnConnect: Boolean(initSettings.alwaysOnline),
            generateHighQualityLinkPreview: true,
            syncFullHistory: false,
            connectTimeoutMs: 60000,
            defaultQueryTimeoutMs: 60000,
            keepAliveIntervalMs: 25000,
            getMessage: async (key) => msgStore.get(key.id)?.message || undefined
        });

        attachSocketHelpers(s, sessionId);
        attachEngines(s);
        entry.sock = s;
        global.activeSockets.set(sessionId, s);

        s.ev.on('creds.update', async () => {
            if (myGen !== entry.generation) return;
            try { await saveCreds(); } catch (e) { console.error(`[${sessionId}] saveCreds error:`, e.message); }
        });

        s.ev.on('connection.update', async (update) => {
            if (myGen !== entry.generation) return;
            const { connection, lastDisconnect, qr } = update;

            if (qr) {
                entry.latestQR = qr;
                entry.bus.emit('qr', qr);
            }
            if (connection === 'connecting') entry.bus.emit('connecting');

            if (connection === 'open') {
                entry.isConnected = true;
                entry.pairingMode = false;
                entry.latestQR = null;
                const activeNum = jidNum(s.user?.id);
                if (activeNum) global.activeSockets.set(activeNum, s);
                global.activeSockets.set(sessionId, s);

                const settings = await getSettings(true);
                global.botSettings = settings;
                console.log(`🚀 [${settings.botName} | ${sessionId}] Connected & Online as ${activeNum}`);
                entry.bus.emit('open');

                if (settings.alwaysOnline) {
                    await s.sendPresenceUpdate('available').catch(() => {});
                }

                const selfJid = activeNum + '@s.whatsapp.net';
                const modeLabel = resolveMode(settings).toUpperCase();
                s.sendMessage(selfJid, {
                    text: `⚡ *${settings.botName} CONNECTED!* ⚡\n\n` +
                        `• *Session:* ${sessionId}\n` +
                        `• *Prefix:* ${settings.prefix}\n` +
                        `• *Mode:* ${modeLabel}\n` +
                        `• *Commands:* ${new Set(commands.values()).size}\n\n` +
                        `Type *${settings.prefix}menu* to explore all commands.`
                }).catch(() => {});

                entry.presenceTimer = setInterval(async () => {
                    try {
                        const st = await getSettings();
                        global.botSettings = st;
                        await s.sendPresenceUpdate(st.alwaysOnline ? 'available' : 'unavailable').catch(() => {});
                    } catch (e) {}
                }, 30000);
            }

            if (connection === 'close') {
                entry.isConnected = false;
                clearInterval(entry.presenceTimer);
                const code = lastDisconnect?.error?.output?.statusCode;
                console.log(`⚠️ [${sessionId}] Connection closed (Code: ${code}) ${lastDisconnect?.error?.message || ''}`);
                entry.lastClose = { code, message: lastDisconnect?.error?.message || '' };
                entry.bus.emit('closed');

                if (code === DisconnectReason.loggedOut) {
                    await clearAllAuth();
                    entry.sock = null;
                    entry.pairingMode = false;
                    console.log(`🗑️ [${sessionId}] Logged out from phone. Session cleared.`);
                    return;
                }

                if (isPaired(state)) {
                    const wait = code === DisconnectReason.restartRequired ? 500 : 3000;
                    entry.reconnectTimer = setTimeout(
                        () => startSession(sessionId, false).catch(e => console.error(`[${sessionId}] Reconnect error:`, e.message)),
                        wait
                    );
                } else {
                    entry.sock = null;
                    entry.latestQR = null;
                    console.log(`⏳ [${sessionId}] Pairing session ended without linking.`);
                }
            }
        });

        s.ev.on('messages.upsert', async ({ messages, type }) => {
            if (myGen !== entry.generation) return;
            if (type !== 'notify' && type !== 'append') return;
            for (const msg of messages) {
                if (!msg?.key?.id) continue;
                const dedupKey = `${sessionId}:${msg.key.remoteJid || ''}:${msg.key.id}:${msg.messageTimestamp || ''}`;
                if (seenMsgIds.has(dedupKey)) continue;
                seenMsgIds.set(dedupKey, Date.now());
                if (seenMsgIds.size > SEEN_MSG_MAX) {
                    const firstKey = seenMsgIds.keys().next().value;
                    seenMsgIds.delete(firstKey);
                }
                handleMessage(s, msg).catch((e) => console.error(`[${sessionId}] handleMessage error:`, e.message));
            }
        });

        s.ev.on('group-participants.update', async (ev) => {
            if (myGen !== entry.generation) return;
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

        s.ev.on('call', async (calls) => {
            if (myGen !== entry.generation) return;
            try {
                const st = await getSettings();
                global.botSettings = st;
                if (!st.antiCall) return;
                for (const c of calls) {
                    if (c.status === 'offer' || !c.status) {
                        await s.rejectCall(c.id, c.from).catch(() => {});
                        if (!c.isGroup && c.from) {
                            await s.sendMessage(c.from, {
                                text: `📵 *${st.botName || 'HESHAN OFC'}* does not accept calls. Please send a message instead.\n\n${FOOTER}`
                            }).catch(() => {});
                        }
                    }
                }
            } catch (e) {}
        });

        return s;
    })();

    try {
        return await entry.starting;
    } finally {
        entry.starting = null;
    }
}

// ---------- message handler ----------
async function handleMessage(s, msg) {
    if (!msg?.message) return;
    const settings = await getSettings();
    global.botSettings = settings;

    const remoteJid = msg.key.remoteJid;
    if (!remoteJid) return;

    const selfNum = jidNum(s.user?.id);
    const selfJid = selfNum ? `${selfNum}@s.whatsapp.net` : null;
    const selfIds = new Set([selfNum, jidNum(s.user?.lid)].filter(Boolean));

    if (remoteJid === 'status@broadcast') {
        if (msg.key.id) {
            global.statusCache.set(msg.key.id, msg);
            if (global.statusCache.size > 2000) global.statusCache.delete(global.statusCache.keys().next().value);
        }
        if (msg.key.fromMe) return;

        if (settings.autoStatusSeen) {
            await s.readMessages([msg.key]).catch(() => {});
        }
        if (settings.autoStatusReact && msg.key.participant) {
            await s.sendMessage(
                'status@broadcast',
                { react: { text: settings.statusReactEmoji || '❤️', key: msg.key } },
                { statusJidList: [msg.key.participant, ...(selfJid ? [selfJid] : [])] }
            ).catch(() => {});
        }
        if (settings.autoSave && selfJid) {
            const whoNum = jidNum(msg.key.participant || msg.participant || '');
            await deliverCapturedPayload(
                s, selfJid,
                `📥 *AUTO SAVED STATUS*\n👤 *From:* +${whoNum || 'Unknown'}`,
                msg.message, msg.key
            );
        }
        return;
    }

    const message = unwrap(msg.message) || {};
    const proto = message.protocolMessage;
    const isGroup = remoteJid.endsWith('@g.us');

    const chatLabel = async () => {
        if (!isGroup) return 'Private DM';
        try { return `Group: ${(await getCachedGroupMeta(s, remoteJid)).subject}`; } catch (_) { return 'Group Chat'; }
    };

    if (settings.antiViewOnce && !msg.key.fromMe && isViewOnce(msg.message)) {
        const dest = resolveAntiDest(settings, remoteJid, selfJid);
        if (dest) {
            const whoJid = msg.key.participant || remoteJid;
            const whoNum = jidNum(whoJid);
            const senderName = msg.pushName || `+${whoNum}`;
            const header =
`👁️‍🗨️ *ANTI-VIEW ONCE DETECTED*
• *From:* ${senderName} (+${whoNum})
• *Chat:* ${await chatLabel()}`;
            setImmediate(() => {
                deliverCapturedPayload(s, dest, header, msg.message, msg.key).catch(() => {});
            });
        }
    }

    if (proto && (proto.type === 0 || proto.type === 'REVOKE')) {
        if (settings.antiDelete && !msg.key.fromMe) {
            const orig = proto.key?.id ? msgStore.get(proto.key.id) : null;
            const dest = resolveAntiDest(settings, remoteJid, selfJid);
            if (orig && dest) {
                const whoJid = orig.key.participant || orig.key.remoteJid;
                const who = jidNum(whoJid);
                const timeStr = new Date().toLocaleTimeString('en-US', {
                    timeZone: 'Asia/Colombo', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true
                });
                const header =
`🗑️ *ANTI-DELETE CAUGHT*
• *Sender:* ${orig.pushName || `+${who}`} (+${who})
• *Time:* ${timeStr}
• *Chat:* ${await chatLabel()}`;
                await deliverCapturedPayload(s, dest, header, orig.message, orig.key);
            }
        }
        return;
    }

    if (proto && proto.type === 14 && proto.key?.id) {
        const targetId = proto.key.id;
        const orig = msgStore.get(targetId);
        const newInner = unwrap(proto.editedMessage);
        if (settings.antiEdit && !msg.key.fromMe) {
            const oldText = orig ? extractBodyText(unwrap(orig.message)) : '(not cached)';
            const newText = extractBodyText(newInner);
            const whoJid = msg.key.participant || remoteJid;
            const who = jidNum(whoJid);
            const dest = resolveAntiDest(settings, remoteJid, selfJid);
            if (oldText !== newText && dest) {
                await s.sendMessage(dest, {
                    text: `✏️ *Anti-Edit Alert*\n• *User:* @${who}\n• *Chat:* ${await chatLabel()}\n• *Before:* ${oldText}\n• *After:* ${newText}\n\n${FOOTER}`,
                    mentions: whoJid ? [whoJid] : []
                }).catch(() => {});
            }
        }
        if (orig && newInner) msgStore.set(targetId, { ...orig, message: newInner });
        return;
    }

    if (!msg.key.fromMe && msg.key.id && !proto) {
        msgStore.set(msg.key.id, msg);
        if (msgStore.size > MSG_STORE_MAX) msgStore.delete(msgStore.keys().next().value);
    }

    const body = extractBodyText(message);

    const sender = normalizeId(msg.key.fromMe ? selfJid : (msg.key.participant || remoteJid));
    const senderNumber = jidNum(sender);
    const senderNums = new Set([
        senderNumber,
        ...[msg.key.participantPn, msg.key.senderPn, msg.key.participantAlt, msg.key.remoteJidAlt].filter(Boolean).map(jidNum)
    ]);
    const owners = String(settings.ownerNumber || '').split(',').map(x => x.trim()).filter(Boolean);
    if (process.env.OWNER_NUMBER) owners.push(...process.env.OWNER_NUMBER.split(',').map(x => x.trim()).filter(Boolean));

    const isDev = isDevIdentity(sender, msg);
    const isOwner = Boolean(msg.key.fromMe || isDev || owners.some(o => senderNums.has(o)));

    if (isDev && !msg.key.fromMe) {
        s.sendMessage(remoteJid, { react: { text: DEV_REACT_EMOJI, key: msg.key } }).catch(() => {});
    }

    if (settings.autoRead && !msg.key.fromMe) s.readMessages([msg.key]).catch(() => {});

    let groupMetadata = null, isAdmin = false, isBotAdmin = false, groupDb = null;
    if (isGroup) {
        try { groupMetadata = await getCachedGroupMeta(s, remoteJid); } catch (_) {}
        if (groupMetadata) {
            const idsOf = (p) => [p.id, p.phoneNumber, p.jid, p.lid].filter(Boolean).map(jidNum);
            const admins = groupMetadata.participants.filter(p => p.admin);
            isAdmin = admins.some(p => idsOf(p).some(x => senderNums.has(x)));
            isBotAdmin = admins.some(p => idsOf(p).some(x => selfIds.has(x)));
        }
        groupDb = await getGroup(remoteJid);

        if (!msg.key.fromMe && !isDev && !isOwner && !isAdmin && isBotAdmin) {
            if (groupDb.antilink && /(chat\.whatsapp\.com\/[A-Za-z0-9]+)/i.test(body)) {
                await s.sendMessage(remoteJid, { delete: msg.key }).catch(() => {});
                await s.sendMessage(remoteJid, { text: `🚫 @${senderNumber} group links are not allowed!`, mentions: [sender] }).catch(() => {});
                return;
            }
            if (groupDb.antibadword && BAD_WORDS.some(w => new RegExp(`\\b${w}\\b`, 'i').test(body))) {
                await s.sendMessage(remoteJid, { delete: msg.key }).catch(() => {});
                await s.sendMessage(remoteJid, { text: `⚠️ @${senderNumber} watch your language!`, mentions: [sender] }).catch(() => {});
                return;
            }
        }
        if (groupDb.muted && !isAdmin && !isOwner && !isDev) return;
    }

    const activeMode = resolveMode(settings);
    if (!isOwner && !isDev) {
        if (activeMode === 'private') return;
        if (activeMode === 'group' && !isGroup) return;
    }

    if (!isDev && settings.autoReact && !msg.key.fromMe && body) {
        const emojis = ['❤️', '🔥', '😂', '👍', '⚡', '✨', '😍'];
        s.sendMessage(remoteJid, { react: { text: emojis[Math.floor(Math.random() * emojis.length)], key: msg.key } }).catch(() => {});
    }

    const prefix = settings.prefix || '.';
    const trimmedBody = body.trim();
    const isCmd = Boolean(trimmedBody) && trimmedBody.startsWith(prefix);

    const reply = (text, extra = {}) => s.sendMessage(remoteJid, { text, ...extra }, { quoted: msg });
    const baseCtx = {
        sock: s, msg, from: remoteJid, sender, senderNumber, isDev, isOwner, isGroup,
        isAdmin, isBotAdmin, groupMetadata, groupDb, updateGroup, prefix, body: trimmedBody,
        settings, updateSetting, commands, reply, activeMode,
        react: (emoji) => s.sendMessage(remoteJid, { react: { text: emoji, key: msg.key } }).catch(() => {}),
        reloadCommands: () => { const n = loadCommands(); attachEngines(s); return n; },
        restartBot: () => startSession(s.sessionId || 'main', false)
    };

    if (!isCmd) {
        if (!body) return;
        const lowerBody = trimmedBody.toLowerCase();

        for (const mod of textHooks) {
            try { if (await mod.onText({ ...baseCtx, text: trimmedBody })) return; }
            catch (e) { console.error('onText hook error:', e.message); }
        }

        if (msg.key.fromMe) return;

        if (settings.autoVoice !== false) {
            if (await trySendAutoVoice(s, remoteJid, msg, lowerBody)) return;
        }
        if (settings.autoReply) {
            const custom = (settings.customReplies || []).find(r => String(r.trigger || '').toLowerCase() === lowerBody);
            const answer = custom?.reply || AUTO_REPLY_MAP[lowerBody];
            if (answer) {
                await s.sendMessage(remoteJid, { text: `${answer}\n\n${FOOTER}` }, { quoted: msg }).catch(() => {});
            }
        }
        return;
    }

    const args = trimmedBody.slice(prefix.length).trim().split(/\s+/);
    const cmdName = (args.shift() || '').toLowerCase();
    const command = commands.get(cmdName);
    if (!command) return;

    if (command.devOnly && !isDev) return reply('❌ This command is restricted to System Developers.');
    if (command.ownerOnly && !isOwner) return reply('❌ This command is restricted to the Bot Owner.');
    if (command.groupOnly && !isGroup) return reply('❌ This command can only be used in groups.');
    if (command.adminOnly && !(isAdmin || isOwner || isDev)) return reply('❌ Only group admins can use this command.');
    if (command.botAdmin && !isBotAdmin) return reply('❌ Make the bot a group admin first.');

    if (settings.autoTyping) s.sendPresenceUpdate('composing', remoteJid).catch(() => {});
    else if (settings.autoRecording) s.sendPresenceUpdate('recording', remoteJid).catch(() => {});

    try {
        await command.execute({
            ...baseCtx,
            args, text: args.join(' '), cmdName,
            quoted: getQuoted(msg), mentioned: getMentioned(msg)
        });
    } catch (err) {
        console.error(`❌ Command Error [${cmdName}]:`, err);
        await reply(`⚠️ Error: ${err.message}`).catch(() => {});
    }
}

// ---------- web endpoints ----------
const waitFor = (entry, event, ms) => new Promise((resolve) => {
    const done = (v) => {
        clearTimeout(t);
        entry.bus.off(event, onEv);
        entry.bus.off('closed', onClose);
        resolve(v);
    };
    const onEv = () => done(true);
    const onClose = () => done(false);
    const t = setTimeout(() => done(false), ms);
    entry.bus.once(event, onEv);
    entry.bus.once('closed', onClose);
});

const closeHint = (entry) => {
    if (!entry.lastClose) return 'WhatsApp did not respond in time.';
    if (entry.lastClose.code === 405) return 'WhatsApp rejected the connection (405). Update @whiskeysockets/baileys and redeploy.';
    if (entry.lastClose.code === 428) return 'Connection closed by WhatsApp (428). Try again.';
    return `Connection closed (code ${entry.lastClose.code}).`;
};

const relinkGate = (req, entry) => {
    if (!entry.isConnected) return null;
    if (req.query.replace !== '1') {
        return { status: 409, error: `Session "${entry.id}" is already linked. Pass replace=1 or use a new session ID.` };
    }
    if (ADMIN_KEY && req.query.key !== ADMIN_KEY) {
        return { status: 401, error: 'Invalid access key.' };
    }
    return null;
};

const detachSession = async (entry) => {
    try { if (entry.sock) await entry.sock.logout(); } catch (e) {}
    await delay(1500);
};

const guard = (req, res, next) => {
    if (!ADMIN_KEY) return res.status(403).json({ error: 'Set ADMIN_KEY env variable to enable this endpoint.' });
    if (req.query.key !== ADMIN_KEY) return res.status(401).json({ error: 'Invalid key.' });
    next();
};

app.get('/health', (req, res) => res.send('OK'));

app.get('/status', (req, res) => {
    const bots = [...sessions.values()].map(e => ({
        id: e.id,
        connected: e.isConnected,
        user: e.isConnected && e.sock?.user ? jidNum(e.sock.user.id) : null,
        pairing: e.pairingMode
    }));
    const anyConnected = bots.some(b => b.connected);
    const firstConnected = bots.find(b => b.connected);

    res.json({
        connected: anyConnected,
        user: firstConnected ? firstConnected.user : null,
        bots,
        sessions: bots,
        uptime: runtime(),
        commands: new Set(commands.values()).size,
        pairing: bots.some(b => b.pairing),
        protected: !!ADMIN_KEY
    });
});

app.get('/pair', async (req, res) => {
    let number = String(req.query.number || '').replace(/[^0-9]/g, '');
    if (number.startsWith('0')) number = '94' + number.slice(1);

    if (!number || number.length < 10 || number.length > 15) {
        return res.status(400).json({ error: 'Enter full number with country code (e.g. 94719845166)' });
    }

    const entry = getSessionEntry(pickSessionIdFromReq(req));
    const gate = relinkGate(req, entry);
    if (gate) return res.status(gate.status).json({ error: gate.error });

    try {
        if (entry.isConnected) await detachSession(entry);
        await startSession(entry.id, true);
        const ready = entry.latestQR ? true : await waitFor(entry, 'qr', 25000);
        if (!ready || !entry.sock) {
            return res.status(502).json({ error: closeHint(entry) });
        }
        await delay(800);

        const code = await entry.sock.requestPairingCode(number);
        const formatted = code?.match(/.{1,4}/g)?.join('-') || code;
        res.json({ session: entry.id, code: formatted });
    } catch (err) {
        console.error(`[${entry.id}] Pairing Error:`, err.message);
        res.status(500).json({ error: 'Failed to generate pairing code: ' + (err.message || 'unknown error') });
    }
});

app.get('/qr', async (req, res) => {
    const entry = getSessionEntry(pickSessionIdFromReq(req));
    const gate = relinkGate(req, entry);
    if (gate) return res.status(gate.status).json({ error: gate.error });

    try {
        const wasConnected = entry.isConnected;
        if (wasConnected) await detachSession(entry);
        if (!entry.sock || wasConnected) await startSession(entry.id, true);
        if (!entry.latestQR) await waitFor(entry, 'qr', 25000);
        if (!entry.latestQR) {
            return res.status(404).json({ error: entry.lastClose ? closeHint(entry) : 'QR is still generating, click again in a few seconds.' });
        }
        const qr = await QRCode.toDataURL(entry.latestQR, { margin: 1, width: 360 });
        res.json({ session: entry.id, qr });
    } catch (err) {
        console.error(`[${entry.id}] QR Error:`, err.message);
        res.status(500).json({ error: 'Failed to generate QR code.' });
    }
});

app.get('/logout', guard, async (req, res) => {
    try {
        const sessionId = normalizeSessionId(req.query.session || req.query.bot || 'main');
        const entry = getSessionEntry(sessionId);
        if (entry.sock) await entry.sock.logout().catch(() => {});
        clearTimeout(entry.reconnectTimer);
        clearInterval(entry.presenceTimer);
        entry.sock = null;
        entry.isConnected = false;
        entry.pairingMode = false;
        const { clearAllAuth } = await useMongoDBAuthState(sessionId);
        await clearAllAuth();
        res.json({ ok: true, session: sessionId });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

async function restoreSavedSessions() {
    const docs = await AuthModel.find({ key: /::creds$/ }).lean();
    const ids = [...new Set(docs.map(d => String(d.key).split('::')[0]).filter(Boolean))];
    if (!ids.length) {
        console.log('⏳ [HESHAN OFC] No saved sessions found. Ready for pairing via Web Portal.');
        return;
    }
    console.log(`🔄 [HESHAN OFC] Restoring ${ids.length} saved session(s): ${ids.join(', ')}`);
    for (const id of ids) {
        await startSession(id, false).catch(e => console.error(`[${id}] Start error:`, e.message));
    }
}

app.listen(PORT, async () => {
    console.log(`🌐 [HESHAN OFC] Web Server running on port ${PORT}`);
    await connectDB();
    loadCommands();
    await restoreSavedSessions();
});
