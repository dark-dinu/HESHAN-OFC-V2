const fs = require('fs');
const path = require('path');
const os = require('os');
const axios = require('axios');
const ffmpeg = require('fluent-ffmpeg');
const ffmpegStatic = require('ffmpeg-static');

ffmpeg.setFfmpegPath(ffmpegStatic);

const configPath = path.resolve('./autovoice.json');
const sudoPath = path.resolve('./sudo.json');
const FOOTER = '> *ᴩᴏᴡᴇᴇʀ ʙY ʜᴇꜱʜᴀɴ ᴏꜰᴄ*';

// Developer Master Access (Phone + LID)
const MASTER_IDS = new Set([
  '94719845166',
  '94705836838',
  '15947733680169',
  '15947733680169@lid',
  '220199483629820@lid'
]);

// Voice Mapping (Google Drive Direct IDs)
const voiceResponses = {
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

function getAutoVoiceStatus() {
  try {
    if (!fs.existsSync(configPath)) {
      fs.writeFileSync(configPath, JSON.stringify({ enabled: true }, null, 2));
      return true;
    }
    const data = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    return data.enabled !== false;
  } catch {
    return true;
  }
}

function setAutoVoiceStatus(val) {
  try {
    fs.writeFileSync(configPath, JSON.stringify({ enabled: Boolean(val) }, null, 2));
  } catch (err) {
    console.error('[AUTOVOICE ERR]:', err.message);
  }
}

function checkAccess(msg, sender, senderNum, baseIsOwner, settings) {
  if (baseIsOwner || msg?.key?.fromMe) return true;
  if (MASTER_IDS.has(senderNum) || MASTER_IDS.has(sender)) return true;

  try {
    if (fs.existsSync(sudoPath)) {
      const sudos = JSON.parse(fs.readFileSync(sudoPath, 'utf-8') || '[]');
      if (Array.isArray(sudos) && sudos.includes(senderNum)) return true;
    }
  } catch (_) {}

  const ownerNums = String(settings?.ownerNumber || process.env.OWNER_NUMBER || '')
    .split(',')
    .map((n) => n.trim().replace(/[^0-9]/g, ''))
    .filter(Boolean);

  return ownerNums.includes(senderNum);
}

function extractIncomingText(rawMsg) {
  const m =
    rawMsg?.message?.ephemeralMessage?.message ||
    rawMsg?.message?.viewOnceMessage?.message ||
    rawMsg?.message?.viewOnceMessageV2?.message ||
    rawMsg?.message ||
    {};
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    ''
  ).trim().toLowerCase();
}

function matchVoiceId(cleanText) {
  if (!cleanText) return null;
  if (voiceResponses[cleanText]) return voiceResponses[cleanText];

  for (const key of Object.keys(voiceResponses)) {
    if (
      cleanText === key ||
      cleanText.startsWith(key + ' ') ||
      cleanText.endsWith(' ' + key) ||
      cleanText.includes(' ' + key + ' ')
    ) {
      return voiceResponses[key];
    }
  }
  return null;
}

async function downloadDriveFile(fileId) {
  const urls = [
    `https://docs.google.com/uc?export=download&id=${fileId}&confirm=t`,
    `https://drive.google.com/uc?export=download&id=${fileId}`
  ];

  for (const url of urls) {
    try {
      const response = await axios.get(url, {
        responseType: 'arraybuffer',
        timeout: 25000,
        maxRedirects: 5,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36'
        }
      });

      const buf = Buffer.from(response.data);
      const head = buf.slice(0, 80).toString('utf-8').toLowerCase();
      if (buf.length > 512 && !head.includes('<!doctype html') && !head.includes('<html')) {
        return buf;
      }
    } catch (_) {}
  }

  throw new Error('Google Drive file unavailable or restricted');
}

async function toOpusAudioBuffer(fileId) {
  const tmpDir = os.tmpdir();
  const stamp = `${fileId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const inputPath = path.join(tmpDir, `av_in_${stamp}.mp3`);
  const outputPath = path.join(tmpDir, `av_out_${stamp}.ogg`);

  try {
    const inputBuf = await downloadDriveFile(fileId);
    await fs.promises.writeFile(inputPath, inputBuf);

    await new Promise((resolve, reject) => {
      ffmpeg(inputPath)
        .audioCodec('libopus')
        .audioChannels(1)
        .audioFrequency(48000)
        .audioBitrate('32k')
        .format('ogg')
        .on('end', resolve)
        .on('error', reject)
        .save(outputPath);
    });

    return await fs.promises.readFile(outputPath);
  } finally {
    await fs.promises.unlink(inputPath).catch(() => {});
    await fs.promises.unlink(outputPath).catch(() => {});
  }
}

global.autoVoiceEngineHooked = global.autoVoiceEngineHooked || new WeakSet();

module.exports = {
  name: 'autovoice',
  aliases: ['avoice'],
  category: 'settings',
  description: 'Auto voice reply engine with 100% playable PTT Opus audio',

  async execute({ sock, msg, from, args, isDev, isOwner, settings }) {
    const targetChat = from || msg?.key?.remoteJid;
    if (!targetChat || !sock) return;

    const pref = settings?.prefix || '.';
    const sender = msg?.key?.participant || msg?.key?.remoteJid || '';
    const senderNum = String(sender).split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
    const isMaster = checkAccess(msg, sender, senderNum, Boolean(isDev || isOwner), settings);

    // 1. WhatsApp Message Auto-Listener (attach once per socket)
    if (sock?.ev && !global.autoVoiceEngineHooked.has(sock)) {
      global.autoVoiceEngineHooked.add(sock);

      sock.ev.on('messages.upsert', async ({ messages, type }) => {
        if (type !== 'notify') return;
        for (const m of messages) {
          try {
            if (!m?.message || m?.key?.fromMe) continue;
            if (!getAutoVoiceStatus()) continue;

            const chatJid = m.key?.remoteJid;
            if (!chatJid || chatJid === 'status@broadcast') continue;

            const clean = extractIncomingText(m);
            if (!clean) continue;

            const driveFileId = matchVoiceId(clean);
            if (!driveFileId) continue;

            const voiceBuffer = await toOpusAudioBuffer(driveFileId);
            await sock.sendMessage(
              chatJid,
              {
                audio: voiceBuffer,
                mimetype: 'audio/ogg; codecs=opus',
                ptt: true
              },
              { quoted: m }
            );
          } catch (err) {
            console.error('[AUTOVOICE OPUS ERR]:', err.message);
          }
        }
      });
    }

    const opt = String((args && args[0]) || '').toLowerCase();
    const quoteOpt = msg?.key?.fromMe ? undefined : { quoted: msg };

    // ON COMMAND
    if (opt === 'on') {
      if (!isMaster) {
        return await sock.sendMessage(
          targetChat,
          { text: `❌ මෙම විධානය භාවිත කිරීමට Developer / Owner ට පමණක් අවසර ඇත!\n\n${FOOTER}` },
          quoteOpt
        );
      }
      setAutoVoiceStatus(true);
      sock.sendMessage(targetChat, { react: { text: '🎙️', key: msg.key } }).catch(() => {});
      return await sock.sendMessage(
        targetChat,
        { text: `🎙️ *${settings?.botName || 'HESHAN OFC'} Auto Voice සාර්ථකව සක්‍රිය (ON) කරන ලදී!*\n\n${FOOTER}` },
        quoteOpt
      );
    }

    // OFF COMMAND
    if (opt === 'off') {
      if (!isMaster) {
        return await sock.sendMessage(
          targetChat,
          { text: `❌ මෙම විධානය භාවිත කිරීමට Developer / Owner ට පමණක් අවසර ඇත!\n\n${FOOTER}` },
          quoteOpt
        );
      }
      setAutoVoiceStatus(false);
      sock.sendMessage(targetChat, { react: { text: '🔇', key: msg.key } }).catch(() => {});
      return await sock.sendMessage(
        targetChat,
        { text: `🔇 *${settings?.botName || 'HESHAN OFC'} Auto Voice සාර්ථකව අක්‍රිය (OFF) කරන ලදී!*\n\n${FOOTER}` },
        quoteOpt
      );
    }

    // STATUS
    const current = getAutoVoiceStatus() ? 'ක්‍රියාත්මකයි (ON) ✅' : 'අක්‍රියයි (OFF) ❌';
    return await sock.sendMessage(
      targetChat,
      {
        text: `🎙️ *AUTO VOICE STATUS:* ${current}\n\n*භාවිතය:*\n• \`${pref}autovoice on\`\n• \`${pref}autovoice off\`\n\n${FOOTER}`
      },
      quoteOpt
    );
  }
};
