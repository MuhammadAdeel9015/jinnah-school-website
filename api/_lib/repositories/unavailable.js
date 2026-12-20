'use strict';

const { unavailable } = require('../errors');

function notConfigured(code, feature) {
  return async function unavailableOperation() {
    throw unavailable(code, `${feature} is unavailable until Phase 2 storage and authentication are configured.`);
  };
}

function createUnavailableRepositories() {
  return {
    inquiries: {
      create: notConfigured('INQUIRY_STORAGE_NOT_CONFIGURED', 'Inquiry storage'),
      listAdmin: notConfigured('INQUIRY_STORAGE_NOT_CONFIGURED', 'Inquiry storage'),
      updateStatus: notConfigured('INQUIRY_STORAGE_NOT_CONFIGURED', 'Inquiry storage')
    },
    reviews: {
      listPublished: notConfigured('REVIEW_STORAGE_NOT_CONFIGURED', 'Review storage'),
      createPublished: notConfigured('REVIEW_STORAGE_NOT_CONFIGURED', 'Review storage'),
      listAdmin: notConfigured('REVIEW_STORAGE_NOT_CONFIGURED', 'Review storage'),
      updateStatus: notConfigured('REVIEW_STORAGE_NOT_CONFIGURED', 'Review storage'),
      delete: notConfigured('REVIEW_STORAGE_NOT_CONFIGURED', 'Review storage')
    },
    admins: {
      createSession: notConfigured('ADMIN_AUTH_NOT_CONFIGURED', 'Administrator authentication'),
      getSession: notConfigured('ADMIN_AUTH_NOT_CONFIGURED', 'Administrator authentication'),
      deleteSession: notConfigured('ADMIN_AUTH_NOT_CONFIGURED', 'Administrator authentication'),
      requireRole: notConfigured('ADMIN_AUTH_NOT_CONFIGURED', 'Administrator authorization')
    }
  };
}

module.exports = { createUnavailableRepositories };
