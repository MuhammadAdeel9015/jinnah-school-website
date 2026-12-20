'use strict';

const { unavailable } = require('../errors');

let cached;

function getFirebase() {
  if (cached) return cached;
  const encoded = process.env.FIREBASE_SERVICE_ACCOUNT_BASE64;
  const projectId = process.env.FIREBASE_PROJECT_ID || 'jinnah-school-website';
  if (!encoded) {
    throw unavailable('FIREBASE_NOT_CONFIGURED', 'Firebase server credentials are not configured in the hosting environment.');
  }
  let serviceAccount;
  try {
    serviceAccount = JSON.parse(Buffer.from(encoded, 'base64').toString('utf8'));
  } catch {
    throw unavailable('FIREBASE_CONFIGURATION_INVALID', 'Firebase server credentials are invalid.');
  }
  if (!serviceAccount.project_id || serviceAccount.project_id !== projectId ||
      !serviceAccount.client_email || !serviceAccount.private_key) {
    throw unavailable('FIREBASE_CONFIGURATION_INVALID', 'Firebase server credentials do not match the configured project.');
  }
  const admin = require('firebase-admin');
  const app = admin.apps.length
    ? admin.app()
    : admin.initializeApp({ credential: admin.credential.cert(serviceAccount), projectId });
  cached = { db: app.firestore(), FieldValue: admin.firestore.FieldValue };
  return cached;
}

function createFirebaseRepositories() {
  const inquiries = {
    async create(value) {
      const { db, FieldValue } = getFirebase();
      const ref = db.collection('inquiries').doc();
      await ref.create({ ...value, status: 'new', createdAt: FieldValue.serverTimestamp() });
      return { id: ref.id, status: 'new' };
    }
  };

  const reviews = {
    async createApproved(value) {
      const { db, FieldValue } = getFirebase();
      const ref = db.collection('reviews').doc();
      await ref.create({
        ...value,
        status: 'approved',
        createdAt: FieldValue.serverTimestamp()
      });
      return { id: ref.id, status: 'approved' };
    },

    async listApproved({ limit, cursor }) {
      const { db } = getFirebase();
      let query = db.collection('reviews')
        .where('status', '==', 'approved')
        .orderBy('createdAt', 'desc')
        .orderBy('__name__', 'desc');
      if (cursor) {
        const cursorDoc = await db.collection('reviews').doc(cursor).get();
        if (cursorDoc.exists && cursorDoc.get('status') === 'approved') query = query.startAfter(cursorDoc);
      }
      const snapshot = await query.limit(limit + 1).get();
      const hasMore = snapshot.docs.length > limit;
      const page = snapshot.docs.slice(0, limit);
      const items = page.map((doc) => {
        const value = doc.data();
        const createdAt = value.createdAt && typeof value.createdAt.toDate === 'function'
          ? value.createdAt.toDate().toISOString()
          : new Date(0).toISOString();
        return { id: doc.id, ...value, createdAt };
      });
      const all = await db.collection('reviews').where('status', '==', 'approved').get();
      const ratingCounts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
      let ratingTotal = 0;
      all.docs.forEach((doc) => {
        const rating = doc.get('rating');
        if (Number.isInteger(rating) && rating >= 1 && rating <= 5) {
          ratingCounts[rating] += 1;
          ratingTotal += rating;
        }
      });
      return {
        items,
        pagination: { limit, nextCursor: hasMore && page.length ? page[page.length - 1].id : null },
        statistics: {
          approvedCount: all.size,
          averageRating: all.size ? Number((ratingTotal / all.size).toFixed(2)) : null,
          ratingCounts
        }
      };
    }
  };

  return { inquiries, reviews };
}

module.exports = { createFirebaseRepositories };
