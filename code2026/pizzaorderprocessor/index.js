const { createQueueHandler } = require('../shared/processing-handlers');
module.exports = createQueueHandler(require('../shared/process-order'));
