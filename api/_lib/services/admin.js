'use strict';

const { ApiError } = require('../errors');
const { validateAdminCredentials } = require('../validation');

function createAdminService({
  adminRepository,
  inquiryRepository,
  reviewRepository,
  rateLimiter,
  originGuard
}) {
  async function requireRole(request, roles) {
    const principal = await adminRepository.requireRole(request, roles);
    if (!principal || typeof principal.userId !== 'string' || !roles.includes(principal.role)) {
      throw new ApiError(403, 'FORBIDDEN', 'You are not authorized to perform this operation.');
    }
    return principal;
  }

  return {
    async createSession(input, request) {
      originGuard(request);
      const credentials = validateAdminCredentials(input);
      await rateLimiter.assertAllowed(request, 'admin:login');
      return adminRepository.createSession(credentials);
    },

    async getSession(request) {
      return adminRepository.getSession(request);
    },

    async deleteSession(request) {
      originGuard(request);
      const session = await adminRepository.deleteSession(request);
      return { signedOut: true, setCookies: session && session.setCookies };
    },

    async listInquiries(request, filters) {
      const principal = await requireRole(request, ['admin', 'inquiry_manager']);
      return inquiryRepository.listAdmin({ ...filters, requestedBy: principal.userId });
    },

    async updateInquiry(request, id, status) {
      originGuard(request);
      const principal = await requireRole(request, ['admin', 'inquiry_manager']);
      return inquiryRepository.updateStatus({
        id,
        status,
        updatedBy: principal.userId
      });
    },

    async listReviews(request, filters) {
      await requireRole(request, ['admin']);
      return reviewRepository.listAdmin(filters);
    },

    async updateReview(request, id, status) {
      originGuard(request);
      const principal = await requireRole(request, ['admin']);
      return reviewRepository.updateStatus({
        id,
        status,
        reviewedBy: principal.userId
      });
    },

    async deleteReview(request, id) {
      originGuard(request);
      await requireRole(request, ['admin']);
      await reviewRepository.delete(id);
      return { deleted: true };
    }
  };
}

module.exports = { createAdminService };
