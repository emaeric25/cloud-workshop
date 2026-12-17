const { createOrder } = require('./orders');

function createIntake({ settings, participantId, sendOrder, callProcessor }) {
    return async function (context, req) {
        let order;
        try {
            order = createOrder(req.body, participantId);
        } catch (error) {
            context.log.warn('Order validation failed');
            context.res = { status: 400, body: { error: error.message } };
            return;
        }
        try {
            if (settings.bypassServiceBus) {
                await callProcessor(order);
            } else {
                await sendOrder(order);
            }
            context.res = {
                status: settings.bypassServiceBus ? 200 : 202,
                body: {
                    orderId: order.orderId,
                    status: settings.bypassServiceBus ? 'completed' : 'accepted',
                    order
                }
            };
        } catch {
            context.log.error('Order submission failed', { orderId: order.orderId });
            context.res = { status: 502, body: { error: 'Order submission failed.', orderId: order.orderId } };
        }
    };
}

module.exports = { createIntake };
