const { downloadContentFromMessage } = require('@whiskeysockets/baileys');

const startedAt = Date.now();

const jidNum = (jid = '') => String(jid).split('@')[0].split(':')[0];

const runtime = (ms = Date.now() - startedAt) => {
    let s = Math.floor(ms / 1000);
    const d = Math.floor(s / 86400); s %= 86400;
    const h = Math.floor(s / 3600); s %= 3600;
    const m = Math.floor(s / 60); s %= 60;
    return `${d ? d + 'd ' : ''}${h}h ${m}m ${s}s`;
};

const fetchJson = async (url, opts = {}) => {
    const res = await fetch(url, { signal: AbortSignal.timeout(20000), ...opts });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
};

const fetchText = async (url, opts = {}) => {
    const res = await fetch(url, { signal: AbortSignal.timeout(20000), ...opts });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.text();
};

const getBuffer = async (url) => {
    const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
};

// Unwrap view-once / ephemeral / edited wrappers (loops, so nested wrappers are handled too)
const unwrap = (m) => {
    let cur = m;
    let steps = 0;
    while (cur && steps++ < 8) {
        const next =
            cur.ephemeralMessage?.message ||
            cur.viewOnceMessage?.message ||
            cur.viewOnceMessageV2?.message ||
            cur.viewOnceMessageV2Extension?.message ||
            cur.documentWithCaptionMessage?.message ||
            cur.editedMessage?.message;
        if (!next) break;
        cur = next;
    }
    return cur;
};

// true if the message is a view-once (wrapped OR flagged with viewOnce:true)
const isViewOnce = (m) => {
    if (!m) return false;
    if (m.viewOnceMessage || m.viewOnceMessageV2 || m.viewOnceMessageV2Extension) return true;
    const inner = unwrap(m) || {};
    return Boolean(inner.imageMessage?.viewOnce || inner.videoMessage?.viewOnce || inner.audioMessage?.viewOnce);
};

const mediaTypes = ['imageMessage', 'videoMessage', 'audioMessage', 'stickerMessage', 'documentMessage'];

// Find a media message either on the message itself or in the quoted message
const findMedia = (msg) => {
    const m = unwrap(msg.message);
    const ctx = m?.extendedTextMessage?.contextInfo || m?.imageMessage?.contextInfo || m?.videoMessage?.contextInfo;
    const quoted = unwrap(ctx?.quotedMessage);
    for (const src of [m, quoted]) {
        if (!src) continue;
        for (const t of mediaTypes) {
            if (src[t]) return { type: t, content: src[t] };
        }
    }
    return null;
};

const downloadMedia = async (media) => {
    const stream = await downloadContentFromMessage(media.content, media.type.replace('Message', ''));
    const chunks = [];
    for await (const c of stream) chunks.push(c);
    return Buffer.concat(chunks);
};

const getQuoted = (msg) => {
    const m = unwrap(msg.message);
    const ctx = m?.extendedTextMessage?.contextInfo || m?.imageMessage?.contextInfo || m?.videoMessage?.contextInfo;
    if (!ctx?.quotedMessage) return null;
    return {
        key: { remoteJid: msg.key.remoteJid, id: ctx.stanzaId, participant: ctx.participant, fromMe: false },
        message: unwrap(ctx.quotedMessage),
        sender: ctx.participant,
        text: ctx.quotedMessage.conversation || ctx.quotedMessage.extendedTextMessage?.text || ''
    };
};

const getMentioned = (msg) => {
    const m = unwrap(msg.message);
    const ctx = m?.extendedTextMessage?.contextInfo;
    return ctx?.mentionedJid || [];
};

// Resolve a target user: reply > mention > number in args
const getTarget = (msg, args = []) => {
    const q = getQuoted(msg);
    if (q?.sender) return q.sender;
    const men = getMentioned(msg);
    if (men.length) return men[0];
    const num = (args.join('').match(/\d{7,15}/) || [])[0];
    return num ? num + '@s.whatsapp.net' : null;
};

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

const formatBytes = (b) => {
    if (!b) return '0 B';
    const u = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(b) / Math.log(1024));
    return (b / Math.pow(1024, i)).toFixed(1) + ' ' + u[i];
};

module.exports = {
    jidNum, runtime, fetchJson, fetchText, getBuffer, unwrap, isViewOnce, findMedia,
    downloadMedia, getQuoted, getMentioned, getTarget, sleep, pick, formatBytes
};
