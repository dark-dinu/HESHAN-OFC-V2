const mongoose = require('mongoose');

const MONGODB_URI =
    process.env.MONGODB_URI ||
    'mongodb+srv://diniduheshan2007_db_user:SZD7sfcIU6Einajx@cluster0.ah8jggk.mongodb.net/dark-dinu?retryWrites=true&w=majority&appName=Cluster0';

const BOT_ID = process.env.BOT_ID || 'HESHAN_OFC_MAIN';
const DEFAULT_OWNER = process.env.OWNER_NUMBER || '94719845166';

const connectDB = async (retries = 5) => {
    if (!MONGODB_URI) {
        console.error('❌ [HESHAN OFC] MONGODB_URI environment variable is missing!');
        process.exit(1);
    }

    mongoose.connection.on('disconnected', () => {
        console.warn('⚠️ [HESHAN OFC] MongoDB disconnected. Attempting auto-reconnect...');
    });

    mongoose.connection.on('reconnected', () => {
        console.log('✅ [HESHAN OFC] MongoDB reconnected.');
    });

    for (let i = 1; i <= retries; i++) {
        try {
            await mongoose.connect(MONGODB_URI, {
                serverSelectionTimeoutMS: 15000,
                socketTimeoutMS: 45000
            });
            console.log('✅ [HESHAN OFC] MongoDB Connected Successfully!');

            // Migrate legacy docs: publicMode=false -> mode='private'
            try {
                await SettingsModel.updateMany(
                    { botId: BOT_ID, mode: { $exists: false }, publicMode: false },
                    { $set: { mode: 'private' } }
                );
            } catch (_) {}

            return;
        } catch (err) {
            console.error(`❌ [HESHAN OFC] MongoDB Connection Error (try ${i}/${retries}):`, err.message);
            if (i === retries) process.exit(1);
            await new Promise((r) => setTimeout(r, 3000));
        }
    }
};

const SettingsSchema = new mongoose.Schema(
    {
        botId: { type: String, default: BOT_ID, unique: true },
        prefix: { type: String, default: '.' },
        botName: { type: String, default: 'HESHAN OFC' },
        ownerNumber: { type: String, default: DEFAULT_OWNER },
        autoStatusSeen: { type: Boolean, default: true },
        autoStatusReact: { type: Boolean, default: true },
        statusReactEmoji: { type: String, default: '❤️' },
        alwaysOnline: { type: Boolean, default: true },
        publicMode: { type: Boolean, default: true },
        autoRead: { type: Boolean, default: false },
        autoTyping: { type: Boolean, default: false },
        autoRecording: { type: Boolean, default: false },
        antiCall: { type: Boolean, default: true },
        antiDelete: { type: Boolean, default: true },
        antiEdit: { type: Boolean, default: true },
        autoReact: { type: Boolean, default: false },

        // Settings menu fields
        mode: { type: String, enum: ['private', 'public', 'group'], default: 'public' },
        antiViewOnce: { type: Boolean, default: true },
        antiSendDest: { type: String, enum: ['me', 'from'], default: 'me' },
        autoSave: { type: Boolean, default: false },
        autoVoice: { type: Boolean, default: true },
        autoReply: { type: Boolean, default: false },
        customReplies: {
            type: [{ trigger: String, reply: String, _id: false }],
            default: []
        }
    },
    { minimize: false, timestamps: true }
);

const GroupSchema = new mongoose.Schema(
    {
        jid: { type: String, required: true, unique: true },
        welcome: { type: Boolean, default: false },
        goodbye: { type: Boolean, default: false },
        antilink: { type: Boolean, default: false },
        antibadword: { type: Boolean, default: false },
        muted: { type: Boolean, default: false },
        warns: { type: Map, of: Number, default: {} }
    },
    { minimize: false, timestamps: true }
);

const AuthSchema = new mongoose.Schema({
    key: { type: String, required: true, unique: true },
    value: { type: String, required: true }
});

const SettingsModel = mongoose.models.BotSettings || mongoose.model('BotSettings', SettingsSchema);
const GroupModel = mongoose.models.BotGroup || mongoose.model('BotGroup', GroupSchema);
const AuthModel = mongoose.models.BotAuth || mongoose.model('BotAuth', AuthSchema);

let cache = null;
let cacheAt = 0;

const getSettings = async (force = false) => {
    if (!force && cache && Date.now() - cacheAt < 5000) return cache;
    let s = await SettingsModel.findOne({ botId: BOT_ID });
    if (!s) s = await SettingsModel.create({ botId: BOT_ID, ownerNumber: DEFAULT_OWNER });
    cache = s;
    cacheAt = Date.now();
    return s;
};

const updateSetting = async (key, value) => {
    const s = await SettingsModel.findOneAndUpdate(
        { botId: BOT_ID },
        { $set: { [key]: value } },
        { new: true, upsert: true, setDefaultsOnInsert: true }
    );
    cache = s;
    cacheAt = Date.now();
    return s;
};

const setCustomReply = async (trigger, replyText) => {
    const cleanTrigger = String(trigger || '').trim().toLowerCase();
    const cleanReply = String(replyText || '').trim();
    if (!cleanTrigger || !cleanReply) return null;

    const current = await getSettings(true);
    const list = Array.isArray(current.customReplies)
        ? current.customReplies.filter((x) => String(x.trigger || '').toLowerCase() !== cleanTrigger)
        : [];
    list.push({ trigger: cleanTrigger, reply: cleanReply });

    return await updateSetting('customReplies', list);
};

const removeCustomReply = async (trigger) => {
    const cleanTrigger = String(trigger || '').trim().toLowerCase();
    const current = await getSettings(true);
    const list = Array.isArray(current.customReplies)
        ? current.customReplies.filter((x) => String(x.trigger || '').toLowerCase() !== cleanTrigger)
        : [];
    return await updateSetting('customReplies', list);
};

const groupCache = new Map();

const getGroup = async (jid, force = false) => {
    const hit = groupCache.get(jid);
    if (!force && hit && Date.now() - hit.at < 5000) return hit.doc;
    let g = await GroupModel.findOne({ jid });
    if (!g) g = await GroupModel.create({ jid });
    groupCache.set(jid, { doc: g, at: Date.now() });
    return g;
};

const updateGroup = async (jid, patch) => {
    const g = await GroupModel.findOneAndUpdate(
        { jid },
        { $set: patch },
        { new: true, upsert: true, setDefaultsOnInsert: true }
    );
    groupCache.set(jid, { doc: g, at: Date.now() });
    return g;
};

module.exports = {
    connectDB,
    getSettings,
    updateSetting,
    setCustomReply,
    removeCustomReply,
    getGroup,
    updateGroup,
    AuthModel,
    GroupModel,
    SettingsModel
};
