'use strict';

const { ApiError } = require('../errors');
const { RELATIONSHIPS, validateReview } = require('../validation');

function validatePublishedResult(result, requestedLimit) {
  if (!result || !Array.isArray(result.items) || !result.statistics ||
      !result.pagination) {
    throw new ApiError(500, 'INVALID_REPOSITORY_RESPONSE', 'The review repository returned an invalid response.');
  }

  const statistics = result.statistics;
  const ratingCounts = {};
  for (let rating = 1; rating <= 5; rating += 1) {
    const count = statistics.ratingCounts && statistics.ratingCounts[rating];
    if (!Number.isSafeInteger(count) || count < 0) {
      throw new ApiError(500, 'INVALID_REPOSITORY_RESPONSE', 'The review repository returned invalid statistics.');
    }
    ratingCounts[rating] = count;
  }

  const publishedCount = statistics.publishedCount;
  const averageRating = statistics.averageRating;
  if (!Number.isSafeInteger(publishedCount) || publishedCount < 0 ||
      Object.values(ratingCounts).reduce((sum, count) => sum + count, 0) !== publishedCount ||
      (publishedCount === 0 && averageRating !== null) ||
      (publishedCount > 0 &&
        (!Number.isFinite(averageRating) || averageRating < 1 || averageRating > 5))) {
    throw new ApiError(500, 'INVALID_REPOSITORY_RESPONSE', 'The review repository returned invalid statistics.');
  }

  const nextCursor = result.pagination.nextCursor;
  if (nextCursor !== null && nextCursor !== undefined &&
      (typeof nextCursor !== 'string' || nextCursor.length > 256 ||
       !/^[A-Za-z0-9._~-]+$/.test(nextCursor))) {
    throw new ApiError(500, 'INVALID_REPOSITORY_RESPONSE', 'The review repository returned an invalid cursor.');
  }
  if (result.items.length > requestedLimit) {
    throw new ApiError(500, 'INVALID_REPOSITORY_RESPONSE', 'The review repository returned too many reviews.');
  }

  const items = [];
  for (const review of result.items) {
    if (!review || review.status !== 'published') continue;
    if (typeof review.id !== 'string' ||
        typeof review.name !== 'string' ||
        !RELATIONSHIPS.includes(review.relationship) ||
        !Number.isInteger(review.rating) ||
        review.rating < 1 || review.rating > 5 ||
        (review.title !== null && review.title !== undefined && typeof review.title !== 'string') ||
        typeof review.feedback !== 'string' ||
        typeof review.createdAt !== 'string') {
      throw new ApiError(500, 'INVALID_REPOSITORY_RESPONSE', 'The review repository returned an invalid review.');
    }
    items.push({
      id: review.id,
      name: review.name,
      relationship: review.relationship,
      rating: review.rating,
      title: review.title || null,
      feedback: review.feedback,
      createdAt: review.createdAt
    });
  }

  return {
    items,
    pagination: {
      limit: requestedLimit,
      nextCursor: nextCursor || null
    },
    statistics: { publishedCount, averageRating, ratingCounts }
  };
}

function createReviewService({ repository, rateLimiter }) {
  return {
    async listPublished(pagination) {
      const result = await repository.listPublished(pagination);
      return validatePublishedResult(result, pagination.limit);
    },

    async submit(input, request) {
      const review = validateReview(input);
      await rateLimiter.assertAllowed(request, 'reviews:create');
      const created = await repository.createPublished(review);
      if (!created || typeof created.id !== 'string') {
        throw new ApiError(500, 'INVALID_REPOSITORY_RESPONSE', 'The review repository returned an invalid response.');
      }
      return { id: created.id, status: 'published' };
    }
  };
}

module.exports = { createReviewService, validatePublishedResult };
