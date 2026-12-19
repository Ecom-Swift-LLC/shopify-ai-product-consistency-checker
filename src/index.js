'use strict';

module.exports = {
  ...require('./load'),
  ...require('./rules'),
  ...require('./report'),
  ai: require('./ai'),
};
