'use strict';

/**
 * InquiryRepository:
 * create(inquiry)
 * listAdmin(filters)
 * updateStatus({ id, status, updatedBy })
 *
 * ReviewRepository:
 * listPublished({ limit, cursor }) -> only published rows, published-only
 * aggregate statistics, and pagination.
 * The service projects rows onto public fields before returning them.
 * createPublished(review)
 * listAdmin({ status, limit, cursor })
 * updateStatus({ id, status, reviewedBy })
 * delete(id)
 *
 * AdminRepository:
 * createSession({ email, password }) ->
 *   { authenticated: true, admin: { userId, role }, setCookies }
 * getSession(request) ->
 *   { authenticated: true, admin: { userId, role }, setCookies? }
 * deleteSession(request) -> { signedOut: true, setCookies }
 * requireRole(request, allowedRoles)
 *
 * Session results may return trusted Set-Cookie values to the HTTP handler;
 * those values are never included in the JSON response.
 *
 * Firebase Admin SDK implements the public inquiry and review operations.
 */
module.exports = {};
