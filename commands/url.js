const axios = require('axios');
const FormData = require('form-data');
const { downloadMediaMessage } = require('@whiskeysockets/baileys');

const FOOTER = '> *ᴩᴏᴡᴇᴇʀ ʙY ʜᴇꜱʜᴀɴ ᴏꜰᴄ*';

function unwrapMsg(m) {
  let cur = m;
  let steps = 0;
  while (cur && steps++ < 8) {
    if (cur.ephemeralMessage?.message) { cur = cur.ephemeralMessage.message; continue; }
    if (cur.viewOnceMessage?.message) { cur = cur.viewOnceMessage.message; continue; }
    if (cur.viewOnceMessageV2?.message) { cur = cur.viewOnceMessageV2.message; continue; }
    if (cur.viewOnceMessageV2Extension?.message) { cur = cur.viewOnceMessageV2Extension.message; continue; }
    if (cur.editedMessage?.message) { cur = cur.editedMessage.message; continue; }
    break;
  }
  return cur || {};
}

// Multi-Engine Cloud Uploader
async function uploadMedia(buffer, filename, mimeType) {
  // Method 1: Catbox.moe
  try {
    const form = new FormData();
    form.append('reqtype', 'fileupload');
    form.append('fileToUpload', buffer, {
      filename,
      contentType: mimeType
    });

    const res = await axios.post('https://catbox.moe/user/api.php', form, {
      headers: {
        ...form.getHeaders(),
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36'
      },
      timeout: 30000,
      maxBodyLength: Infinity,
      maxContentLength: Infinity
    });

    if (typeof res.data === 'string' && res.data.trim().startsWith('http')) {
      return res.data.trim();
    }
  } catch (_) {}

  // Method 2: Litterbox (Temporary Catbox Mirror)
  try {
    const form2 = new FormData();
    form2.append('reqtype', 'fileupload');
    form2.append('time', '72h');
    form2.append('fileToUpload', buffer, {
      filename,
      contentType: mimeType
    });

    const res2 = await axios.post('https://litterbox.catbox.moe/resources/internals/api.php', form2, {
      headers: {
        ...form2.getHeaders(),
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36'
      },
      timeout: 30000,
      maxBodyLength: Infinity,
      maxContentLength: Infinity
    });

    if (typeof res2.data === 'string' && res2.data.trim().startsWith('http')) {
      return res2.data.trim();
    }
  } catch (_) {}

  // Method 3: Tmpfiles.org (Instant Direct Download Link)
  try {
    const form3 = new FormData();
    form3.append('file', buffer, {
      filename,
      contentType: mimeType
    });

    const res3 = await axios.post('https://tmpfiles.org/api/v1/upload', form3, {
      headers: {
        ...form3.getHeaders(),
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36'
      },
      timeout: 30000,
      maxBodyLength: Infinity,
      maxContentLength: Infinity
    });

    const rawUrl = res3.data?.data?.url;
    if (rawUrl) {
      return String(rawUrl).replace('tmpfiles.org/', 'tmpfiles.org/dl/');
    }
  } catch (_) {}

  throw new Error('සියලුම Cloud upload engines කාර්යබහුලයි. මඳ වේලාවකින් නැවත උත්සාහ කරන්න.');
}

module.exports = {
  name: 'url',
  aliases: ['tourl', 'geturl', 'upload', 'catbox'],
  category: 'utility',
  description: 'Convert Image, Video, Audio, Voice note, Sticker, or Document into direct URL',

  async execute({ sock, msg, from, settings }) {
    const targetChat = from || msg?.key?.remoteJid;
    if (!targetChat || !sock) return;

    const pref = settings?.prefix || '.';
    const botName = settings?.botName || 'HESHAN OFC';
    const quoteOpt = msg?.key?.fromMe ? undefined : { quoted: msg };

    try {
      const unwrappedRoot = unwrapMsg(msg?.message);
      const ctx =
        unwrappedRoot?.extendedTextMessage?.contextInfo ||
        unwrappedRoot?.imageMessage?.contextInfo ||
        unwrappedRoot?.videoMessage?.contextInfo;

      const quotedRaw = ctx?.quotedMessage;
      const targetMessage = quotedRaw ? unwrapMsg(quotedRaw) : unwrappedRoot;

      let fileExt = '.bin';
      let mediaLabel = 'DOCUMENT';
      let mimeType = 'application/octet-stream';
      let hasMedia = false;

      if (targetMessage?.imageMessage) {
        hasMedia = true;
        fileExt = '.jpg';
        mediaLabel = 'IMAGE';
        mimeType = targetMessage.imageMessage.mimetype || 'image/jpeg';
      } else if (targetMessage?.videoMessage) {
        hasMedia = true;
        fileExt = '.mp4';
        mediaLabel = 'VIDEO';
        mimeType = targetMessage.videoMessage.mimetype || 'video/mp4';
      } else if (targetMessage?.audioMessage) {
        hasMedia = true;
        const isPtt = Boolean(targetMessage.audioMessage.ptt);
        fileExt = isPtt ? '.ogg' : '.mp3';
        mediaLabel = isPtt ? 'VOICE NOTE' : 'AUDIO';
        mimeType = targetMessage.audioMessage.mimetype || 'audio/ogg; codecs=opus';
      } else if (targetMessage?.stickerMessage) {
        hasMedia = true;
        fileExt = '.webp';
        mediaLabel = 'STICKER';
        mimeType = targetMessage.stickerMessage.mimetype || 'image/webp';
      } else if (targetMessage?.documentMessage) {
        hasMedia = true;
        const docName = targetMessage.documentMessage.fileName || 'file';
        const parts = docName.split('.');
        fileExt = parts.length > 1 ? `.${parts.pop()}` : '.bin';
        mediaLabel = 'DOCUMENT';
        mimeType = targetMessage.documentMessage.mimetype || 'application/octet-stream';
      }

      if (!hasMedia) {
        return await sock.sendMessage(
          targetChat,
          {
            text: `⚠️ *භාවිතා කරන ආකාරය:*\n\nImage, Video, Audio, Sticker හෝ Document එකකට reply කර *${pref}url* හෝ *${pref}catbox* ලෙස send කරන්න.\n\n${FOOTER}`
          },
          quoteOpt
        );
      }

      sock.sendMessage(targetChat, { react: { text: '⏳', key: msg.key } }).catch(() => {});

      const downloadTarget = quotedRaw
        ? {
            key: {
              remoteJid: targetChat,
              id: ctx?.stanzaId || msg?.key?.id,
              participant: ctx?.participant
            },
            message: targetMessage
          }
        : {
            key: msg.key,
            message: targetMessage
          };

      const buffer = await downloadMediaMessage(
        downloadTarget,
        'buffer',
        {},
        {
          logger: sock.logger,
          reuploadRequest: sock.updateMediaMessage
        }
      ).catch(() => null);

      if (!buffer || buffer.length === 0) {
        sock.sendMessage(targetChat, { react: { text: '❌', key: msg.key } }).catch(() => {});
        return await sock.sendMessage(
          targetChat,
          { text: `❌ Media එක download කර ගැනීමට නොහැකි විය. Media එක නැවත forward කර try කරන්න.\n\n${FOOTER}` },
          quoteOpt
        );
      }

      const filename = `heshan_ofc_${Date.now()}${fileExt}`;
      const mediaUrl = await uploadMedia(buffer, filename, mimeType);
      const sizeMB = (buffer.length / (1024 * 1024)).toFixed(2);

      const resultText =
`╔══════════════════════╗
   ⚡ ${botName} ⚡
╚══════════════════════╝

┌─〔 🔗 *DIRECT URL ENGINE* 〕
├─▸ 📁 *Type* : ${mediaLabel}
├─▸ 📦 *Size* : ${sizeMB} MB
├─▸ 🌐 *Link* :
│   ${mediaUrl}
└───────────────────────

${FOOTER}
> ❄️ hesh-ofc.onrender.com `;

      await sock.sendMessage(targetChat, { text: resultText }, quoteOpt);
      sock.sendMessage(targetChat, { react: { text: '🔗', key: msg.key } }).catch(() => {});
    } catch (err) {
      console.error('[URL ERROR]:', err.message);
      sock.sendMessage(targetChat, { react: { text: '❌', key: msg.key } }).catch(() => {});
      await sock.sendMessage(
        targetChat,
        { text: `❌ URL එක සෑදීම අසාර්ථක විය: ${err.message}\n\n${FOOTER}` },
        quoteOpt
      ).catch(() => {});
    }
  }
};
