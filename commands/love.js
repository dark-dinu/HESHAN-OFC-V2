const { delay } = require('@whiskeysockets/baileys');

// Emoji Animations දත්ත එකතුව
const emojiAnimations = {
  lol: ['😀', '😃', '😄', '😁', '😆', '😅', '🤣', '😂'],
  sad: ['🥺', '🥹', '😢', '😥', '😓', '😞', '😭'],
  happy: ['🤭', '🤗', '🤪', '😜', '😁', '🫣'],
  hate: ['😏', '👎', '😒', '😠', '😤', '😡', '🤬'],
  night: ['🌑', '🌒', '🌓', '🌔', '🌕', '🌖', '🌗', '🌘', '🌑', '🌚'],
  nigth: ['🌑', '🌒', '🌓', '🌔', '🌕', '🌖', '🌗', '🌘', '🌑', '🌚'],
  warning: ['⚫', '🟤', '🟣', '🟢', '🟡', '🟠', '🔴', '📛', '⚠️'],
  heart: ['❤️', '🩷', '🧡', '💛', '💚', '💙', '🩵', '💜', '🤎', '🖤'],
  love: [
    '🤍',
    '🤍 ➔ 💖',
    '💖 ➔ 💕',
    '💕 ➔ 💓',
    '💓 ➔ 💗',
    '💗 ➔ 💘',
    '💘 ➔ 💝',
    '💝 ➔ 💍✨',
    '🥺👉👈 *I Love You So Much Honey...* 🌸❤️'
  ]
};

const nameQuotes = [
  (name) => `මගේ මුළු ලෝකෙම ලස්සන වුණේ ඔයා මගේ ජීවිතේට ආපු දවසේ ඉඳන් *${name}*... ඔයා තමයි මට ලැබුණු වටිනාම වස්තුව! 🥺💍`,
  (name) => `කෝටි ගාණක් මිනිස්සු ඉන්න මේ ලෝකේ මගේ ඇස් දෙක හැමදාම හොයන්නේ ඔයාව විතරයි මගේ *${name}*... ගොඩාක් ආදරෙයි පැටියෝ! 🌸💖`,
  (name) => `ඔයාගේ එක හිනාවකින් මගේ දවසම සතුටින් පිරෙනවා *${name}*... මගේ හුස්ම තියෙනකල්ම මම ඔයාව රැකගන්නවා මැණික. 🧸🤍`,
  (name) => `හැමදාම රෑට හඳ දිහා බලද්දි මට මතක් වෙන්නේ ඔයාගේ ආදරණීය මූණ *${name}*... You are my today and all of my tomorrows! 🧚‍♀️✨`,
  (name) => `වචන වලට පෙරළන්න බැරි තරම් ලොකු ආදරයක් මගේ හිතේ ඔයා වෙනුවෙන් තියෙනවා *${name}*... හැම භවයකදීම මට ඔයාවම ඕන! 🔒❤️`
];

const coupleImages = [
  'https://images.unsplash.com/photo-1518199266791-5375a83190b7?w=700',
  'https://images.unsplash.com/photo-1529333166437-7750a6dd5a70?w=700',
  'https://images.unsplash.com/photo-1516589178581-6cd7833ae3b2?w=700',
  'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=700'
];

module.exports = {
  name: 'love',
  aliases: ['adare', 'lol', 'sad', 'happy', 'hate', 'night', 'nigth', 'warning', 'heart'],
  category: 'fun',
  description: 'Romantic love quotes with name & live emoji editing animations',

  async execute({ sock, msg, from, args, text, settings }) {
    const prefix = settings?.prefix || '.';
    const rawText = (
      msg.message?.conversation ||
      msg.message?.extendedTextMessage?.text ||
      msg.message?.imageMessage?.caption ||
      ''
    ).trim();

    const withoutPrefix = rawText.startsWith(prefix)
      ? rawText.slice(prefix.length).trim()
      : rawText.replace(/^[./!#]/, '').trim();

    const firstWord = (withoutPrefix.split(/\s+/)[0] || 'love').toLowerCase();
    const cmd = emojiAnimations[firstWord] || firstWord === 'adare' ? firstWord : 'love';
    const inputText = (text || (args || []).join(' ')).trim();

    // 1. .love හෝ .adare සමඟ නමක් දුන්නොත් Romantic Card එක යැවීම
    if ((cmd === 'love' || cmd === 'adare') && inputText) {
      sock.sendMessage(from, { react: { text: '💖', key: msg.key } }).catch(() => {});

      const selectedQuote = nameQuotes[Math.floor(Math.random() * nameQuotes.length)](inputText);
      const compatibilityScore = Math.floor(Math.random() * 6) + 95;
      const randomImage = coupleImages[Math.floor(Math.random() * coupleImages.length)];

      const loveCard =
`🌸 ｡ﾟ•┈୨ *MY HEART BELONGS TO YOU* ୧┈•ﾟ｡ 🐾
━━━━━━━━━━━━━━━━━━━━━

  👑 *To My Princess:* *${inputText}* 💍
  📊 *Love Compatibility:* \`${compatibilityScore}%\` 💖

━━━━━━━━━━━━━━━━━━━━━

“ ${selectedQuote} ”

━━━━━━━━━━━━━━━━━━━━━
  🤍 *Status:* Deeply In Love With You
  🔒 *My Promise:* Forever and Always by your side
  ✨ *Soulmate:* You & Me together
━━━━━━━━━━━━━━━━━━━━━
> *🧸⃟💖 Always Yours, With Endless Love*`;

      try {
        return await sock.sendMessage(
          from,
          {
            image: { url: randomImage },
            caption: loveCard
          },
          { quoted: msg }
        );
      } catch (_) {
        return await sock.sendMessage(from, { text: loveCard }, { quoted: msg });
      }
    }

    // 2. නමක් නැති විට හෝ අනිත් Commands (.lol, .sad, .night...) වලදී Live Emoji Edit Animation එක
    const frames = emojiAnimations[cmd] || emojiAnimations.love;

    try {
      const sentMsg = await sock.sendMessage(
        from,
        { text: frames[0] },
        { quoted: msg }
      );

      if (!sentMsg?.key) return;

      for (let i = 1; i < frames.length; i++) {
        await delay(500);
        await sock.sendMessage(from, {
          text: frames[i],
          edit: sentMsg.key
        }).catch(() => {});
      }
    } catch (err) {
      console.error('[EMOJI ANIMATION ERROR]:', err.message);
    }
  }
};
