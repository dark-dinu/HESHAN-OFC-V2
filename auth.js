const { proto, initAuthCreds, BufferJSON } = require('@whiskeysockets/baileys');
const { AuthModel } = require('./lib/database');

function normalizeSessionId(sessionId = 'main') {
    const clean = String(sessionId || 'main')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '_');
    return clean || 'main';
}

function scopedKey(sessionId, key) {
    return `${sessionId}::${key}`;
}

// MongoDB backed Baileys auth state per sessionId
const useMongoDBAuthState = async (rawSessionId = 'main') => {
    const sessionId = normalizeSessionId(rawSessionId);

    const writeData = async (data, key) => {
        const k = scopedKey(sessionId, key);
        const value = JSON.stringify(data, BufferJSON.replacer);
        await AuthModel.updateOne({ key: k }, { $set: { key: k, value } }, { upsert: true });
    };

    const readData = async (key) => {
        const k = scopedKey(sessionId, key);
        const doc = await AuthModel.findOne({ key: k }).lean();
        if (!doc) return null;
        try {
            return JSON.parse(doc.value, BufferJSON.reviver);
        } catch {
            return null;
        }
    };

    const removeData = async (key) => {
        const k = scopedKey(sessionId, key);
        await AuthModel.deleteOne({ key: k });
    };

    const clearAllAuth = async () => {
        const prefix = `${sessionId}::`;
        const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        await AuthModel.deleteMany({ key: new RegExp(`^${escaped}`) });
    };

    const creds = (await readData('creds')) || initAuthCreds();

    return {
        sessionId,
        state: {
            creds,
            keys: {
                get: async (type, ids) => {
                    const data = {};
                    const keyPairs = ids.map(id => ({ id, fullKey: scopedKey(sessionId, `${type}-${id}`) }));
                    const docs = await AuthModel.find({ key: { $in: keyPairs.map(x => x.fullKey) } }).lean();
                    const map = new Map(docs.map(d => [d.key, d.value]));
                    for (const { id, fullKey } of keyPairs) {
                        const raw = map.get(fullKey);
                        let value = null;
                        if (raw) {
                            try { value = JSON.parse(raw, BufferJSON.reviver); } catch { value = null; }
                        }
                        if (type === 'app-state-sync-key' && value) {
                            value = proto.Message.AppStateSyncKeyData.fromObject(value);
                        }
                        data[id] = value;
                    }
                    return data;
                },
                set: async (data) => {
                    const tasks = [];
                    for (const category in data) {
                        for (const id in data[category]) {
                            const value = data[category][id];
                            const key = `${category}-${id}`;
                            tasks.push(value ? writeData(value, key) : removeData(key));
                        }
                    }
                    await Promise.all(tasks);
                }
            }
        },
        saveCreds: () => writeData(creds, 'creds'),
        clearAllAuth
    };
};

module.exports = { useMongoDBAuthState, normalizeSessionId, scopedKey };
