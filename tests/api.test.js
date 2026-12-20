'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const { ApiError } = require('../api/_lib/errors');
const { readJsonBody, withErrorHandling } = require('../api/_lib/http');
const { parseEnvironment } = require('../api/_lib/env');
const {
  createFirebaseRepositories,
  createFirestoreRateLimiter,
  decodeCursor
} = require('../api/_lib/repositories/firebase-adapter');
const { parsePagination } = require('../api/_lib/pagination');
const { assertAllowedOrigin } = require('../api/_lib/security');
const { createAdminService } = require('../api/_lib/services/admin');
const { createInquiryService } = require('../api/_lib/services/inquiries');
const { createReviewService } = require('../api/_lib/services/reviews');
const {
  validateAdminCredentials,
  validateInquiry,
  validateRecordId,
  validateReview,
  validateStatusBody,
  INQUIRY_STATUSES,
  REVIEW_STATUSES
} = require('../api/_lib/validation');
const { createHandlers } = require('../api/_lib/handlers');

class MockResponse {
  constructor() {
    this.headers = {};
    this.statusCode = 200;
    this.body = '';
  }

  setHeader(name, value) {
    this.headers[name.toLowerCase()] = value;
  }

  end(body = '') {
    this.body = body;
    this.writableEnded = true;
  }

  json() {
    return this.body ? JSON.parse(this.body) : null;
  }
}

function request(method, url, body, headers = {}) {
  return {
    method,
    url,
    body,
    headers: {
      'content-type': 'application/json',
      ...headers
    }
  };
}

async function call(handler, req) {
  const res = new MockResponse();
  await handler(req, res);
  return { status: res.statusCode, headers: res.headers, body: res.json() };
}

function createTestHandlers(overrides = {}) {
  return createHandlers({
    inquiryService: {
      submit: async () => ({ id: 'inquiry-id', status: 'new' }),
      ...overrides.inquiryService
    },
    reviewService: {
      listPublished: async () => ({
        items: [],
        pagination: { limit: 20, nextCursor: null },
        statistics: {
          publishedCount: 0,
          averageRating: null,
          ratingCounts: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }
        }
      }),
      submit: async () => ({ id: 'review-id', status: 'published' }),
      ...overrides.reviewService
    },
    adminService: {
      getSession: async () => ({
        authenticated: true,
        admin: { userId: 'admin-id', role: 'admin' }
      }),
      createSession: async () => ({
        authenticated: true,
        admin: { userId: 'admin-id', role: 'admin' }
      }),
      deleteSession: async () => ({ signedOut: true }),
      listInquiries: async () => ({ items: [], pagination: { limit: 20, nextCursor: null } }),
      updateInquiry: async () => ({ status: 'in_progress' }),
      listReviews: async () => ({ items: [], pagination: { limit: 20, nextCursor: null } }),
      updateReview: async () => ({ status: 'approved' }),
      deleteReview: async () => ({ deleted: true }),
      ...overrides.adminService
    },
    validateEnvironment: overrides.validateEnvironment || (() => ({}))
  });
}

test('validates and normalizes contact inquiries without accepting extra fields', () => {
  assert.deepEqual(validateInquiry({
    kind: 'contact',
    name: '  A Parent  ',
    phone: '   ',
    email: '  SCHOOL@example.com ',
    message: ' Please call me. '
  }), {
    kind: 'contact',
    contactName: 'A Parent',
    phone: null,
    email: 'school@example.com',
    message: 'Please call me.'
  });

  assert.throws(() => validateInquiry({
    kind: 'contact',
    name: 'Visitor',
    message: 'Hello',
    status: 'approved'
  }), (error) => error.code === 'VALIDATION_ERROR');
});

test('validates admission inquiries and rejects missing required fields', () => {
  assert.deepEqual(validateInquiry({
    kind: 'admission',
    studentName: 'Student Name',
    guardianName: 'Guardian Name',
    phone: '+92 300 0000000',
    classLevel: 'Class 6',
    message: 'Admission enquiry'
  }), {
    kind: 'admission',
    studentName: 'Student Name',
    guardianName: 'Guardian Name',
    phone: '+92 300 0000000',
    classLevel: 'Class 6',
    message: 'Admission enquiry'
  });

  assert.throws(() => validateInquiry({
    kind: 'admission',
    studentName: 'Student Name',
    guardianName: 'Guardian Name',
    phone: '+92 300 0000000',
    message: 'Admission enquiry'
  }), (error) => error.details.fields.includes('classLevel'));
});

test('rejects invalid email, HTML-like text, and overlong inquiry values', () => {
  assert.throws(() => validateInquiry({
    kind: 'contact',
    name: 'Visitor',
    email: 'not-an-email',
    message: 'Hello'
  }), (error) => error.details.fields.includes('email'));

  assert.throws(() => validateInquiry({
    kind: 'contact',
    name: 'Visitor',
    message: '<script>alert(1)</script>'
  }), (error) => error.details.fields.includes('message'));

  assert.throws(() => validateInquiry({
    kind: 'contact',
    name: 'Visitor',
    message: 'x'.repeat(4001)
  }), (error) => error.details.fields.includes('message'));
});

test('accepts review ratings from 1 through 5 and rejects out-of-range values', () => {
  for (let rating = 1; rating <= 5; rating += 1) {
    assert.equal(validateReview({
      name: 'Visitor Name',
      relationship: 'Visitor',
      rating,
      title: '  ',
      feedback: 'A sufficiently long plain-text review.'
    }).rating, rating);
  }

  for (const rating of [0, 6, 2.5, '5']) {
    assert.throws(() => validateReview({
      name: 'Visitor Name',
      relationship: 'Visitor',
      rating,
      feedback: 'A sufficiently long plain-text review.'
    }), (error) => error.details.fields.includes('rating'));
  }
});

test('validates review relationships, lengths, markup, and fields', () => {
  assert.throws(() => validateReview({
    name: 'A',
    relationship: 'Unknown',
    rating: 5,
    feedback: 'Short'
  }), (error) => error.code === 'VALIDATION_ERROR');

  assert.throws(() => validateReview({
    name: 'Visitor Name',
    relationship: 'Alumni',
    rating: 5,
    title: '<b>Title</b>',
    feedback: 'A sufficiently long plain-text review.'
  }), (error) => error.details.fields.includes('title'));

  assert.throws(() => validateReview({
    name: 'Visitor Name',
    relationship: 'Parent',
    rating: 5,
    feedback: 'Too short'
  }), (error) => error.details.fields.includes('feedback'));
});

test('validates pagination defaults, bounds, and opaque cursors', () => {
  assert.deepEqual(parsePagination({ url: '/api/reviews' }), { limit: 20, cursor: null });
  assert.deepEqual(parsePagination({ url: '/api/reviews?limit=50&cursor=eyJpZCI6MX0' }), {
    limit: 50,
    cursor: 'eyJpZCI6MX0'
  });

  for (const url of [
    '/api/reviews?limit=0',
    '/api/reviews?limit=51',
    '/api/reviews?limit=1.5',
    `/api/reviews?cursor=${'a'.repeat(257)}`,
    '/api/reviews?cursor=bad%20cursor'
  ]) {
    assert.throws(() => parsePagination({ url }), (error) => error.code === 'INVALID_PAGINATION');
  }
});

test('validates admin statuses and UUID route identifiers', () => {
  assert.equal(validateStatusBody({ status: 'closed' }, INQUIRY_STATUSES, (value) => value), 'closed');
  assert.equal(validateStatusBody({ status: 'rejected' }, REVIEW_STATUSES, (value) => value), 'rejected');
  assert.throws(() => validateStatusBody({ status: 'pending' }, INQUIRY_STATUSES, (value) => value));
  assert.throws(() => validateRecordId('not-a-uuid'));
  assert.equal(validateRecordId('a1c9a7a5-684c-4f6b-9a9d-cd862a250070'),
    'a1c9a7a5-684c-4f6b-9a9d-cd862a250070');
});

test('validates login email without trimming or normalizing the password', () => {
  assert.deepEqual(validateAdminCredentials({
    email: ' Admin@Example.com ',
    password: ' pass phrase '
  }), {
    email: 'admin@example.com',
    password: ' pass phrase '
  });
});

test('returns 405 with Allow for unsupported inquiry methods', async () => {
  const handlers = createTestHandlers();
  const result = await call(handlers.inquiries, request('GET', '/api/inquiries'));

  assert.equal(result.status, 405);
  assert.equal(result.headers.allow, 'POST');
  assert.equal(result.body.error.code, 'METHOD_NOT_ALLOWED');
});

test('returns 415 when a write does not use JSON', async () => {
  const handlers = createTestHandlers();
  const result = await call(
    handlers.inquiries,
    request('POST', '/api/inquiries', {}, { 'content-type': 'text/plain' })
  );
  assert.equal(result.status, 415);
  assert.equal(result.body.error.code, 'UNSUPPORTED_MEDIA_TYPE');
});

test('rejects malformed or oversized JSON request bodies', async () => {
  const handlers = createTestHandlers();
  const malformed = await call(
    handlers.inquiries,
    request('POST', '/api/inquiries', '{bad json')
  );
  assert.equal(malformed.status, 400);
  assert.equal(malformed.body.error.code, 'INVALID_JSON');

  await assert.rejects(readJsonBody(request('POST', '/api/inquiries', {
    message: 'x'.repeat(17 * 1024)
  })), (error) => error.status === 413 && error.code === 'REQUEST_TOO_LARGE');
});

test('validates before repository submission and returns the documented create response', async () => {
  let submitted;
  const inquiryService = createInquiryService({
    repository: {
      create: async (value) => {
        submitted = value;
        return { id: 'test-only-id', status: 'new' };
      }
    },
    rateLimiter: { assertAllowed: async () => {} }
  });
  const handlers = createTestHandlers({ inquiryService });

  const invalid = await call(handlers.inquiries, request('POST', '/api/inquiries', {
    kind: 'contact',
    name: '',
    message: 'Hello'
  }));
  assert.equal(invalid.status, 400);
  assert.equal(submitted, undefined);

  const valid = await call(handlers.inquiries, request('POST', '/api/inquiries', {
    kind: 'contact',
    name: 'Visitor Name',
    message: 'Please contact me.'
  }));
  assert.equal(valid.status, 201);
  assert.equal(valid.body.data.id, 'test-only-id');
  assert.equal(submitted.contactName, 'Visitor Name');
});

test('review list passes validated pagination to the repository contract', async () => {
  let requested;
  const reviewService = createReviewService({
    repository: {
      listPublished: async (pagination) => {
        requested = pagination;
        return {
          items: [],
          pagination: { limit: pagination.limit, nextCursor: null },
          statistics: {
            publishedCount: 0,
            averageRating: null,
            ratingCounts: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }
          }
        };
      },
      createPublished: async () => ({ id: 'test-only-review', status: 'published' })
    },
    rateLimiter: { assertAllowed: async () => {} }
  });
  const handlers = createTestHandlers({ reviewService });

  const result = await call(handlers.reviews, request('GET', '/api/reviews?limit=7'));
  assert.equal(result.status, 200);
  assert.deepEqual(requested, { limit: 7, cursor: null });
  assert.deepEqual(result.body.data.items, []);
});

test('creates reviews as published without echoing private repository fields', async () => {
  let submitted;
  const reviewService = createReviewService({
    repository: {
      listPublished: async () => ({ items: [] }),
      createPublished: async (review) => {
        submitted = review;
        return {
          id: 'test-only-review',
          status: 'published',
          feedback: 'must not be echoed',
          internalNote: 'must not be echoed'
        };
      }
    },
    rateLimiter: { assertAllowed: async () => {} }
  });
  const handlers = createTestHandlers({ reviewService });
  const result = await call(handlers.reviews, request('POST', '/api/reviews', {
    name: 'Visitor Name',
    relationship: 'Parent',
    rating: 5,
    title: 'A title',
    feedback: 'A sufficiently long plain-text review.'
  }));

  assert.equal(result.status, 201);
  assert.equal(result.body.data.status, 'published');
  assert.equal(submitted.rating, 5);
  assert.equal(Object.hasOwn(submitted, 'status'), false);
  assert.equal(Object.hasOwn(result.body.data, 'feedback'), false);
});

test('public review responses filter unpublished records and project public fields', async () => {
  const reviewService = createReviewService({
    repository: {
      listPublished: async () => ({
        items: [
          {
            id: 'pending-id',
            status: 'unpublished',
            name: 'Pending Reviewer',
            feedback: 'Hidden review'
          },
          {
            id: 'approved-id',
            status: 'published',
            name: 'Approved Reviewer',
            relationship: 'Parent',
            rating: 5,
            title: null,
            feedback: 'Approved text',
            createdAt: '2026-01-01T00:00:00.000Z',
            internalNote: 'private'
          }
        ],
        pagination: { nextCursor: null },
        statistics: {
          publishedCount: 1,
          averageRating: 5,
          ratingCounts: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 1 }
        }
      }),
      createPublished: async () => ({ id: 'review-id' })
    },
    rateLimiter: { assertAllowed: async () => {} }
  });
  const result = await reviewService.listPublished({ limit: 20, cursor: null });

  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].id, 'approved-id');
  assert.equal(Object.hasOwn(result.items[0], 'status'), false);
  assert.equal(Object.hasOwn(result.items[0], 'internalNote'), false);
});

test('admin session logout preserves validated cookie-clearing headers', async () => {
  const cookie = '__Host-school_session=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0';
  const handlers = createTestHandlers({
    adminService: {
      deleteSession: async () => ({ signedOut: true, setCookies: [cookie] })
    }
  });
  const result = await call(handlers.adminSession, request('DELETE', '/api/admin/session'));

  assert.equal(result.status, 200);
  assert.deepEqual(result.headers['set-cookie'], [cookie]);
  assert.deepEqual(result.body.data, { signedOut: true });
});

test('admin service propagates session-revocation cookies from its repository', async () => {
  const cookie = '__Host-school_session=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0';
  const service = createAdminService({
    adminRepository: {
      deleteSession: async () => ({ setCookies: [cookie] })
    },
    inquiryRepository: {},
    reviewRepository: {},
    rateLimiter: { assertAllowed: async () => {} },
    originGuard: () => {}
  });

  assert.deepEqual(
    await service.deleteSession(request('DELETE', '/api/admin/session')),
    { signedOut: true, setCookies: [cookie] }
  );
});

test('admin session rejects cookies without required host-only security attributes', async () => {
  const handlers = createTestHandlers({
    adminService: {
      createSession: async () => ({
        authenticated: true,
        admin: { userId: 'admin-id', role: 'admin' },
        setCookies: ['school_session=opaque; Path=/; HttpOnly; Secure; SameSite=Strict']
      })
    }
  });
  const logged = [];
  const originalError = console.error;
  console.error = (message) => logged.push(message);
  let result;
  try {
    result = await call(handlers.adminSession, request(
      'POST',
      '/api/admin/session',
      { email: 'admin@example.com', password: 'pass phrase' }
    ));
  } finally {
    console.error = originalError;
  }

  assert.equal(result.status, 500);
  assert.equal(result.body.error.code, 'INVALID_SESSION_ADAPTER_RESPONSE');
  assert.equal(logged.length, 1);
  assert.equal(logged[0].includes('opaque'), false);
});

test('rejects over-limit pagination before querying reviews', async () => {
  const handlers = createTestHandlers({
    reviewService: {
      listPublished: async () => {
        throw new Error('Must not query an invalid page');
      }
    }
  });
  const result = await call(handlers.reviews, request('GET', '/api/reviews?limit=1000'));
  assert.equal(result.status, 400);
  assert.equal(result.body.error.code, 'INVALID_PAGINATION');
});

test('returns safe error responses without leaking unexpected exception messages', async () => {
  const handler = withErrorHandling(async () => {
    const error = new Error('message-canary');
    error.name = 'private-key-canary';
    error.code = 'credential-canary';
    error.private_key = 'private-key-value-canary';
    error.documentData = 'review-document-canary';
    throw error;
  });
  const logged = [];
  const originalError = console.error;
  console.error = (message) => logged.push(message);
  let result;
  try {
    result = await call(handler, request('GET', '/api/reviews'));
  } finally {
    console.error = originalError;
  }

  assert.equal(result.status, 500);
  assert.equal(result.body.error.code, 'INTERNAL_ERROR');
  assert.equal(JSON.stringify(result.body).includes('message-canary'), false);
  for (const sensitiveValue of [
    'message-canary',
    'private-key-canary',
    'credential-canary',
    'private-key-value-canary',
    'review-document-canary'
  ]) {
    assert.equal(logged.join('').includes(sensitiveValue), false);
  }
  assert.equal(logged.length, 1);
  const diagnostic = JSON.parse(logged[0]);
  assert.deepEqual(Object.keys(diagnostic).sort(), ['code', 'name', 'operation', 'requestId'].sort());
  assert.equal(diagnostic.name, 'Error');
  assert.equal(diagnostic.code, 'UNKNOWN');
  assert.equal(diagnostic.operation, 'reviews.listPublished');
  assert.equal(diagnostic.requestId, result.body.error.requestId);
});

test('API error diagnostics allow known codes and replace unknown codes safely', async () => {
  for (const testCase of [
    { code: 'INVALID_REPOSITORY_RESPONSE', loggedCode: 'INVALID_REPOSITORY_RESPONSE' },
    { code: 'PRIVATE_KEY_CANARY', loggedCode: 'INTERNAL_ERROR' }
  ]) {
    const handler = withErrorHandling(async () => {
      throw new ApiError(500, testCase.code, 'message-canary');
    });
    const logged = [];
    const originalError = console.error;
    console.error = (message) => logged.push(message);
    let result;
    try {
      result = await call(handler, request('GET', '/api/reviews'));
    } finally {
      console.error = originalError;
    }

    assert.equal(result.status, 500);
    assert.equal(result.body.error.code, testCase.code);
    assert.equal(logged.length, 1);
    assert.equal(JSON.parse(logged[0]).code, testCase.loggedCode);
    assert.equal(logged.join('').includes('PRIVATE_KEY_CANARY'), false);
    assert.equal(logged.join('').includes('message-canary'), false);
  }
});

test('environment validation accepts matching Firebase service-account data only', () => {
  assert.throws(() => parseEnvironment({
    FIREBASE_SERVICE_ACCOUNT_BASE64: Buffer.from('{"project_id":"wrong"}').toString('base64')
  }), (error) => error.code === 'SERVER_CONFIGURATION_INVALID');

  const serviceAccount = {
    project_id: 'jinnah-school-website',
    client_email: 'firebase-admin@example.iam.gserviceaccount.com',
    private_key: 'unit-test-placeholder-only'
  };
  const config = parseEnvironment({
    FIREBASE_SERVICE_ACCOUNT_BASE64: Buffer.from(JSON.stringify(serviceAccount)).toString('base64')
  });
  assert.equal(config.firebaseProjectId, 'jinnah-school-website');
  assert.equal(config.firebaseServiceAccount.project_id, serviceAccount.project_id);
  assert.equal(parseEnvironment({}).firebaseServiceAccount, undefined);
});

test('review cursors are opaque and reject malformed encoded values', () => {
  const cursor = Buffer.from(JSON.stringify({ createdAt: 1767225600000, id: 'review-id' }))
    .toString('base64url');
  assert.deepEqual(decodeCursor(cursor), { createdAt: 1767225600000, id: 'review-id' });
  assert.throws(() => decodeCursor('not-a-cursor'), (error) => error.code === 'INVALID_PAGINATION');
});

test('Firebase repositories write inquiries and publish reviews directly', async () => {
  const writes = {};
  const timestamp = {
    toMillis: () => 1767225600000,
    toDate: () => new Date(1767225600000)
  };
  const reviewDocuments = ['review-2', 'review-1'].map((id) => ({
    id,
    get: (field) => field === 'createdAt' ? timestamp : undefined,
    data: () => ({
      status: 'published',
      name: 'Visitor Name',
      relationship: 'Parent',
      rating: 5,
      title: null,
      feedback: 'A sufficiently long plain-text review.',
      createdAt: timestamp
    })
  }));

  function makeReviewQuery(filters = [], pageLimit = 50) {
    return {
      where: (field, operator, value) =>
        makeReviewQuery([...filters, { field, operator, value }], pageLimit),
      orderBy: () => makeReviewQuery(filters, pageLimit),
      startAfter: () => makeReviewQuery(filters, pageLimit),
      limit: (limit) => makeReviewQuery(filters, limit),
      get: async () => ({ docs: reviewDocuments.slice(0, pageLimit) }),
      aggregate: (fields) => ({
        get: async () => ({
          data: () => Object.hasOwn(fields, 'totalRating')
            ? { count: 2, totalRating: 10 }
            : { count: filters.some((filter) => filter.field === 'rating' && filter.value !== 5) ? 0 : 2 }
        })
      })
    };
  }

  const firestore = {
    collection: (name) => {
      if (name === 'reviews') {
        return {
          doc: () => ({
            id: 'new-review',
            set: async (value) => { writes.review = value; }
          }),
          where: (field, operator, value) =>
            makeReviewQuery([{ field, operator, value }])
        };
      }
      return {
        doc: (id) => ({
          id: id || 'new-inquiry',
          set: async (value) => { writes[name] = value; }
        })
      };
    },
    runTransaction: async () => {}
  };
  const repositories = createFirebaseRepositories({ app: {}, firestore });

  const inquiry = await repositories.inquiries.create({
    kind: 'contact',
    contactName: 'Visitor Name',
    message: 'Please contact me.'
  });
  const review = await repositories.reviews.createPublished({
    name: 'Visitor Name',
    relationship: 'Parent',
    rating: 5,
    title: null,
    feedback: 'A sufficiently long plain-text review.'
  });
  const listed = await repositories.reviews.listPublished({ limit: 1, cursor: null });

  assert.equal(inquiry.id, 'new-inquiry');
  assert.equal(writes.inquiries.status, 'new');
  assert.equal(review.status, 'published');
  assert.equal(writes.review.status, 'published');
  assert.equal(listed.items.length, 1);
  assert.equal(listed.statistics.publishedCount, 2);
  assert.equal(listed.statistics.averageRating, 5);
  assert.equal(decodeCursor(listed.pagination.nextCursor).id, 'review-2');
});

test('Firestore review query diagnostics whitelist codes and preserve the original error', async () => {
  const cases = [
    { failingQuery: 'page', operation: 'reviews.pageQuery', code: 7, safeCode: 'PERMISSION_DENIED' },
    {
      failingQuery: 'total',
      operation: 'reviews.totalAggregate',
      code: 'firestore/failed-precondition',
      safeCode: 'FAILED_PRECONDITION'
    },
    {
      failingQuery: 'rating',
      operation: 'reviews.ratingAggregate',
      code: 'credential-canary',
      safeCode: 'UNKNOWN'
    }
  ];

  for (const testCase of cases) {
    const originalError = new Error('message-canary');
    originalError.code = testCase.code;
    originalError.private_key = 'private-key-canary';
    originalError.documentData = 'review-document-canary';
    const logged = [];
    const originalConsoleError = console.error;
    console.error = (message) => logged.push(message);

    function makeQuery(filters = []) {
      return {
        where: (field, operator, value) =>
          makeQuery([...filters, { field, value }]),
        orderBy: () => makeQuery(filters),
        startAfter: () => makeQuery(filters),
        limit: () => makeQuery(filters),
        get: async () => {
          if (testCase.failingQuery === 'page') throw originalError;
          return { docs: [] };
        },
        aggregate: (fields) => ({
          get: async () => {
            const isTotal = Object.hasOwn(fields, 'totalRating');
            const isFailingTotal = testCase.failingQuery === 'total' && isTotal;
            const isFailingRating = testCase.failingQuery === 'rating' &&
              !isTotal && filters.some((filter) => filter.field === 'rating' && filter.value === 4);
            if (isFailingTotal || isFailingRating) throw originalError;
            return {
              data: () => isTotal
                ? { count: 0, totalRating: 0 }
                : { count: 0 }
            };
          }
        })
      };
    }

    const firestore = {
      collection: (name) => name === 'reviews'
        ? { where: (field, operator, value) => makeQuery([{ field, value }]) }
        : { doc: () => ({}) }
    };
    const repository = createFirebaseRepositories({ app: {}, firestore });

    try {
      await assert.rejects(
        repository.reviews.listPublished({ limit: 20, cursor: null }),
        (error) => error === originalError
      );
    } finally {
      console.error = originalConsoleError;
    }

    assert.equal(logged.length, 1);
    const diagnostic = JSON.parse(logged[0]);
    assert.deepEqual(Object.keys(diagnostic).sort(), ['code', 'operation']);
    assert.equal(diagnostic.code, testCase.safeCode);
    assert.equal(diagnostic.operation, testCase.operation);
    for (const sensitiveValue of [
      'message-canary',
      'credential-canary',
      'private-key-canary',
      'review-document-canary'
    ]) {
      assert.equal(logged.join('').includes(sensitiveValue), false);
    }
  }
});

test('Firestore submission rate limit allows five requests per identity and action', async () => {
  const records = new Map();
  const firestore = {
    collection: () => ({
      doc: (id) => ({
        id,
        data: () => records.get(id),
        exists: records.has(id)
      })
    }),
    runTransaction: async (operation) => operation({
      get: async (reference) => ({
        exists: records.has(reference.id),
        data: () => records.get(reference.id)
      }),
      set: (reference, value) => records.set(reference.id, {
        ...value,
        resetAt: { toMillis: () => value.resetAt.getTime() }
      }),
      update: (reference, value) => records.set(reference.id, {
        ...records.get(reference.id),
        ...value
      })
    })
  };
  const limiter = createFirestoreRateLimiter(firestore);
  const request = { headers: { 'x-real-ip': '192.0.2.42' } };

  for (let attempt = 0; attempt < 5; attempt += 1) {
    await limiter.assertAllowed(request, 'reviews:create');
  }
  await assert.rejects(
    limiter.assertAllowed(request, 'reviews:create'),
    (error) => error.status === 429 && error.code === 'RATE_LIMIT_EXCEEDED'
  );
  assert.equal([...records.keys()].some((key) => key.includes('192.0.2.42')), false);
});

test('Firestore rate-limit read logs a safe operation and rethrows the original error', async () => {
  const originalError = new Error('message-canary');
  originalError.code = 7;
  originalError.private_key = 'private-key-canary';
  originalError.documentData = 'review-document-canary';
  const firestore = {
    collection: () => ({ doc: () => ({ id: 'rate-limit-id' }) }),
    runTransaction: async (operation) => operation({
      get: async () => { throw originalError; }
    })
  };
  const limiter = createFirestoreRateLimiter(firestore);
  const logged = [];
  const originalConsoleError = console.error;
  console.error = (message) => logged.push(message);

  try {
    await assert.rejects(
      limiter.assertAllowed({ headers: { 'x-real-ip': '192.0.2.42' } }, 'reviews:create'),
      (error) => error === originalError
    );
  } finally {
    console.error = originalConsoleError;
  }

  assert.equal(logged.length, 1);
  const diagnostic = JSON.parse(logged[0]);
  assert.deepEqual(Object.keys(diagnostic).sort(), ['code', 'operation']);
  assert.equal(diagnostic.code, 'PERMISSION_DENIED');
  assert.equal(diagnostic.operation, 'rateLimit.transactionGet');
  for (const sensitiveValue of [
    'message-canary',
    'private-key-canary',
    'review-document-canary'
  ]) {
    assert.equal(logged.join('').includes(sensitiveValue), false);
  }
});

test('admin origin checks fail closed when missing or mismatched', () => {
  assert.throws(() => assertAllowedOrigin(
    request('POST', '/api/admin/session', {}, { origin: 'https://school.example' }),
    {}
  ), (error) => error.code === 'ORIGIN_PROTECTION_NOT_CONFIGURED');

  assert.throws(() => assertAllowedOrigin(
    request('POST', '/api/admin/session', {}, { origin: 'https://evil.example' }),
    { allowedOrigin: 'https://school.example' }
  ), (error) => error.code === 'ORIGIN_NOT_ALLOWED');

  assert.throws(() => assertAllowedOrigin(
    request('POST', '/api/admin/session', {}, { origin: 'https://school.example/path' }),
    { allowedOrigin: 'https://school.example' }
  ), (error) => error.code === 'ORIGIN_NOT_ALLOWED');
});

test('default runtime fails closed instead of returning or storing production data', async () => {
  const inquiries = require('../api/inquiries');
  const reviews = require('../api/reviews');
  const logged = [];
  const originalError = console.error;
  console.error = (message) => logged.push(message);
  let inquiryResult;
  let reviewResult;
  try {
    inquiryResult = await call(inquiries, request('POST', '/api/inquiries', {
      kind: 'contact',
      name: 'Visitor Name',
      message: 'Please contact me.'
    }));
    reviewResult = await call(reviews, request('GET', '/api/reviews'));
  } finally {
    console.error = originalError;
  }

  assert.equal(inquiryResult.status, 503);
  assert.equal(inquiryResult.body.error.code, 'RATE_LIMIT_BACKEND_NOT_CONFIGURED');
  assert.equal(reviewResult.status, 503);
  assert.equal(reviewResult.body.error.code, 'REVIEW_STORAGE_NOT_CONFIGURED');
  assert.equal(logged.length, 2);
});

test('admin session response sends cookies as headers without exposing them in JSON', async () => {
  const cookie = '__Host-school_session=opaque; Path=/; HttpOnly; Secure; SameSite=Strict';
  const handlers = createTestHandlers({
    adminService: {
      createSession: async () => ({
        authenticated: true,
        admin: { userId: 'admin-id', role: 'admin' },
        setCookies: [cookie],
        accessToken: 'must-not-be-in-response'
      })
    }
  });
  const result = await call(handlers.adminSession, request(
    'POST',
    '/api/admin/session',
    { email: 'admin@example.com', password: 'pass phrase' }
  ));

  assert.equal(result.status, 200);
  assert.deepEqual(result.headers['set-cookie'], [cookie]);
  assert.deepEqual(result.body.data, {
    authenticated: true,
    admin: { userId: 'admin-id', role: 'admin' }
  });
  assert.equal(JSON.stringify(result.body).includes('school_session'), false);
  assert.equal(JSON.stringify(result.body).includes('must-not-be-in-response'), false);
});

test('admin route method restrictions are enforced across handlers', async () => {
  const handlers = createTestHandlers();
  const cases = [
    [handlers.adminSession, request('PUT', '/api/admin/session')],
    [handlers.adminInquiries, request('POST', '/api/admin/inquiries')],
    [handlers.adminInquiryById, request('GET', '/api/admin/inquiries/a1c9a7a5-684c-4f6b-9a9d-cd862a250070')],
    [handlers.adminReviews, request('POST', '/api/admin/reviews')],
    [handlers.adminReviewById, request('GET', '/api/admin/reviews/a1c9a7a5-684c-4f6b-9a9d-cd862a250070')]
  ];

  for (const [handler, req] of cases) {
    const result = await call(handler, req);
    assert.equal(result.status, 405);
    assert.equal(result.body.error.code, 'METHOD_NOT_ALLOWED');
  }
});

test('admin service enforces role checks before accessing inquiry records', async () => {
  let listed = false;
  const service = createAdminService({
    adminRepository: {
      requireRole: async () => ({ userId: 'admin-id', role: 'visitor' })
    },
    inquiryRepository: {
      listAdmin: async () => {
        listed = true;
        return { items: [] };
      }
    },
    reviewRepository: {},
    rateLimiter: { assertAllowed: async () => {} },
    originGuard: () => {}
  });

  await assert.rejects(
    service.listInquiries(request('GET', '/api/admin/inquiries'), { limit: 20 }),
    (error) => error.code === 'FORBIDDEN'
  );
  assert.equal(listed, false);
});

test('admin review mutations reject a non-admin role', async () => {
  const service = createAdminService({
    adminRepository: {
      requireRole: async () => ({ userId: 'staff-id', role: 'inquiry_manager' })
    },
    inquiryRepository: {},
    reviewRepository: { delete: async () => assert.fail('Must not delete') },
    rateLimiter: { assertAllowed: async () => {} },
    originGuard: () => {}
  });

  await assert.rejects(
    service.deleteReview(request('DELETE', '/api/admin/reviews/123'), '123'),
    (error) => error.code === 'FORBIDDEN'
  );
});
