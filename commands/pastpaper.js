const axios = require('axios');

const API_KEY = process.env.CHAMA_API_KEY || 'chama_api_9c55e3c6d014abbdf65054f9046a920b';
const BASE_URL = 'https://api.chamindu.site/api/v1/pastpapers';
const FOOTER = '> *ᴩᴏᴡᴇᴇʀ ʙY ʜᴇꜱʜᴀɴ ᴏꜰᴄ*';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36';

// Key format: `${botKey}:${chatId}:${listMsgId}` -> { items, query, at }
const pendingByMsg = new Map();
const boundSockets = new WeakSet();

const SUBJECT_ALIASES = [
    { match: ['combined maths', 'combined math', 'maths', 'math', 'කම්බයින්ඩ්', 'සංයුක්ත ගණිතය', 'සංයුක්ත'], subject: 'combined-maths', terms: ['combined maths', 'a/l combined maths'] },
    { match: ['pure maths', 'pure math', 'ශුද්ධ ගණිතය'], subject: 'pure-maths', terms: ['pure maths', 'combined maths'] },
    { match: ['applied maths', 'applied math', 'ව්‍යවහාරික ගණිතය'], subject: 'applied-maths', terms: ['applied maths', 'combined maths'] },
    { match: ['physics', 'phy', 'භෞතික විද්‍යාව', 'පිසික්ස්', 'භෞතික'], subject: 'physics', terms: ['physics', 'a/l physics'] },
    { match: ['chemistry', 'chem', 'රසායන විද්‍යාව', 'කෙමිස්ට්‍රි', 'රසායන'], subject: 'chemistry', terms: ['chemistry', 'a/l chemistry'] },
    { match: ['biology', 'bio', 'ජීව විද්‍යාව', 'බයෝ', 'ජීව'], subject: 'biology', terms: ['biology', 'a/l biology'] },
    { match: ['science', 'sci', 'විද්‍යාව', 'සයන්ස්', 'විද්‍යා'], subject: 'science', terms: ['science', 'o/l science'] },
    { match: ['mathematics', 'math', 'ගණිතය', 'මැත්ස්', 'ගණිත'], subject: 'mathematics', terms: ['mathematics', 'o/l mathematics'] },
    { match: ['ict', 'information technology', 'it', 'තොරතුරු තාක්ෂණය', 'තොරතුරු', 'අයිසීටී'], subject: 'ict', terms: ['ict', 'information and communication technology'] },
    { match: ['history', 'his', 'ඉතිහාසය', 'හිස්ට්‍රි', 'ඉතිහාස'], subject: 'history', terms: ['history', 'o/l history'] },
    { match: ['english', 'eng', 'ඉංග්‍රීසි', 'ඉංග්‍රීසි භාෂාව'], subject: 'english', terms: ['english', 'o/l english'] },
    { match: ['sinhala', 'sin', 'සිංහල', 'සිංහල භාෂාව', 'සිංහල සාහිත්‍යය'], subject: 'sinhala', terms: ['sinhala', 'sinhala language'] },
    { match: ['buddhism', 'buddhist', 'බුද්ධ ධර්මය', 'බුද්ධාගම', 'බුද්ධ'], subject: 'buddhism', terms: ['buddhism', 'buddhist civilization'] },
    { match: ['geography', 'geo', 'භූගෝල විද්‍යාව', 'භූගෝල'], subject: 'geography', terms: ['geography'] },
    { match: ['accounting', 'acc', 'ගිණුම්කරණය', 'ගිණුම්'], subject: 'accounting', terms: ['accounting'] },
    { match: ['economics', 'econ', 'ආර්ථික විද්‍යාව', 'ආර්ථිකය', 'ඉකොන්'], subject: 'economics', terms: ['economics'] },
    { match: ['business studies', 'commerce', 'bs', 'ව්‍යාපාර අධ්‍යයනය', 'වාණිජ්‍යය', 'ව්‍යාපාර'], subject: 'business-studies', terms: ['business studies', 'commerce'] },
    { match: ['media', 'mass media', 'මාධ්‍ය', 'ජනමාධ්‍ය', 'මීඩියා'], subject: 'media', terms: ['media', 'communication and media studies'] },
    { match: ['agri', 'agriculture', 'කෘෂිකර්මය', 'කෘෂි විද්‍යාව', 'කෘෂි'], subject: 'agriculture', terms: ['agriculture'] },
    { match: ['engineering technology', 'et', 'ඉංජිනේරු තාක්ෂණය'], subject: 'engineering-technology', terms: ['engineering technology', 'et'] },
    { match: ['biosystems technology', 'bst', 'ජෛව පද්ධති තාක්ෂණය'], subject: 'biosystems-technology', terms: ['biosystems technology', 'bst'] },
    { match: ['sft', 'science for technology', 'තාක්ෂණවේදය'], subject: 'science-for-technology', terms: ['science for technology', 'sft'] },
    { match: ['tamil', 'දෙමළ', 'දෙමළ භාෂාව'], subject: 'tamil', terms: ['tamil'] }
];

function getBotKey(sock) {
    const num = String(sock?.user?.id || '').split(':')[0].split('@')[0];
    const lid = String(sock?.user?.lid || '').split(':')[0].split('@')[0];
    return sock?.sessionId || num || lid || 'default';
}

function getQuotedContext(msg) {
    const m = msg?.message?.ephemeralMessage?.message || msg?.message;
    const ctx =
        m?.extendedTextMessage?.contextInfo ||
        m?.imageMessage?.contextInfo ||
        m?.videoMessage?.contextInfo ||
        m?.documentMessage?.contextInfo ||
        null;
    return {
        stanzaId: ctx?.stanzaId || null,
        participant: ctx?.participant || null
    };
}

function isMessageFromThisBot(sock, participantJid) {
    if (!participantJid) return false;
    const pNum = String(participantJid).split(':')[0].split('@')[0];
    const selfNum = String(sock?.user?.id || '').split(':')[0].split('@')[0];
    const selfLid = String(sock?.user?.lid || '').split(':')[0].split('@')[0];
    return Boolean(pNum && ((selfNum && pNum === selfNum) || (selfLid && pNum === selfLid)));
}

function normalizeQuery(rawInput) {
    const raw = String(rawInput || '').trim();
    const lower = raw.toLowerCase();

    let level = null;
    if (/\b(a\/?l|advance(d)?\s*level|උසස්\s*පෙළ)\b/i.test(raw)) level = 'al';
    else if (/\b(o\/?l|ordinary\s*level|සාමාන්‍ය\s*පෙළ)\b/i.test(raw)) level = 'ol';

    const yearMatch = raw.match(/\b(19\d\d|20\d\d)\b/);
    const year = yearMatch ? yearMatch[1] : null;

    let medium = null;
    if (/\b(sinhala|සිංහල)\b/i.test(raw)) medium = 'sinhala';
    else if (/\b(english|eng|ඉංග්‍රීසි)\b/i.test(raw)) medium = 'english';
    else if (/\b(tamil|දෙමළ)\b/i.test(raw)) medium = 'tamil';

    let matchedAlias = null;
    for (const entry of SUBJECT_ALIASES) {
        if (entry.match.some(m => lower.includes(m.toLowerCase()))) {
            matchedAlias = entry;
            break;
        }
    }

    const cleanedText = raw
        .replace(/\b(a\/?l|o\/?l|advance(d)?\s*level|ordinary\s*level|paper|past\s*paper|model\s*paper|sinhala|english|tamil|medium|සිංහල|ඉංග්‍රීසි|දෙමළ|පේපර්|ප්‍රශ්න\s*පත්‍ර|උසස්\s*පෙළ|සාමාන්‍ය\s*පෙළ)\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    const searchQueries = [];
    if (matchedAlias) {
        for (const t of matchedAlias.terms) {
            searchQueries.push([year, t, medium].filter(Boolean).join(' ').trim());
        }
    }
    if (cleanedText) {
        searchQueries.push(cleanedText);
    }
    if (raw && !searchQueries.includes(raw)) {
        searchQueries.push(raw);
    }

    return {
        raw,
        level,
        year,
        medium,
        subjectSlug: matchedAlias?.subject || cleanedText.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
        searchQueries: [...new Set(searchQueries.filter(Boolean))]
    };
}

function normalizePaperItems(payload) {
    const rawList =
        (Array.isArray(payload) ? payload : null) ||
        (Array.isArray(payload?.result) ? payload.result : null) ||
        (Array.isArray(payload?.result?.papers) ? payload.result.papers : null) ||
        (Array.isArray(payload?.result?.items) ? payload.result.items : null) ||
        (Array.isArray(payload?.result?.data) ? payload.result.data : null) ||
        (Array.isArray(payload?.data) ? payload.data : null) ||
        (Array.isArray(payload?.papers) ? payload.papers : null) ||
        [];

    return rawList
        .map((item, idx) => {
            if (typeof item === 'string') {
                const isUrl = /^https?:\/\//i.test(item);
                return {
                    title: isUrl ? item.split('/').filter(Boolean).pop()?.replace(/[-_]+/g, ' ') || `Paper ${idx + 1}` : item,
                    url: isUrl ? item : '',
                    year: '',
                    medium: ''
                };
            }
            const title =
                item?.title ||
                item?.name ||
                item?.paper ||
                item?.subject ||
                `Past Paper ${idx + 1}`;
            const url =
                item?.url ||
                item?.link ||
                item?.href ||
                item?.paper_url ||
                item?.page_url ||
                item?.download_url ||
                item?.downloadUrl ||
                '';
            const year = item?.year || item?.date || '';
            const medium = item?.medium || item?.language || '';
            return { title: String(title).trim(), url: String(url).trim(), year: String(year), medium: String(medium) };
        })
        .filter(x => x.title || x.url);
}

function scoreRelevance(item, parsed) {
    const hay = `${item.title} ${item.url} ${item.year} ${item.medium}`.toLowerCase();
    let score = 0;

    if (parsed.year && hay.includes(parsed.year)) score += 10;
    if (parsed.medium && hay.includes(parsed.medium)) score += 6;
    if (parsed.level === 'al' && (hay.includes('a-l') || hay.includes('a/l') || hay.includes('advanced'))) score += 5;
    if (parsed.level === 'ol' && (hay.includes('o-l') || hay.includes('o/l') || hay.includes('ordinary'))) score += 5;

    for (const q of parsed.searchQueries) {
        const words = q.toLowerCase().split(/\s+/).filter(w => w.length > 2);
        for (const w of words) {
            if (hay.includes(w)) score += 3;
        }
    }
    return score;
}

async function searchPastPapers(parsed) {
    const collected = [];
    const seenUrls = new Set();

    const addItems = (items) => {
        for (const it of items) {
            const key = it.url || it.title.toLowerCase();
            if (!key || seenUrls.has(key)) continue;
            seenUrls.add(key);
            collected.push(it);
        }
    };

    const subjectCandidates = [...new Set([
        parsed.subjectSlug,
        parsed.searchQueries[0]?.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
        parsed.raw.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
    ].filter(Boolean))];

    const endpoints = [];
    for (const sub of subjectCandidates) {
        endpoints.push(`${BASE_URL}/ol?subject=${encodeURIComponent(sub)}&api_key=${API_KEY}`);
        endpoints.push(`${BASE_URL}/al?subject=${encodeURIComponent(sub)}&api_key=${API_KEY}`);
    }
    for (const q of parsed.searchQueries) {
        endpoints.push(`${BASE_URL}/search?q=${encodeURIComponent(q)}&api_key=${API_KEY}`);
        endpoints.push(`${BASE_URL}/ol?q=${encodeURIComponent(q)}&api_key=${API_KEY}`);
    }

    for (const ep of endpoints) {
        try {
            const { data } = await axios.get(ep, { timeout: 15000 });
            const items = normalizePaperItems(data);
            if (items.length) addItems(items);
            if (collected.length >= 15) break;
        } catch (_) {}
    }

    return collected
        .sort((a, b) => scoreRelevance(b, parsed) - scoreRelevance(a, parsed))
        .slice(0, 10);
}

function collectCandidateUrls(obj, out = []) {
    if (!obj) return out;
    if (typeof obj === 'string') {
        if (/^https?:\/\//i.test(obj)) out.push(obj.trim());
        return out;
    }
    if (Array.isArray(obj)) {
        for (const v of obj) collectCandidateUrls(v, out);
        return out;
    }
    if (typeof obj === 'object') {
        const priorityKeys = [
            'download_url', 'downloadUrl', 'dl_url', 'dlUrl', 'pdf', 'pdf_url', 'pdfUrl',
            'file_url', 'fileUrl', 'file', 'direct_url', 'directUrl', 'url', 'link'
        ];
        for (const k of priorityKeys) {
            if (obj[k]) collectCandidateUrls(obj[k], out);
        }
        for (const [k, v] of Object.entries(obj)) {
            if (!priorityKeys.includes(k)) collectCandidateUrls(v, out);
        }
    }
    return out;
}

async function resolvePdfFromPage(pageUrl) {
    try {
        const { data } = await axios.get(pageUrl, {
            timeout: 20000,
            headers: { 'User-Agent': UA }
        });
        const html = typeof data === 'string' ? data : '';
        if (!html) return null;
        const matches = [...html.matchAll(/https?:\/\/[^\s"'<>]+\.pdf(?:\?[^\s"'<>]*)?/gi)].map(m => m[0]);
        return matches[0] || null;
    } catch (_) {
        return null;
    }
}

async function downloadPaperFile(paperPageUrl) {
    const ep = `${BASE_URL}/infodl?q=${encodeURIComponent(paperPageUrl)}&api_key=${API_KEY}`;
    const { data } = await axios.get(ep, { timeout: 30000, headers: { 'User-Agent': UA } });
    const resObj = data?.result || data?.data || data || {};
    const title = String(resObj?.title || resObj?.name || 'Past_Paper').trim();

    const candidates = [...new Set(collectCandidateUrls(resObj))];
    for (const cand of candidates) {
        const pdfUrl = /\.pdf(\?|$)/i.test(cand) ? cand : await resolvePdfFromPage(cand);
        if (!pdfUrl) continue;

        try {
            const fileRes = await axios.get(pdfUrl, {
                responseType: 'arraybuffer',
                timeout: 45000,
                maxRedirects: 5,
                headers: { 'User-Agent': UA }
            });
            const buf = Buffer.from(fileRes.data);
            const ct = String(fileRes.headers['content-type'] || '').toLowerCase();
            const isPdfBytes = buf.slice(0, 4).toString('utf8') === '%PDF';

            if (buf.length > 500 && (ct.includes('pdf') || isPdfBytes || /\.pdf(\?|$)/i.test(pdfUrl))) {
                const safeBase = title.replace(/[\\/:*?"<>|]/g, '_').slice(0, 75) || 'Past_Paper';
                return {
                    buffer: buf,
                    fileName: `${safeBase}.pdf`,
                    mimetype: 'application/pdf',
                    title
                };
            }
        } catch (_) {}
    }

    throw new Error('Could not fetch direct PDF file for this paper');
}

function attachListener(sock) {
    if (!sock?.ev || boundSockets.has(sock)) return;
    boundSockets.add(sock);

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
        if (type !== 'notify') return;
        const botKey = getBotKey(sock);

        for (const msg of messages) {
            try {
                if (!msg?.message || !msg?.key?.remoteJid) continue;
                const m = msg.message.ephemeralMessage?.message || msg.message;
                const txt = (m.conversation || m.extendedTextMessage?.text || '').trim();
                const num = parseInt(txt, 10);
                if (!/^\d{1,2}$/.test(txt) || !num || num < 1) continue;

                const { stanzaId, participant } = getQuotedContext(msg);
                if (!stanzaId) continue;

                const chatId = msg.key.remoteJid;
                const entryKey = `${botKey}:${chatId}:${stanzaId}`;
                const entry = pendingByMsg.get(entryKey);

                // Only respond if replying to a paper list message sent by THIS bot
                if (!entry || !isMessageFromThisBot(sock, participant)) continue;
                if (Date.now() - entry.at > 15 * 60 * 1000) {
                    pendingByMsg.delete(entryKey);
                    continue;
                }

                const chosen = entry.items[num - 1];
                if (!chosen) continue;

                await sock.sendMessage(chatId, { react: { text: '📥', key: msg.key } }).catch(() => {});

                const targetUrl = chosen.url || entry.items.find(x => x.url)?.url;
                if (!targetUrl) {
                    await sock.sendMessage(chatId, {
                        text: `⚠️ *${chosen.title}* සඳහා PDF file එක සොයාගත නොහැකි විය.\n\n${FOOTER}`
                    }, { quoted: msg });
                    continue;
                }

                const file = await downloadPaperFile(targetUrl);
                await sock.sendMessage(chatId, {
                    document: file.buffer,
                    mimetype: file.mimetype,
                    fileName: file.fileName,
                    caption: `📄 *${file.title}*\n\n${FOOTER}`
                }, { quoted: msg });

                await sock.sendMessage(chatId, { react: { text: '✅', key: msg.key } }).catch(() => {});
            } catch (err) {
                console.error('[pastpaper-reply]', err.message);
                await sock.sendMessage(msg.key.remoteJid, { react: { text: '❌', key: msg.key } }).catch(() => {});
                await sock.sendMessage(msg.key.remoteJid, {
                    text: `❌ *Paper File Error:* ${err.message}\n\n${FOOTER}`
                }, { quoted: msg }).catch(() => {});
            }
        }
    });
}

module.exports = {
    name: 'pastpaper',
    aliases: ['paper', 'pastpapers', 'pp', 'papers'],
    category: 'education',
    description: 'Search and send past paper PDFs directly in Sinhala or English',
    attach: attachListener,
    async execute({ sock, msg, text, from, settings, reply, react }) {
        attachListener(sock);

        if (!text || !text.trim()) {
            return reply(
                `📚 *${settings.botName} PAST PAPERS*\n\n` +
                `සිංහලෙන් හෝ English වලින් subject/paper නම ගහන්න:\n` +
                `• *${settings.prefix}paper science*\n` +
                `• *${settings.prefix}paper විද්‍යාව*\n` +
                `• *${settings.prefix}paper combined maths*\n` +
                `• *${settings.prefix}paper 2025 ict*\n\n${FOOTER}`
            );
        }

        await react('🔍');

        try {
            const parsed = normalizeQuery(text);
            const items = await searchPastPapers(parsed);

            if (!items.length) {
                await react('⚠️');
                return reply(
                    `⚠️ *No Past Papers Found*\n` +
                    `• *Query:* ${text}\n` +
                    `• *Tip:* Try another spelling or subject name (e.g. *science*, *විද්‍යාව*, *maths*).\n\n${FOOTER}`
                );
            }

            const lines = items.map((it, i) => {
                const meta = [it.year, it.medium].filter(Boolean).join(' • ');
                return `*${i + 1}.* ${it.title}${meta ? ` _(${meta})_` : ''}`;
            }).join('\n');

            const cardText =
                `╭━━━〔 📚 *${settings.botName} PAST PAPERS* 〕━━━╮\n` +
                `┃\n` +
                `┃ 🔎 *Search:* ${text}\n` +
                `┃ 📄 *Results:* ${items.length}\n` +
                `┃\n` +
                `╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯\n\n` +
                `${lines}\n\n` +
                `🔢 *Reply to this message with a number (1–${items.length}) to get the PDF paper directly!*\n\n${FOOTER}`;

            const sent = await sock.sendMessage(from, { text: cardText }, { quoted: msg });
            const listMsgId = sent?.key?.id;
            if (listMsgId) {
                const botKey = getBotKey(sock);
                pendingByMsg.set(`${botKey}:${from}:${listMsgId}`, {
                    items,
                    query: text,
                    at: Date.now()
                });
            }
        } catch (err) {
            console.error('[pastpaper]', err.message);
            await react('❌');
            await reply(`❌ *Search Failed:* ${err.message}\n\n${FOOTER}`);
        }
    }
};
