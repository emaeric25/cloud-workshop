const { performance } = require('node:perf_hooks');
const { validateEnvelope } = require('./orders');

function busyWait(milliseconds) {
    const start = performance.now();
    while (performance.now() - start < milliseconds) {
        // Intentionally block the worker to demonstrate a CPU-bound bottleneck.
    }
}

function createProcessor({ saveOrder, settings, wait = busyWait }) {
    return async function processOrder(input, mode) {
        const order = validateEnvelope(input);
        if (settings.enableBusyWait) wait(settings.processingDelayMs);
        await saveOrder(order, mode);
        return { orderId: order.orderId, status: 'completed' };
    };
}

module.exports = { createProcessor, busyWait };
