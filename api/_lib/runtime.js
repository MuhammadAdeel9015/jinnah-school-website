'use strict';

const { createHandlers } = require('./handlers');
const { assertAllowedOrigin } = require('./security');
const { createAdminService } = require('./services/admin');
const { createInquiryService } = require('./services/inquiries');
const { createReviewService } = require('./services/reviews');
const { createUnavailableRateLimiter } = require('./rate-limit');
const { createUnavailableRepositories } = require('./repositories/unavailable');
const { parseEnvironment } = require('./env');

const config = parseEnvironment();
let repositories = createUnavailableRepositories();
let rateLimiter = createUnavailableRateLimiter();

if (config.firebaseServiceAccount) {
  const { cert, getApps, initializeApp } = require('firebase-admin/app');
  const { createFirebaseRepositories } = require('./repositories/firebase-adapter');
  const app = getApps().find((existing) => existing.name === '[DEFAULT]') ||
    initializeApp({
      credential: cert(config.firebaseServiceAccount),
      projectId: config.firebaseProjectId
    });
  const firebase = createFirebaseRepositories({ app });
  repositories = { ...repositories, ...firebase };
  rateLimiter = firebase.rateLimiter;
}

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
