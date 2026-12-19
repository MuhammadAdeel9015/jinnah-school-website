'use strict';

const { ApiError } = require('./errors');

function invalidEnvironment() {
  return new ApiError(
    500,
    'SERVER_CONFIGURATION_INVALID',
    'The server configuration is invalid.'
  );
}

function optionalValue(source, key) {
  const value = source[key];
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function parseOrigin(value) {
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw invalidEnvironment();
  }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.origin !== value) {
    throw invalidEnvironment();
  }
  return parsed.origin;
}

function parseEnvironment(source = process.env) {
  const config = {
    nodeEnv: optionalValue(source, 'NODE_ENV') || 'development',
    allowedOrigin: optionalValue(source, 'ALLOWED_ORIGIN'),
    supabaseUrl: optionalValue(source, 'SUPABASE_URL'),
    supabaseAnonKey: optionalValue(source, 'SUPABASE_ANON_KEY'),
    supabaseServiceRoleKey: optionalValue(source, 'SUPABASE_SERVICE_ROLE_KEY'),
    upstashUrl: optionalValue(source, 'UPSTASH_REDIS_REST_URL'),
    upstashToken: optionalValue(source, 'UPSTASH_REDIS_REST_TOKEN'),
    rateLimitHmacKey: optionalValue(source, 'RATE_LIMIT_HMAC_KEY'),
    sessionSecret: optionalValue(source, 'SESSION_SECRET')
  };

  if (!['development', 'test', 'production'].includes(config.nodeEnv)) {
    throw invalidEnvironment();
  }
  if (config.allowedOrigin) {
    config.allowedOrigin = parseOrigin(config.allowedOrigin);
    if (config.nodeEnv === 'production' && config.allowedOrigin.startsWith('http://')) {
      throw invalidEnvironment();
    }
  }

  const supabaseValues = [
    config.supabaseUrl,
    config.supabaseAnonKey,
    config.supabaseServiceRoleKey
  ];
  if (supabaseValues.some(Boolean) && !supabaseValues.every(Boolean)) {
    throw invalidEnvironment();
  }
  if (config.supabaseUrl) {
    try {
      const parsed = new URL(config.supabaseUrl);
      const isLocal = ['localhost', '127.0.0.1'].includes(parsed.hostname);
      if (!['http:', 'https:'].includes(parsed.protocol) ||
          (parsed.protocol !== 'https:' && !isLocal)) {
        throw invalidEnvironment();
      }
    } catch {
      throw invalidEnvironment();
    }
  }

  const rateLimitValues = [
    config.upstashUrl,
    config.upstashToken,
    config.rateLimitHmacKey
  ];
  if (rateLimitValues.some(Boolean) && !rateLimitValues.every(Boolean)) {
    throw invalidEnvironment();
  }
  if (config.rateLimitHmacKey &&
      Buffer.byteLength(config.rateLimitHmacKey, 'utf8') < 32) {
    throw invalidEnvironment();
  }
  if (config.upstashUrl) {
    try {
      if (new URL(config.upstashUrl).protocol !== 'https:') throw invalidEnvironment();
    } catch {
      throw invalidEnvironment();
    }
  }

  if (config.sessionSecret && Buffer.byteLength(config.sessionSecret, 'utf8') < 32) {
    throw invalidEnvironment();
  }

  return Object.freeze(config);
}

module.exports = { parseEnvironment };
