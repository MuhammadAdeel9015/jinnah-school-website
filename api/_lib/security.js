'use strict';

const { ApiError } = require('./errors');
const { getHeader } = require('./http');
const { parseEnvironment } = require('./env');

function assertAllowedOrigin(req, config = parseEnvironment()) {
  if (!config.allowedOrigin) {
    throw new ApiError(
      503,
      'ORIGIN_PROTECTION_NOT_CONFIGURED',
      'Admin operations are unavailable until origin protection is configured.'
    );
  }

  const origin = getHeader(req, 'origin');
  if (!origin) {
    throw new ApiError(403, 'ORIGIN_REQUIRED', 'A trusted request origin is required.');
  }

  let normalizedOrigin;
  try {
    normalizedOrigin = new URL(origin).origin;
  } catch {
    throw new ApiError(403, 'ORIGIN_NOT_ALLOWED', 'The request origin is not allowed.');
  }
  if (normalizedOrigin !== origin || normalizedOrigin !== config.allowedOrigin) {
    throw new ApiError(403, 'ORIGIN_NOT_ALLOWED', 'The request origin is not allowed.');
  }
}

module.exports = { assertAllowedOrigin };
