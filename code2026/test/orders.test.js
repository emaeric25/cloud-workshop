const { test } = require('node:test');
const assert = require('node:assert/strict');
const { performance } = require('node:perf_hooks');
const { createIntake } = require('../shared/intake');
const { createProcessor, busyWait } = require('../shared/processor');
const { createQueueHandler, createHttpHandler } = require('../shared/processing-handlers');
const { createOrder } = require('../shared/orders');
const { readSettings } = require('../shared/settings');

const body = { name: 'Mario', address: 'Example street 1', pizzas: [{ name: 'Margherita', quantity: 2 }] };
const settings = { bypassServiceBus: false, enableBusyWait: false, processingDelayMs: 10000 };
function context() {
    return { log: { warn() {}, error() {} } };
}
function deferred() {
    let resolve;
    const promise = new Promise(done => { resolve = done; });
    return { promise, resolve };
}

test('queued intake waits for send confirmation but not for processing', async () => {
    const sent = deferred();
    const ctx = context();
    let message;
    const intake = createIntake({
        settings, participantId: 'demo',
        async sendOrder(order) { message = order; await sent.promise; },
        async callProcessor() { assert.fail('Must not bypass'); }
    });
    const invocation = intake(ctx, { body });
    assert.equal(ctx.res, undefined);
    sent.resolve();
    await invocation;
    assert.equal(ctx.res.status, 202);
    assert.equal(ctx.res.body.status, 'accepted');
    assert.equal(ctx.res.body.orderId, message.orderId);
    let saved;
    const processOrder = createProcessor({ settings, async saveOrder(order, mode) { saved = { order, mode }; } });
    await createQueueHandler(processOrder)(context(), message);
    assert.equal(saved.order.orderId, message.orderId);
    assert.equal(saved.mode, 'async');
});

test('bypass calls the processor and responds only after SQL completes', async () => {
    const committed = deferred();
    let saved;
    const processOrder = createProcessor({
        settings,
        async saveOrder(order, mode) { saved = { order, mode }; await committed.promise; }
    });
    const http = createHttpHandler(processOrder);
    const ctx = context();
    const intake = createIntake({
        settings: { ...settings, bypassServiceBus: true }, participantId: 'demo',
        async sendOrder() { assert.fail('Must not enqueue'); },
        async callProcessor(order) {
            const processorContext = context();
            await http(processorContext, { body: order });
            assert.equal(processorContext.res.status, 200);
        }
    });
    const invocation = intake(ctx, { body });
    assert.equal(ctx.res, undefined);
    committed.resolve();
    await invocation;
    assert.equal(ctx.res.status, 200);
    assert.equal(ctx.res.body.status, 'completed');
    assert.equal(ctx.res.body.orderId, saved.order.orderId);
    assert.equal(saved.mode, 'sync');
});

for (const bypassServiceBus of [false, true]) {
    test(`submission failure is not acknowledged (bypass=${bypassServiceBus})`, async () => {
        const fail = async () => { throw new Error('Dependency unavailable'); };
        const ctx = context();
        await createIntake({
            settings: { ...settings, bypassServiceBus }, participantId: 'demo',
            sendOrder: fail, callProcessor: fail
        })(ctx, { body });
        assert.equal(ctx.res.status, 502);
        assert.ok(ctx.res.body.orderId);
        assert.equal(ctx.res.body.status, undefined);
    });
}

test('SQL failure propagates for queue retry and fails HTTP processing', async () => {
    const error = new Error('SQL unavailable');
    const processOrder = createProcessor({ settings, async saveOrder() { throw error; } });
    const order = createOrder(body, 'demo');
    await assert.rejects(createQueueHandler(processOrder)(context(), order), error);
    const ctx = context();
    await createHttpHandler(processOrder)(ctx, { body: order });
    assert.equal(ctx.res.status, 500);
});

test('busy wait is optional and happens before saving on both paths', async () => {
    for (const mode of ['sync', 'async']) {
        for (const enableBusyWait of [false, true]) {
            const events = [];
            const processOrder = createProcessor({
                settings: { ...settings, enableBusyWait },
                wait(ms) { events.push(ms); },
                async saveOrder() { events.push('saved'); }
            });
            await processOrder(createOrder(body, 'demo'), mode);
            assert.deepEqual(events, enableBusyWait ? [10000, 'saved'] : ['saved']);
        }
    }
});

test('busy wait consumes the requested duration without yielding the event loop', async () => {
    let yielded = false;
    const turn = new Promise(resolve => setImmediate(() => { yielded = true; resolve(); }));
    const start = performance.now();
    busyWait(15);
    assert.ok(performance.now() - start >= 15);
    assert.equal(yielded, false);
    await turn;
});

test('invalid input cannot enqueue or call the processor', async () => {
    const intake = createIntake({
        settings, participantId: 'demo',
        async sendOrder() { assert.fail('Invalid order sent'); },
        async callProcessor() { assert.fail('Invalid order processed'); }
    });
    for (const invalid of [
        {}, { ...body, name: 'x'.repeat(201) }, { ...body, address: 'x'.repeat(501) },
        { ...body, pizzas: [] }, { ...body, pizzas: '{' },
        { ...body, pizzas: [{ name: 'Pizza', quantity: -1 }] },
        { ...body, pizzas: [...body.pizzas, { name: '', quantity: 1 }] },
        { ...body, orderTime: 'not a date' }, { ...body, orderTime: null }
    ]) {
        const ctx = context();
        await intake(ctx, { body: invalid });
        assert.equal(ctx.res.status, 400);
    }
});

test('retains pizza string/object formats and normalizes numeric quantities', () => {
    for (const pizzas of ['[{"name":" Pizza ","quantity":"2"}]', { ' Pizza ': '2' }]) {
        assert.deepEqual(createOrder({ ...body, pizzas }, 'demo').pizzas, [{ name: 'Pizza', quantity: 2 }]);
    }
});

test('malformed queue messages throw before delay or SQL', async () => {
    const processOrder = createProcessor({
        settings: { ...settings, enableBusyWait: true },
        wait() { assert.fail('Invalid message delayed'); },
        async saveOrder() { assert.fail('Invalid message saved'); }
    });
    await assert.rejects(processOrder(body, 'async'), /Invalid order envelope/);
    const { participantId, ...missingParticipant } = createOrder(body, 'demo');
    await assert.rejects(processOrder(missingParticipant, 'async'), /Invalid order envelope/);
});

test('rejects invalid toggles and delay values rather than silently defaulting', () => {
    for (const env of [
        { ENABLE_BUSY_WAIT: 'yes' }, { BYPASS_SERVICE_BUS: '1' },
        { PROCESSING_DELAY_MS: '-1' }, { PROCESSING_DELAY_MS: '120001' },
        { PROCESSING_DELAY_MS: '1.5' }, { PROCESSING_DELAY_MS: '' }
    ]) {
        assert.throws(() => readSettings(env));
    }
    assert.equal(readSettings({ PROCESSING_DELAY_MS: '120000' }).processingDelayMs, 120000);
    assert.equal(readSettings({ PROCESSING_DELAY_MS: '0' }).processingDelayMs, 0);
});

function setEnvironment(t, values) {
    for (const [name, value] of Object.entries(values)) {
        const previous = process.env[name];
        process.env[name] = value;
        t.after(() => {
            if (previous === undefined) delete process.env[name];
            else process.env[name] = previous;
        });
    }
    const path = require.resolve('../pizzaorderintake');
    delete require.cache[path];
    t.after(() => { delete require.cache[path]; });
}

test('HTTP bypass sends the function key and checks the completion response', async t => {
    setEnvironment(t, {
        PARTICIPANT_ID: 'demo', BYPASS_SERVICE_BUS: 'true',
        PROCESSOR_URL: 'https://processor.example/api/pizzaorderprocessorhttp',
        PROCESSOR_FUNCTION_KEY: 'test-key'
    });
    let responseKind = 'completed';
    const fetchMock = t.mock.method(globalThis, 'fetch', async (url, options) => {
        assert.equal(url.href, process.env.PROCESSOR_URL);
        assert.equal(options.headers['x-functions-key'], 'test-key');
        assert.equal(options.method, 'POST');
        const order = JSON.parse(options.body);
        return {
            ok: responseKind !== 'http-error',
            status: responseKind === 'http-error' ? 500 : 200,
            async json() { return { orderId: order.orderId, status: responseKind }; }
        };
    });
    const intake = require('../pizzaorderintake');
    for (const kind of ['completed', 'accepted', 'http-error']) {
        responseKind = kind;
        const ctx = context();
        await intake(ctx, { body });
        assert.equal(ctx.res.status, kind === 'completed' ? 200 : 502);
    }
    assert.equal(fetchMock.mock.callCount(), 3);
});

test('queue intake sends a JSON message with the correlated UUID', async t => {
    setEnvironment(t, {
        PARTICIPANT_ID: 'demo', BYPASS_SERVICE_BUS: 'false',
        ServiceBusConnection__fullyQualifiedNamespace: 'example.servicebus.windows.net',
        SERVICE_BUS_QUEUE_NAME: 'orders'
    });
    const { ServiceBusClient } = require('@azure/service-bus');
    let message;
    t.mock.method(ServiceBusClient.prototype, 'createSender', queue => {
        assert.equal(queue, 'orders');
        return { async sendMessages(value) { message = value; } };
    });
    const ctx = context();
    await require('../pizzaorderintake')(ctx, { body });
    assert.equal(ctx.res.status, 202);
    assert.equal(message.messageId, ctx.res.body.orderId);
    assert.equal(message.contentType, 'application/json');
    assert.equal(message.body.participantId, 'demo');
    assert.deepEqual(message.body.pizzas, body.pizzas);
});
