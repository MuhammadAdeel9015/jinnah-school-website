'use strict';

const { badRequest } = require('./errors');
const { getSearchParams } = require('./http');

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;
const CURSOR_PATTERN = /^[A-Za-z0-9._~-]+$/;

function readOptionalParam(searchParams, req, name) {
  const urlValue = searchParams.get(name);
  if (urlValue !== null) return urlValue;
  const queryValue = req.query && req.query[name];
  return typeof queryValue === 'string' ? queryValue : undefined;
}

function parsePagination(req) {
  const searchParams = getSearchParams(req);
  const rawLimit = readOptionalParam(searchParams, req, 'limit');
  let limit = DEFAULT_LIMIT;

  if (rawLimit !== undefined) {
    if (!/^\d+$/.test(rawLimit)) {
      throw badRequest('INVALID_PAGINATION', 'The limit must be a whole number.');
    }
    limit = Number(rawLimit);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
      throw badRequest('INVALID_PAGINATION', `The limit must be between 1 and ${MAX_LIMIT}.`);
    }
  }

  const cursor = readOptionalParam(searchParams, req, 'cursor');
  if (cursor !== undefined &&
      (!cursor || cursor.length > 256 || !CURSOR_PATTERN.test(cursor))) {
    throw badRequest('INVALID_PAGINATION', 'The cursor is invalid.');
  }

  return { limit, cursor: cursor || null };
}

function readFilter(req, name) {
  const searchParams = getSearchParams(req);
  return readOptionalParam(searchParams, req, name);
}

module.exports = { DEFAULT_LIMIT, MAX_LIMIT, parsePagination, readFilter };
