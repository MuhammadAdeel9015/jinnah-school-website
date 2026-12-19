'use strict';

const { unavailable } = require('./errors');

function createUnavailableRateLimiter() {
  return Object.freeze({
    async assertAllowed() {
      throw unavailable(
        'RATE_LIMIT_BACKEND_NOT_CONFIGURED',
        'Submissions are unavailable until a shared rate-limit provider is configured.'
      );
    }
  });
}

module.exports = { createUnavailableRateLimiter };
