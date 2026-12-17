function createQueueHandler(processOrder) {
    return async function (context, message) {
        try {
            await processOrder(message, 'async');
        } catch (error) {
            context.log.error('Queued order processing failed');
            throw error;
        }
    };
}

function createHttpHandler(processOrder) {
    return async function (context, req) {
        try {
            context.res = { status: 200, body: await processOrder(req.body, 'sync') };
        } catch {
            context.log.error('Direct order processing failed');
            context.res = { status: 500, body: { error: 'Order processing failed.' } };
        }
    };
}

module.exports = { createQueueHandler, createHttpHandler };
