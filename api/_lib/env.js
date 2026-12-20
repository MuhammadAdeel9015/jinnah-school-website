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

function parseFirebaseServiceAccount(source, projectId) {
  const encoded = optionalValue(source, 'FIREBASE_SERVICE_ACCOUNT_BASE64');
  if (!encoded) return undefined;
  if (encoded.length > 1024 * 1024 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
    throw invalidEnvironment();
  }

  let account;
  try {
    const bytes = Buffer.from(encoded, 'base64');
    if (bytes.toString('base64') !== encoded) throw invalidEnvironment();
    account = JSON.parse(bytes.toString('utf8'));
  } catch {
    throw invalidEnvironment();
  }

  if (!account || typeof account !== 'object' ||
      typeof account.project_id !== 'string' ||
      account.project_id !== projectId ||
      typeof account.client_email !== 'string' ||
      typeof account.private_key !== 'string' ||
      !account.private_key.trim()) {
    throw invalidEnvironment();
  }
  return account;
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
  const firebaseProjectId = optionalValue(source, 'FIREBASE_PROJECT_ID') ||
    'jinnah-school-website';
  if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(firebaseProjectId)) {
    throw invalidEnvironment();
  }

  const config = {
    nodeEnv: optionalValue(source, 'NODE_ENV') || 'development',
    allowedOrigin: optionalValue(source, 'ALLOWED_ORIGIN'),
    firebaseProjectId,
    firebaseServiceAccount: parseFirebaseServiceAccount(source, firebaseProjectId)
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

  return Object.freeze(config);
}

module.exports = { parseEnvironment };
