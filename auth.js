const { proto, initAuthCreds, BufferJSON } = require('@whiskeysockets/baileys');
const { AuthModel } = require('./lib/database');

const useMongoDBAuthState = async () => {
    const writeData = async (data, key) => {
        const serialized = JSON.stringify(data, BufferJSON.replacer);
        await AuthModel.findOneAndUpdate(
            { key },
            { key, value: serialized },
            { upsert: true, new: true }
        );
    };

    const readData = async (key) => {
        const doc = await AuthModel.findOne({ key });
        if (!doc) return null;
        return JSON.parse(doc.value, BufferJSON.reviver);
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
                    await Promise.all(
                        ids.map(async (id) => {
                            let value = await readData(`${type}-${id}`);
                            if (type === 'app-state-sync-key' && value) {
                                value = proto.Message.AppStateSyncKeyData.fromObject(value);
                            }
                            data[id] = value;
                        })
                    );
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
