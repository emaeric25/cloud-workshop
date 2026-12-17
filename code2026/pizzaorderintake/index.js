const { ServiceBusClient } = require('@azure/service-bus');
const { DefaultAzureCredential } = require('@azure/identity');
const { createIntake } = require('../shared/intake');
const { readSettings, requiredSetting } = require('../shared/settings');

const settings = readSettings();
const participantId = requiredSetting('PARTICIPANT_ID');
if (!/^[a-z][a-z0-9]{1,9}$/.test(participantId)) throw new Error('Invalid PARTICIPANT_ID.');
let sender;

module.exports = createIntake({
    settings,
    participantId,
    async sendOrder(order) {
        if (!sender) {
            const client = new ServiceBusClient(
                requiredSetting('ServiceBusConnection__fullyQualifiedNamespace'),
                new DefaultAzureCredential()
            );
            sender = client.createSender(requiredSetting('SERVICE_BUS_QUEUE_NAME'));
        }
        await sender.sendMessages({ body: order, messageId: order.orderId, contentType: 'application/json' });
    },
    async callProcessor(order) {
        const url = new URL(requiredSetting('PROCESSOR_URL'));
        if (url.protocol !== 'https:' && url.hostname !== 'localhost') {
            throw new Error('PROCESSOR_URL must use HTTPS except on localhost.');
        }
        const key = url.hostname === 'localhost' ? process.env.PROCESSOR_FUNCTION_KEY : requiredSetting('PROCESSOR_FUNCTION_KEY');
        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...(key ? { 'x-functions-key': key } : {}) },
            body: JSON.stringify(order),
            signal: AbortSignal.timeout(210000)
        });
        if (!response.ok) throw new Error(`Processor returned HTTP ${response.status}.`);
        const result = await response.json();
        if (result.orderId !== order.orderId || result.status !== 'completed') {
            throw new Error('Processor did not confirm completion.');
        }
    }
});
