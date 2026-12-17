const { createHttpHandler } = require('../shared/processing-handlers');
module.exports = createHttpHandler(require('../shared/process-order'));
