module.exports = async function (context, req) {
    context.log('Pizza order HTTP trigger invoked');
 
    const requestBody = req.body || {};
 
    const name = requestBody.name;
    const address = requestBody.address;
    const providedOrderTime = requestBody.orderTime;
    let pizzasRaw = requestBody.pizzas;
 
    if (typeof pizzasRaw === 'string') {
        try {
            pizzasRaw = JSON.parse(pizzasRaw);
        } catch (e) {
            // leave as-is; it will fail validation below
        }
    }
 
    const pizzas = normalizePizzas(pizzasRaw);
 
    if (!name || !address) {
        context.res = {
            status: 400,
            body: { error: 'Missing required fields: name and address are required.' }
        };
        return;
    }
 
    if (pizzas.length === 0) {
        context.res = {
            status: 400,
            body: { error: 'Invalid pizzas: provide at least one pizza with a positive quantity.' }
        };
        return;
    }
 
    const orderTime = isValidDateTime(providedOrderTime) ? new Date(providedOrderTime).toISOString() : new Date().toISOString();
 
    const order = {
        name,
        address,
        orderTime,
        pizzas
    };
 
    //context.bindings.order = JSON.stringify(order, null, 2);
 
    context.res = {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
        body: {
            message: 'Order received',
            order
        }
    };
 
        context.bindings.pizzaOrdersOutput = {
        name,
        address,
        orderTime,
        pizzas: JSON.stringify(pizzas)
    };
};
 
function normalizePizzas(pizzasInput) {
    const normalized = [];
    if (!pizzasInput) {
        return normalized;
    }
 
    if (Array.isArray(pizzasInput)) {
        for (const item of pizzasInput) {
            if (item && typeof item === 'object') {
                const pizzaName = item.name;
                const quantity = Number(item.quantity);
                if (typeof pizzaName === 'string' && pizzaName.trim() && Number.isFinite(quantity) && quantity > 0) {
                    normalized.push({ name: pizzaName.trim(), quantity });
                }
            }
        }
        return normalized;
    }
 
    if (typeof pizzasInput === 'object') {
        for (const [pizzaName, qty] of Object.entries(pizzasInput)) {
            const quantity = Number(qty);
            if (typeof pizzaName === 'string' && pizzaName.trim() && Number.isFinite(quantity) && quantity > 0) {
                normalized.push({ name: pizzaName.trim(), quantity });
            }
        }
        return normalized;
    }
 
    return normalized; // unsupported format
}
 
function isValidDateTime(value) {
    if (!value) return false;
    const date = new Date(value);
    return !isNaN(date.getTime());
}