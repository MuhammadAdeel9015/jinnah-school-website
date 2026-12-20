'use strict';

const { randomUUID } = require('node:crypto');
const { ApiError } = require('./errors');

const JSON_BODY_LIMIT = 16 * 1024;

function getHeader(req, name) {
  const headers = req.headers || {};
  const key = Object.keys(headers).find((header) => header.toLowerCase() === name.toLowerCase());
  const value = key ? headers[key] : undefined;
  return Array.isArray(value) ? value[0] : value;
}

function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

function sanitizeDiagnosticName(value, fallback) {
  return typeof value === 'string' &&
    /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/.test(value)
    ? value
    : fallback;
}

function sanitizeDiagnosticCode(value, fallback) {
  return typeof value === 'string' &&
    /^[A-Za-z0-9_-]{1,64}$/.test(value)
    ? value
    : fallback;
}

function getSafeOperation(req) {
  let pathname = '';
  try {
    pathname = new URL(req.url || '/', 'http://localhost').pathname;
  } catch {
    return 'api.request';
  }

  if (/^\/api\/reviews\/?$/.test(pathname)) {
    return String(req.method || '').toUpperCase() === 'GET'
      ? 'reviews.listPublished'
      : 'reviews.request';
  }
  if (/^\/api\/inquiries\/?$/.test(pathname)) return 'inquiries.request';
  if (/^\/api\/admin\/inquiries\/?$/.test(pathname)) return 'admin.inquiries.request';
  if (/^\/api\/admin\/reviews\/?$/.test(pathname)) return 'admin.reviews.request';
  if (/^\/api\/admin\/session\/?$/.test(pathname)) return 'admin.session.request';
  return 'api.request';
}

function sendData(res, status, data, requestId) {
  sendJson(res, status, { data, requestId });
}

function requireMethod(req, res, allowedMethods) {
  const method = String(req.method || '').toUpperCase();
  if (!allowedMethods.includes(method)) {
    res.setHeader('Allow', allowedMethods.join(', '));
    throw new ApiError(405, 'METHOD_NOT_ALLOWED', 'This HTTP method is not supported.');
  }
}

async function readJsonBody(req) {
  const contentType = getHeader(req, 'content-type') || '';
  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
    throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Send the request as JSON.');
  }

  const contentLength = Number(getHeader(req, 'content-length'));
  if (Number.isFinite(contentLength) && contentLength > JSON_BODY_LIMIT) {
    throw new ApiError(413, 'REQUEST_TOO_LARGE', 'The request body is too large.');
  }

  let body = req.body;
  if (Buffer.isBuffer(body)) {
    body = body.toString('utf8');
  }

  if (typeof body === 'string') {
    if (Buffer.byteLength(body, 'utf8') > JSON_BODY_LIMIT) {
      throw new ApiError(413, 'REQUEST_TOO_LARGE', 'The request body is too large.');
    }
    try {
      body = JSON.parse(body);
    } catch {
      throw new ApiError(400, 'INVALID_JSON', 'The request body must be valid JSON.');
    }
  } else if (body !== undefined) {
    let serialized;
    try {
      serialized = JSON.stringify(body);
    } catch {
      throw new ApiError(400, 'INVALID_JSON', 'The request body must be valid JSON.');
    }
    if (Buffer.byteLength(serialized, 'utf8') > JSON_BODY_LIMIT) {
      throw new ApiError(413, 'REQUEST_TOO_LARGE', 'The request body is too large.');
    }
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ApiError(400, 'INVALID_JSON', 'The request body must be a JSON object.');
  }
  return body;
}

function getSearchParams(req) {
  const url = new URL(req.url || '/', 'http://localhost');
  return url.searchParams;
}

function getRouteParam(req, name) {
  const value = req.query && req.query[name];
  if (typeof value === 'string') return value;

  const pathname = new URL(req.url || '/', 'http://localhost').pathname;
  const segment = pathname.split('/').filter(Boolean).pop();
  if (!segment) return '';
  try {
    return decodeURIComponent(segment);
  } catch {
    throw new ApiError(400, 'INVALID_PATH_PARAMETER', 'A path parameter is invalid.');
  }
}

function withErrorHandling(handler) {
  return async function apiHandler(req, res) {
    const requestId = randomUUID();
    res.setHeader('X-Request-Id', requestId);

    try {
      await handler(req, res, { requestId });
    } catch (error) {
      const isApiError = error instanceof ApiError;
      const status = isApiError ? error.status : 500;
      const code = isApiError ? error.code : 'INTERNAL_ERROR';
      const message = status < 500
        ? error.message
        : status === 503
          ? 'This service is temporarily unavailable.'
          : 'An unexpected error occurred.';

      if (status >= 500) {
        const errorName = sanitizeDiagnosticName(error && error.name, 'Error');
        const rawCode = isApiError ? error.code : error && error.code;
        const errorCode = sanitizeDiagnosticCode(rawCode, 'UNEXPECTED_ERROR');
        console.error(JSON.stringify({
          name: errorName,
          code: errorCode,
          operation: getSafeOperation(req),
          requestId
        }));
      }

      const responseError = { code, message, requestId };
      if (isApiError && status < 500 && error.details) responseError.details = error.details;
      sendJson(res, status, { error: responseError });
    }
  };
}

module.exports = {
  getHeader,
  getRouteParam,
  getSearchParams,
  readJsonBody,
  requireMethod,
  sendData,
  sendJson,
  withErrorHandling
};
