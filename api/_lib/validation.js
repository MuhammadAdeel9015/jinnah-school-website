'use strict';

const { badRequest } = require('./errors');

const RELATIONSHIPS = Object.freeze(['Parent', 'Student', 'Alumni', 'Visitor', 'Other']);
const INQUIRY_STATUSES = Object.freeze(['new', 'in_progress', 'closed']);
const REVIEW_STATUSES = Object.freeze(['pending', 'approved', 'rejected']);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ANGLE_BRACKET_PATTERN = /[<>]/;
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

function validationError(fields) {
  return badRequest('VALIDATION_ERROR', 'One or more fields are invalid.', {
    fields: [...new Set(fields)]
  });
}

function requireObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw validationError(['body']);
  }
}

function rejectUnknownFields(value, allowedFields) {
  const unknown = Object.keys(value).filter((key) => !allowedFields.includes(key));
  if (unknown.length) throw validationError(unknown);
}

function text(value, field, { min = 1, max, optional = false, allowMarkup = false } = {}) {
  if (optional && (value === undefined || value === null || value === '')) return null;
  if (typeof value !== 'string') throw validationError([field]);

  const normalized = value.normalize('NFKC').replace(CONTROL_CHARACTERS, '').trim();
  if (optional && normalized.length === 0) return null;
  if (normalized.length < min || normalized.length > max) {
    throw validationError([field]);
  }
  if (!allowMarkup && ANGLE_BRACKET_PATTERN.test(normalized)) {
    throw validationError([field]);
  }
  return normalized;
}

function optionalText(value, field, max) {
  return text(value, field, { min: 0, max, optional: true });
}

function validateInquiry(input) {
  requireObject(input);
  if (input.kind === 'contact') {
    rejectUnknownFields(input, ['kind', 'name', 'phone', 'email', 'message']);
    const name = text(input.name, 'name', { min: 2, max: 100 });
    const phone = optionalText(input.phone, 'phone', 40);
    const email = optionalText(input.email, 'email', 254);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw validationError(['email']);
    }
    return {
      kind: 'contact',
      contactName: name,
      phone,
      email: email ? email.toLowerCase() : null,
      message: text(input.message, 'message', { min: 1, max: 4000 })
    };
  }

  if (input.kind === 'admission') {
    rejectUnknownFields(input, [
      'kind',
      'studentName',
      'guardianName',
      'phone',
      'classLevel',
      'message'
    ]);
    return {
      kind: 'admission',
      studentName: text(input.studentName, 'studentName', { min: 2, max: 100 }),
      guardianName: text(input.guardianName, 'guardianName', { min: 2, max: 100 }),
      phone: text(input.phone, 'phone', { min: 5, max: 40 }),
      classLevel: text(input.classLevel, 'classLevel', { min: 1, max: 80 }),
      message: text(input.message, 'message', { min: 1, max: 4000 })
    };
  }

  throw validationError(['kind']);
}

function validateReview(input) {
  requireObject(input);
  rejectUnknownFields(input, ['name', 'relationship', 'rating', 'title', 'feedback']);

  if (!RELATIONSHIPS.includes(input.relationship)) {
    throw validationError(['relationship']);
  }
  if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) {
    throw validationError(['rating']);
  }

  return {
    name: text(input.name, 'name', { min: 2, max: 100 }),
    relationship: input.relationship,
    rating: input.rating,
    title: optionalText(input.title, 'title', 120),
    feedback: text(input.feedback, 'feedback', { min: 10, max: 2000 })
  };
}

function validateAdminCredentials(input) {
  requireObject(input);
  rejectUnknownFields(input, ['email', 'password']);
  const email = text(input.email, 'email', { min: 3, max: 254 });
  if (typeof input.password !== 'string' || input.password.length < 1 || input.password.length > 1024) {
    throw validationError(['password']);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw validationError(['email']);
  }
  return { email: email.toLowerCase(), password: input.password };
}

function validateRecordId(value) {
  if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
    throw validationError(['id']);
  }
  return value;
}

function validateInquiryStatus(value) {
  if (!INQUIRY_STATUSES.includes(value)) throw validationError(['status']);
  return value;
}

function validateReviewStatus(value) {
  if (!REVIEW_STATUSES.includes(value)) throw validationError(['status']);
  return value;
}

function validateStatusBody(input, allowedFields, fieldValidator) {
  requireObject(input);
  rejectUnknownFields(input, ['status']);
  if (!allowedFields.includes(input.status)) throw validationError(['status']);
  return fieldValidator(input.status);
}

module.exports = {
  INQUIRY_STATUSES,
  RELATIONSHIPS,
  REVIEW_STATUSES,
  validateAdminCredentials,
  validateInquiry,
  validateInquiryStatus,
  validateRecordId,
  validateReview,
  validateReviewStatus,
  validateStatusBody
};
