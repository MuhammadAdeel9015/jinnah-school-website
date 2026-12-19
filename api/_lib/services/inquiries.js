'use strict';

const { ApiError } = require('../errors');
const { validateInquiry } = require('../validation');

function createInquiryService({ repository, rateLimiter }) {
  return {
    async submit(input, request) {
      const inquiry = validateInquiry(input);
      await rateLimiter.assertAllowed(request, 'inquiries:create');
      const created = await repository.create(inquiry);
      if (!created || typeof created.id !== 'string') {
        throw new ApiError(500, 'INVALID_REPOSITORY_RESPONSE', 'The inquiry repository returned an invalid response.');
      }
      return { id: created.id, status: 'new' };
    }
  };
}

module.exports = { createInquiryService };
