'use strict';

const GRPC_ERROR_NAMES = Object.freeze({
  1: 'CANCELLED',
  2: 'UNKNOWN',
  3: 'INVALID_ARGUMENT',
  4: 'DEADLINE_EXCEEDED',
  5: 'NOT_FOUND',
  6: 'ALREADY_EXISTS',
  7: 'PERMISSION_DENIED',
  8: 'RESOURCE_EXHAUSTED',
  9: 'FAILED_PRECONDITION',
  10: 'ABORTED',
  11: 'OUT_OF_RANGE',
  12: 'UNIMPLEMENTED',
  13: 'INTERNAL',
  14: 'UNAVAILABLE',
  15: 'DATA_LOSS',
  16: 'UNAUTHENTICATED'
});

const FIREBASE_ERROR_CODES = Object.create(null);
Object.entries(GRPC_ERROR_NAMES).forEach(([number, name]) => {
  const kebabName = name.toLowerCase().replace(/_/g, '-');
  [number, name, kebabName, `firestore/${kebabName}`].forEach((alias) => {
    FIREBASE_ERROR_CODES[alias.toLowerCase()] = name;
  });
});
Object.freeze(FIREBASE_ERROR_CODES);

const SAFE_ERROR_NAMES = new Set([
  'ApiError',
  'Error',
  'TypeError',
  'RangeError',
  'SyntaxError',
  'ReferenceError',
  'FirebaseError',
  'GoogleError',
  'FirestoreError',
  'GoogleAuthError'
]);

const SAFE_API_ERROR_CODES = new Set([
  'ADMIN_AUTH_NOT_CONFIGURED',
  'FORBIDDEN',
  'INTERNAL_ERROR',
  'INQUIRY_STORAGE_NOT_CONFIGURED',
  'INVALID_JSON',
  'INVALID_PATH_PARAMETER',
  'INVALID_PAGINATION',
  'INVALID_REPOSITORY_RESPONSE',
  'INVALID_SESSION_ADAPTER_RESPONSE',
  'METHOD_NOT_ALLOWED',
  'ORIGIN_NOT_ALLOWED',
  'ORIGIN_PROTECTION_NOT_CONFIGURED',
  'ORIGIN_REQUIRED',
  'RATE_LIMIT_BACKEND_NOT_CONFIGURED',
  'RATE_LIMIT_EXCEEDED',
  'REQUEST_TOO_LARGE',
  'REVIEW_STORAGE_NOT_CONFIGURED',
  'SERVER_CONFIGURATION_INVALID',
  'UNSUPPORTED_MEDIA_TYPE',
  'VALIDATION_ERROR'
]);

function getSafeFirebaseErrorCode(error) {
  const code = error && error.code;
  if (typeof code !== 'number' && typeof code !== 'string') return 'UNKNOWN';
  return FIREBASE_ERROR_CODES[String(code).toLowerCase()] || 'UNKNOWN';
}

function getSafeApiErrorCode(code) {
  return typeof code === 'string' && SAFE_API_ERROR_CODES.has(code)
    ? code
    : 'INTERNAL_ERROR';
}

function getSafeErrorName(error) {
  const name = error && error.name;
  return typeof name === 'string' && SAFE_ERROR_NAMES.has(name) ? name : 'Error';
}

module.exports = {
  getSafeApiErrorCode,
  getSafeErrorName,
  getSafeFirebaseErrorCode
};
