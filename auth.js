const { proto, initAuthCreds, BufferJSON } = require('@whiskeysockets/baileys');
const { AuthModel } = require('./lib/database');

// MongoDB backed Baileys auth state
const useMongoDBAuthState = async () => {
    const writeData = async (data, key) => {
        const value = JSON.stringify(data, BufferJSON.replacer);
        await AuthModel.updateOne({ key }, { $set: { key, value } }, { upsert: true });
    };

    const readData = async (key) => {
        const doc = await AuthModel.findOne({ key }).lean();
        if (!doc) return null;
        try {
            return JSON.parse(doc.value, BufferJSON.reviver);
        } catch {
            return null;
        }
    };

    const removeData = async (key) => {
        await AuthModel.deleteOne({ key });
    };

    const clearAllAuth = async () => {
        await AuthModel.deleteMany({});
    };

    const creds = (await readData('creds')) || initAuthCreds();

    return {
        state: {
            creds,
            keys: {
                get: async (type, ids) => {
                    const data = {};
                    const keys = ids.map(id => `${type}-${id}`);
                    const docs = await AuthModel.find({ key: { $in: keys } }).lean();
                    const map = new Map(docs.map(d => [d.key, d.value]));
                    for (const id of ids) {
                        const raw = map.get(`${type}-${id}`);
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

module.exports = { useMongoDBAuthState };
