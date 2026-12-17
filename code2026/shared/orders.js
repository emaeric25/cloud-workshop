const { randomUUID } = require('node:crypto');

function normalizeOrder(body) {
    if (!body || typeof body !== 'object' ||
        typeof body.name !== 'string' || !body.name.trim() || body.name.length > 200 ||
        typeof body.address !== 'string' || !body.address.trim() || body.address.length > 500) {
        throw new Error('Provide name (up to 200 characters) and address (up to 500 characters).');
    }
    let pizzas = body.pizzas;
    if (typeof pizzas === 'string') {
        try {
            pizzas = JSON.parse(pizzas);
        } catch {
            throw new Error('Pizzas must contain valid JSON.');
        }
    }
    if (pizzas && !Array.isArray(pizzas) && typeof pizzas === 'object') {
        pizzas = Object.entries(pizzas).map(([name, quantity]) => ({ name, quantity }));
    }
    if (!Array.isArray(pizzas) || pizzas.length === 0 || pizzas.some(pizza =>
        !pizza || typeof pizza.name !== 'string' || !pizza.name.trim() ||
        !Number.isFinite(Number(pizza.quantity)) || Number(pizza.quantity) <= 0)) {
        throw new Error('Provide at least one pizza; every pizza needs a name and positive quantity.');
    }
    if (body.orderTime !== undefined && typeof body.orderTime !== 'string') {
        throw new Error('Invalid orderTime.');
    }
    const orderTime = body.orderTime === undefined ? new Date() : new Date(body.orderTime);
    if (Number.isNaN(orderTime.getTime())) throw new Error('Invalid orderTime.');
    return {
        name: body.name.trim(),
        address: body.address.trim(),
        orderTime: orderTime.toISOString(),
        pizzas: pizzas.map(pizza => ({ name: pizza.name.trim(), quantity: Number(pizza.quantity) }))
    };
}

function createOrder(body, participantId) {
    if (typeof participantId !== 'string' || !/^[a-z][a-z0-9]{1,9}$/.test(participantId)) {
        throw new Error('Invalid PARTICIPANT_ID.');
    }
    return { ...normalizeOrder(body), orderId: randomUUID(), participantId };
}

function validateEnvelope(order) {
    if (!order || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(order.orderId) ||
        typeof order.participantId !== 'string' || !/^[a-z][a-z0-9]{1,9}$/.test(order.participantId) ||
        typeof order.orderTime !== 'string') {
        throw new Error('Invalid order envelope.');
    }
    return { ...normalizeOrder(order), orderId: order.orderId, participantId: order.participantId };
}

module.exports = { createOrder, validateEnvelope };
