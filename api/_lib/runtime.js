'use strict';

const { createHandlers } = require('./handlers');
const { assertAllowedOrigin } = require('./security');
const { createAdminService } = require('./services/admin');
const { createInquiryService } = require('./services/inquiries');
const { createReviewService } = require('./services/reviews');
const { createUnavailableRateLimiter } = require('./rate-limit');
const { createUnavailableRepositories } = require('./repositories/unavailable');

const repositories = createUnavailableRepositories();
const rateLimiter = createUnavailableRateLimiter();
const inquiryService = createInquiryService({
  repository: repositories.inquiries,
  rateLimiter
});
const reviewService = createReviewService({
  repository: repositories.reviews,
  rateLimiter
});
const adminService = createAdminService({
  adminRepository: repositories.admins,
  inquiryRepository: repositories.inquiries,
  reviewRepository: repositories.reviews,
  rateLimiter,
  originGuard: assertAllowedOrigin
});

module.exports = {
  handlers: createHandlers({ inquiryService, reviewService, adminService })
};
