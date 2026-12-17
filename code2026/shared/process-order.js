const { saveOrder } = require('./sql');
const { readSettings } = require('./settings');
const { createProcessor } = require('./processor');

module.exports = createProcessor({ saveOrder, settings: readSettings() });
