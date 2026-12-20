'use strict';

const { createHash } = require('node:crypto');
const { ApiError, badRequest, unavailable } = require('../errors');
const {
  AggregateField,
  FieldPath,
  FieldValue,
  getFirestore
} = require('firebase-admin/firestore');
const { getSafeFirebaseErrorCode } = require('../diagnostics');

const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 5;

function runFirestoreQuery(operation, execute) {
  function reportAndRethrow(error) {
    console.error(JSON.stringify({
      code: getSafeFirebaseErrorCode(error),
      operation
    }));
    throw error;
  }

  let result;
  try {
    result = execute();
  } catch (error) {
    return reportAndRethrow(error);
  }
  return result.catch(reportAndRethrow);
}

function decodeCursor(cursor) {
  if (!cursor) return null;
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (!parsed || !Number.isSafeInteger(parsed.createdAt) ||
        typeof parsed.id !== 'string' || !parsed.id) {
      throw new Error('Invalid review cursor');
    }
    return parsed;
  } catch {
    throw badRequest('INVALID_PAGINATION', 'The cursor is invalid.');
  }
}

function getClientIdentity(request) {
  const headers = request && request.headers ? request.headers : {};
  const realIp = headers['x-real-ip'];
  const forwardedFor = headers['x-forwarded-for'];
  const ip = typeof realIp === 'string' && realIp.trim()
    ? realIp.trim()
    : typeof forwardedFor === 'string'
      ? forwardedFor.split(',')[0].trim()
      : 'unknown';
  return ip || 'unknown';
}

function createFirestoreRateLimiter(firestore) {
  const collection = firestore.collection('rateLimits');
  return Object.freeze({
    async assertAllowed(request, action) {
      const identity = getClientIdentity(request);
      const documentId = createHash('sha256')
        .update(`${action}:${identity}`)
        .digest('hex');
      const reference = collection.doc(documentId);
      const now = Date.now();
      const resetAt = now + RATE_LIMIT_WINDOW_MS;
      let limited = false;

      await firestore.runTransaction(async (transaction) => {
        limited = false;
        const snapshot = await runFirestoreQuery('rateLimit.transactionGet', () =>
          transaction.get(reference)
        );
        const record = snapshot.exists ? snapshot.data() : null;
        const currentReset = record && record.resetAt &&
          typeof record.resetAt.toMillis === 'function'
          ? record.resetAt.toMillis()
          : 0;
        const count = record && Number.isSafeInteger(record.count)
          ? record.count
          : 0;

        if (currentReset <= now) {
          transaction.set(reference, {
            count: 1,
            resetAt: new Date(resetAt)
          });
        } else if (count >= RATE_LIMIT_MAX_REQUESTS) {
          limited = true;
        } else {
          transaction.update(reference, { count: count + 1 });
        }
      });

      if (limited) {
        throw new ApiError(
          429,
          'RATE_LIMIT_EXCEEDED',
          'Too many submissions. Please try again later.'
        );
      }
    }
  });
}

function createFirebaseRepositories({ app, firestore = getFirestore(app) }) {
  const inquiries = firestore.collection('inquiries');
  const reviews = firestore.collection('reviews');
  const publishedReviews = reviews.where('status', '==', 'published');

  return {
    inquiries: {
      async create(inquiry) {
        const reference = inquiries.doc();
        await reference.set({
          ...inquiry,
          status: 'new',
          createdAt: FieldValue.serverTimestamp()
        });
        return { id: reference.id, status: 'new' };
      },
      async listAdmin() {
        throw unavailable('ADMIN_AUTH_NOT_CONFIGURED', 'Administrator access is not configured.');
      },
      async updateStatus() {
        throw unavailable('ADMIN_AUTH_NOT_CONFIGURED', 'Administrator access is not configured.');
      }
    },
    reviews: {
      async listPublished({ limit, cursor }) {
        const decodedCursor = decodeCursor(cursor);
        let query = publishedReviews
          .orderBy('createdAt', 'desc')
          .orderBy(FieldPath.documentId(), 'desc');
        if (decodedCursor) {
          query = query.startAfter(new Date(decodedCursor.createdAt), decodedCursor.id);
        }

        const [page, aggregate, ...ratingAggregates] = await Promise.all([
          runFirestoreQuery('reviews.pageQuery', () =>
            query.limit(limit + 1).get()
          ),
          runFirestoreQuery('reviews.totalAggregate', () =>
            publishedReviews.aggregate({
              count: AggregateField.count(),
              totalRating: AggregateField.sum('rating')
            }).get()
          ),
          ...[1, 2, 3, 4, 5].map((rating) =>
            runFirestoreQuery('reviews.ratingAggregate', () =>
              publishedReviews.where('rating', '==', rating)
                .aggregate({ count: AggregateField.count() })
                .get()
            )
          )
        ]);

        const documents = page.docs;
        const hasMore = documents.length > limit;
        const visibleDocuments = hasMore ? documents.slice(0, limit) : documents;
        const lastDocument = visibleDocuments[visibleDocuments.length - 1];
        const lastCreatedAt = lastDocument && lastDocument.get('createdAt');
        const nextCursor = hasMore && lastCreatedAt &&
          typeof lastCreatedAt.toMillis === 'function'
          ? Buffer.from(JSON.stringify({
            createdAt: lastCreatedAt.toMillis(),
            id: lastDocument.id
          })).toString('base64url')
          : null;
        const aggregateData = aggregate.data();
        const publishedCount = aggregateData.count;
        const ratingCounts = {};
        ratingAggregates.forEach((result, index) => {
          ratingCounts[index + 1] = result.data().count;
        });

        return {
          items: visibleDocuments.map((document) => {
            const data = document.data();
            const createdAt = data.createdAt;
            return {
              id: document.id,
              status: data.status,
              name: data.name,
              relationship: data.relationship,
              rating: data.rating,
              title: data.title || null,
              feedback: data.feedback,
              createdAt: createdAt && typeof createdAt.toDate === 'function'
                ? createdAt.toDate().toISOString()
                : null
            };
          }),
          pagination: { nextCursor },
          statistics: {
            publishedCount,
            averageRating: publishedCount
              ? aggregateData.totalRating / publishedCount
              : null,
            ratingCounts
          }
        };
      },
      async createPublished(review) {
        const reference = reviews.doc();
        await reference.set({
          ...review,
          status: 'published',
          createdAt: FieldValue.serverTimestamp()
        });
        return { id: reference.id, status: 'published' };
      },
      async listAdmin() {
        throw unavailable('ADMIN_AUTH_NOT_CONFIGURED', 'Administrator access is not configured.');
      },
      async updateStatus() {
        throw unavailable('ADMIN_AUTH_NOT_CONFIGURED', 'Administrator access is not configured.');
      },
      async delete() {
        throw unavailable('ADMIN_AUTH_NOT_CONFIGURED', 'Administrator access is not configured.');
      }
    },
    rateLimiter: createFirestoreRateLimiter(firestore)
  };
}

module.exports = {
  createFirebaseRepositories,
  createFirestoreRateLimiter,
  decodeCursor
};
