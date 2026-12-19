'use strict';

const { unavailable } = require('../errors');

/**
 * Phase 2 adapter entry point. Implement this factory against Supabase and
 * return objects matching repositories/contracts.js. It intentionally does
 * not create a client or persist data in Phase 1.
 */
function createSupabaseRepositories() {
  throw unavailable(
    'SUPABASE_ADAPTER_NOT_IMPLEMENTED',
    'The Supabase repository adapter is not implemented in Phase 1.'
  );
}

module.exports = { createSupabaseRepositories };
