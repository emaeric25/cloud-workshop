function booleanSetting(env, name) {
    const value = env[name] ?? 'false';
    if (value !== 'true' && value !== 'false') {
        throw new Error(`${name} must be true or false.`);
    }
    return value === 'true';
}

function readSettings(env = process.env) {
    const delay = env.PROCESSING_DELAY_MS ?? '10000';
    if (!/^\d+$/.test(delay) || Number(delay) > 120000) {
        throw new Error('PROCESSING_DELAY_MS must be an integer between 0 and 120000.');
    }
    return {
        bypassServiceBus: booleanSetting(env, 'BYPASS_SERVICE_BUS'),
        enableBusyWait: booleanSetting(env, 'ENABLE_BUSY_WAIT'),
        processingDelayMs: Number(delay)
    };
}

function requiredSetting(name) {
    if (!process.env[name]) throw new Error(`Missing setting: ${name}`);
    return process.env[name];
}

module.exports = { readSettings, requiredSetting };
