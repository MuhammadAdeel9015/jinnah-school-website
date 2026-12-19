'use strict';

class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function badRequest(code, message, details) {
  return new ApiError(400, code, message, details);
}

function unavailable(code, message) {
  return new ApiError(503, code, message);
}

module.exports = { ApiError, badRequest, unavailable };
