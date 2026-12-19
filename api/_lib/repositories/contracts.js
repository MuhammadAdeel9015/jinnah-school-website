'use strict';

/**
 * InquiryRepository:
 * create(inquiry)
 * listAdmin(filters)
 * updateStatus({ id, status, updatedBy })
 *
 * ReviewRepository:
 * listApproved({ limit, cursor }) -> only approved rows (with internal status
 * for service filtering), approved-only aggregate statistics, and pagination.
 * The service projects rows onto public fields before returning them.
 * createPending(review)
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
 * Implement these contracts with a persistent provider in Phase 2.
 */
module.exports = {};
