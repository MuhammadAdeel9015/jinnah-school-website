'use strict';

const { ApiError } = require('./errors');
const {
  getRouteParam,
  readJsonBody,
  requireMethod,
  sendData,
  withErrorHandling
} = require('./http');
const { parseEnvironment } = require('./env');
const { parsePagination, readFilter } = require('./pagination');
const {
  INQUIRY_STATUSES,
  REVIEW_STATUSES,
  validateInquiryStatus,
  validateRecordId,
  validateReviewStatus,
  validateStatusBody
} = require('./validation');

function validateAdminInquiryFilters(req) {
  const status = readFilter(req, 'status');
  const kind = readFilter(req, 'kind');
  if (status && !INQUIRY_STATUSES.includes(status)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'The inquiry status filter is invalid.', {
      fields: ['status']
    });
  }
  if (kind && !['contact', 'admission'].includes(kind)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'The inquiry kind filter is invalid.', {
      fields: ['kind']
    });
  }
  return { ...parsePagination(req), status: status || null, kind: kind || null };
}

function validateAdminReviewFilters(req) {
  const status = readFilter(req, 'status');
  if (status && !REVIEW_STATUSES.includes(status)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'The review status filter is invalid.', {
      fields: ['status']
    });
  }
  return { ...parsePagination(req), status: status || null };
}

function getRecordId(req) {
  return validateRecordId(getRouteParam(req, 'id'));
}

function sendSessionResult(res, status, result, requestId) {
  const cookies = result && result.setCookies;
  if (cookies !== undefined) {
    if (!Array.isArray(cookies) ||
        cookies.some((cookie) => {
          if (typeof cookie !== 'string' || /[\r\n]/.test(cookie)) return true;
          const parts = cookie.split(';').map((part) => part.trim());
          const pair = parts[0];
          const name = pair.split('=', 1)[0];
          const hasExactlyOne = (pattern) =>
            parts.filter((part) => pattern.test(part)).length === 1;
          return !pair.includes('=') ||
            !/^__Host-[A-Za-z0-9_-]+$/.test(name) ||
            !hasExactlyOne(/^path=\/$/i) ||
            !hasExactlyOne(/^httponly$/i) ||
            !hasExactlyOne(/^secure$/i) ||
            !hasExactlyOne(/^samesite=strict$/i) ||
            parts.some((part) => /^domain=/i.test(part));
        })) {
      throw new ApiError(500, 'INVALID_SESSION_ADAPTER_RESPONSE', 'The session service returned an invalid response.');
    }
    if (cookies.length) res.setHeader('Set-Cookie', cookies);
  }
  if (result && result.signedOut === true) {
    sendData(res, status, { signedOut: true }, requestId);
    return;
  }
  const admin = result && result.admin;
  if (!result || result.authenticated !== true || !admin ||
      typeof admin.userId !== 'string' ||
      !['admin', 'inquiry_manager'].includes(admin.role)) {
    throw new ApiError(500, 'INVALID_SESSION_ADAPTER_RESPONSE', 'The session service returned an invalid response.');
  }
  sendData(res, status, {
    authenticated: true,
    admin: { userId: admin.userId, role: admin.role }
  }, requestId);
}

function createHandlers({
  inquiryService,
  reviewService,
  adminService,
  validateEnvironment = parseEnvironment
}) {
  const route = (handler) => withErrorHandling(async (req, res, context) => {
    validateEnvironment();
    await handler(req, res, context);
  });

  const inquiries = route(async (req, res, { requestId }) => {
    requireMethod(req, res, ['POST']);
    const input = await readJsonBody(req);
    const inquiry = await inquiryService.submit(input, req);
    sendData(res, 201, inquiry, requestId);
  });

  const reviews = route(async (req, res, { requestId }) => {
    requireMethod(req, res, ['GET', 'POST']);
    if (req.method.toUpperCase() === 'GET') {
      const result = await reviewService.listPublished(parsePagination(req));
      sendData(res, 200, result, requestId);
      return;
    }
    const input = await readJsonBody(req);
    const review = await reviewService.submit(input, req);
    sendData(res, 201, review, requestId);
  });

  const adminSession = route(async (req, res, { requestId }) => {
    requireMethod(req, res, ['GET', 'POST', 'DELETE']);
    if (req.method.toUpperCase() === 'GET') {
      sendSessionResult(res, 200, await adminService.getSession(req), requestId);
      return;
    }
    if (req.method.toUpperCase() === 'POST') {
      const input = await readJsonBody(req);
      sendSessionResult(res, 200, await adminService.createSession(input, req), requestId);
      return;
    }
    sendSessionResult(res, 200, await adminService.deleteSession(req), requestId);
  });

  const adminInquiries = route(async (req, res, { requestId }) => {
    requireMethod(req, res, ['GET']);
    const filters = validateAdminInquiryFilters(req);
    sendData(res, 200, await adminService.listInquiries(req, filters), requestId);
  });

  const adminInquiryById = route(async (req, res, { requestId }) => {
    requireMethod(req, res, ['PATCH']);
    const id = getRecordId(req);
    const input = await readJsonBody(req);
    const status = validateStatusBody(input, INQUIRY_STATUSES, validateInquiryStatus);
    sendData(res, 200, await adminService.updateInquiry(req, id, status), requestId);
  });

  const adminReviews = route(async (req, res, { requestId }) => {
    requireMethod(req, res, ['GET']);
    const filters = validateAdminReviewFilters(req);
    sendData(res, 200, await adminService.listReviews(req, filters), requestId);
  });

  const adminReviewById = route(async (req, res, { requestId }) => {
    requireMethod(req, res, ['PATCH', 'DELETE']);
    const id = getRecordId(req);
    if (req.method.toUpperCase() === 'DELETE') {
      sendData(res, 200, await adminService.deleteReview(req, id), requestId);
      return;
    }
    const input = await readJsonBody(req);
    const status = validateStatusBody(input, REVIEW_STATUSES, validateReviewStatus);
    sendData(res, 200, await adminService.updateReview(req, id, status), requestId);
  });

  return {
    inquiries,
    reviews,
    adminSession,
    adminInquiries,
    adminInquiryById,
    adminReviews,
    adminReviewById
  };
}

module.exports = { createHandlers };
