const sql = require('mssql');
const { DefaultAzureCredential } = require('@azure/identity');
const { requiredSetting } = require('./settings');

const credential = new DefaultAzureCredential();

async function saveOrder(order, mode) {
    const token = await credential.getToken('https://database.windows.net/.default');
    const pool = new sql.ConnectionPool({
        server: requiredSetting('SQL_SERVER'),
        database: requiredSetting('SQL_DATABASE'),
        authentication: { type: 'azure-active-directory-access-token', options: { token: token.token } },
        options: { encrypt: true, trustServerCertificate: false }
    });
    try {
        await pool.connect();
        await pool.request()
            .input('id', sql.UniqueIdentifier, order.orderId)
            .input('participant', sql.VarChar(10), order.participantId)
            .input('mode', sql.VarChar(5), mode)
            .input('name', sql.NVarChar(200), order.name)
            .input('address', sql.NVarChar(500), order.address)
            .input('time', sql.DateTime2, new Date(order.orderTime))
            .input('pizzas', sql.NVarChar(sql.MAX), JSON.stringify(order.pizzas))
            .query(`
                BEGIN TRY
                    INSERT INTO dbo.pizzaorders
                        (order_id, participant_id, processing_mode, name, address, order_time, pizzas)
                    VALUES (@id, @participant, @mode, @name, @address, @time, @pizzas);
                END TRY
                BEGIN CATCH
                    -- The order UUID primary key makes redelivery after commit safe.
                    IF ERROR_NUMBER() <> 2627 THROW;
                END CATCH;
            `);
    } finally {
        await pool.close();
    }
}

module.exports = { saveOrder };
