const mongoose = require('mongoose');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb+srv://diniduheshan2007_db_user:SZD7sfcIU6Einajx@cluster0.ah8jggk.mongodb.net/dark-dinu?retryWrites=true&w=majority&appName=Cluster0';

const connectDB = async () => {
    try {
        await mongoose.connect(MONGODB_URI);
        console.log('✅ [HESHAN OFC] MongoDB Connected Successfully!');
    } catch (err) {
        console.error('❌ [HESHAN OFC] MongoDB Connection Error:', err);
        process.exit(1);
    }
};

// Persistent Bot Settings Schema
const SettingsSchema = new mongoose.Schema({
    botId: { type: String, default: 'HESHAN_OFC_MAIN', unique: true },
    prefix: { type: String, default: '.' },
    botName: { type: String, default: 'HESHAN OFC' },
    ownerNumber: { type: String, default: '94719845166' },
    autoStatusSeen: { type: Boolean, default: true },
    autoStatusReact: { type: Boolean, default: true },
    statusReactEmoji: { type: String, default: '❤️' },
    alwaysOnline: { type: Boolean, default: true },
    publicMode: { type: Boolean, default: true }
});

// MongoDB Baileys Auth State Schema
const AuthSchema = new mongoose.Schema({
    key: { type: String, required: true, unique: true },
    value: { type: String, required: true }
});

const SettingsModel = mongoose.model('BotSettings', SettingsSchema);
const AuthModel = mongoose.model('BotAuth', AuthSchema);

// Helper to get or initialize settings
const getSettings = async () => {
    let settings = await SettingsModel.findOne({ botId: 'HESHAN_OFC_MAIN' });
    if (!settings) {
        settings = await SettingsModel.create({ botId: 'HESHAN_OFC_MAIN' });
    }
    return settings;
};

// Helper to update a specific setting
const updateSetting = async (key, value) => {
    return await SettingsModel.findOneAndUpdate(
        { botId: 'HESHAN_OFC_MAIN' },
        { $set: { [key]: value } },
        { new: true, upsert: true }
    );
};

module.exports = {
    connectDB,
    getSettings,
    updateSetting,
    AuthModel
};
