# Backend Setup — Phase 1

This project remains a static HTML/CSS/JavaScript website. Phase 1 adds a
Vercel-compatible Node.js API contract and testable service/repository layers.
It does **not** connect Supabase, store submissions, authenticate administrators,
or deploy the project. Routes that would read or write persistent data fail
closed with a JSON `503` until their Phase 2 adapters are configured.

## Project structure

```text
api/
  inquiries.js
  reviews.js
  admin/
    session.js
    inquiries.js
    inquiries/[id].js
    reviews.js
    reviews/[id].js
  _lib/
    env.js
    errors.js
    handlers.js
    http.js
    pagination.js
    rate-limit.js
    runtime.js
    security.js
    repositories/
      contracts.js
      supabase-adapter.js
      unavailable.js
    services/
      admin.js
      inquiries.js
      reviews.js
scripts/check-syntax.js
tests/api.test.js
package.json
.env.example
.gitignore
```

The existing page files, shared CSS, shared frontend JavaScript, and images are
unchanged. The API uses Node built-ins; there are no production package
dependencies in this phase. `node:test` is the test runner.

## API conventions

- Success responses use `{"data": ..., "requestId": "..."}`.
- Errors use `{"error":{"code":"...","message":"...","requestId":"..."}}`.
- Validation errors may include a `details.fields` array of field names. They
  never echo submitted values.
- JSON request bodies are limited to 16 KiB. Unsupported methods return `405`
  with an `Allow` header.
- Public writes have server-side field validation and call an injected,
  shared rate-limiter interface. The Phase 1 rate limiter is intentionally
  unavailable and fails closed; it is not an in-memory limiter.
- No request payloads, passwords, tokens, service keys, or exception messages
  are written to logs.
- Use same-origin requests. Admin mutations require a configured
  `ALLOWED_ORIGIN` and an exact matching `Origin` header.

## Public endpoints

### `POST /api/inquiries`

Accepts the current Contact and Admissions form fields. `kind` selects the
shape. Unknown fields (including client-supplied status) are rejected.

Contact request:

```json
{
  "kind": "contact",
  "name": "Visitor Name",
  "phone": "+92 300 0000000",
  "email": "visitor@example.com",
  "message": "Please contact me."
}
```

Admission request:

```json
{
  "kind": "admission",
  "studentName": "Student Name",
  "guardianName": "Guardian Name",
  "phone": "+92 300 0000000",
  "classLevel": "Class 6",
  "message": "I would like admission information."
}
```

After a persistent repository is implemented, a successful create returns
`201`:

```json
{
  "data": {"id": "<uuid>", "status": "new"},
  "requestId": "<request-id>"
}
```

Limits: names 2–100 characters, phone up to 40, email up to 254, class level
up to 80, and message up to 4,000. Contact phone/email are optional; admission
phone is required. Text is Unicode-normalized, trimmed, control characters are
removed, and angle brackets are rejected to prevent HTML markup.

### `GET /api/reviews`

Query parameters: `limit` (default 20, range 1–50) and opaque `cursor`
(maximum 256 URL-safe characters). Only approved reviews may ever be returned
by the Phase 2 repository.

Successful response shape:

```json
{
  "data": {
    "items": [],
    "pagination": {"limit": 20, "nextCursor": null},
    "statistics": {
      "approvedCount": 0,
      "averageRating": null,
      "ratingCounts": {"1": 0, "2": 0, "3": 0, "4": 0, "5": 0}
    }
  },
  "requestId": "<request-id>"
}
```

This is a response contract, not live data. In Phase 1 the route returns
`503 REVIEW_STORAGE_NOT_CONFIGURED`; it does not pretend that the database
contains zero reviews.

### `POST /api/reviews`

Request:

```json
{
  "name": "Visitor Name",
  "relationship": "Parent",
  "rating": 5,
  "title": "Optional title",
  "feedback": "A sufficiently long plain-text review."
}
```

`relationship` must be `Parent`, `Student`, `Alumni`, `Visitor`, or `Other`.
Rating must be an integer from 1 to 5. Name is 2–100 characters, title is
optional and at most 120, and feedback is 10–2,000 characters. The API rejects
unknown fields such as `status`; the Phase 2 repository must force every new
record to `pending`.

Successful response after persistence is connected: `201` with
`{"data":{"id":"<uuid>","status":"pending"},"requestId":"<request-id>"}`.
Phase 1 returns `503 RATE_LIMIT_BACKEND_NOT_CONFIGURED` for writes because
there is no shared abuse-protection provider and no persistent repository.

## Admin endpoints

All admin routes are contract scaffolds, not completed authentication or
authorization. Phase 2 must implement the session adapter, verify the user
against Supabase Auth, load the role from `admin_profiles`, and enforce that
role on every request.

| Method and route | Contract |
|---|---|
| `POST /api/admin/session` | Body `{"email":"admin@example.com","password":"..."}`. Supabase Auth sign-in, then set secure `HttpOnly`, `SameSite` session cookies. Password is never logged or returned. |
| `GET /api/admin/session` | Verify/refresh the current session; return the authenticated admin profile and role. |
| `DELETE /api/admin/session` | Revoke/clear the session and its cookies. |
| `GET /api/admin/inquiries` | Optional filters `status`, `kind`, `limit`, `cursor`; requires `admin` or `inquiry_manager`. |
| `PATCH /api/admin/inquiries/:id` | UUID path ID; body `{"status":"in_progress"}`. Allowed statuses: `new`, `in_progress`, `closed`. |
| `GET /api/admin/reviews` | Optional filters `status`, `limit`, `cursor`; admin only. |
| `PATCH /api/admin/reviews/:id` | UUID path ID; body `{"status":"approved"}` or `{"status":"rejected"}` (status values also allow `pending`). |
| `DELETE /api/admin/reviews/:id` | UUID path ID; admin only. Returns `{"data":{"deleted":true}, ...}` after persistence is connected. |

Successful response examples after the corresponding Phase 2 adapters exist:

```http
POST /api/admin/session
Content-Type: application/json

{"email":"admin@example.com","password":"<provided privately>"}
```

```json
{
  "data": {
    "authenticated": true,
    "admin": {"userId": "<uuid>", "role": "admin"}
  },
  "requestId": "<request-id>"
}
```

The session response sets `__Host-` `Set-Cookie` headers with `Path=/`,
`HttpOnly`, `Secure`, and `SameSite=Strict`; it never includes session tokens
in JSON. `GET /api/admin/session` returns the same admin shape, while
`DELETE /api/admin/session` returns
`{"data":{"signedOut":true},"requestId":"<request-id>"}`.

```http
GET /api/admin/inquiries?status=new&kind=admission&limit=20
```

```json
{
  "data": {"items": [], "pagination": {"limit": 20, "nextCursor": null}},
  "requestId": "<request-id>"
}
```

`PATCH /api/admin/inquiries/<uuid>` with
`{"status":"in_progress"}` returns an updated record summary, e.g.
`{"data":{"id":"<uuid>","status":"in_progress","updatedAt":"<ISO timestamp>"},"requestId":"<request-id>"}`.
`GET /api/admin/reviews?status=pending&limit=20` uses the same paginated list
shape. `PATCH /api/admin/reviews/<uuid>` with `{"status":"approved"}` returns
`{"data":{"id":"<uuid>","status":"approved","reviewedAt":"<ISO timestamp>"},"requestId":"<request-id>"}`.
Deletion returns the `deleted` response shown in the endpoint table.

Admin mutation handlers check the configured origin before calling the
repository. Phase 2’s cookie implementation must use secure, host-only cookies,
verify `Origin` on state-changing requests, and revoke/rotate Supabase Auth
sessions safely. The current runtime has no login or database provider, so
valid admin operations return `503`, not a success-shaped placeholder.

## Environment variables

Copy `.env.example` to `.env.local` for local work; never commit the local
file. Blank Phase 2 values are intentionally optional now.

| Variable | Use |
|---|---|
| `NODE_ENV` | Runtime environment name. |
| `ALLOWED_ORIGIN` | Exact site origin used for admin mutation protection. |
| `SUPABASE_URL` | Phase 2 Supabase project URL. |
| `SUPABASE_ANON_KEY` | Phase 2 public/auth key; can remain server-side if login is proxied. |
| `SUPABASE_SERVICE_ROLE_KEY` | Phase 2 server-only privileged key; never put in HTML, CSS, or browser JavaScript. |
| `UPSTASH_REDIS_REST_URL` | Optional shared rate-limit provider URL for Phase 2. |
| `UPSTASH_REDIS_REST_TOKEN` | Optional server-only rate-limit provider token. |
| `RATE_LIMIT_HMAC_KEY` | Optional secret to hash client identifiers before rate-limit storage. |
| `SESSION_SECRET` | Optional Phase 2 session-sealing key; minimum 32 bytes when set. |

Environment validation rejects partial Supabase/rate-limit configuration,
non-HTTPS remote service URLs, malformed origins, and short session secrets.
Vercel Production, Preview, and Development environments must be configured
separately. Do not expose server secrets through frontend-prefixed variables.

## Local checks and Vercel

Prerequisite: Node.js 22 or newer and npm.

```sh
npm test
npm run check
```

The existing VS Code task serves static files only; it does not run API
functions. To exercise Vercel routes locally, use the Vercel CLI with
`vercel dev` from the project root. Vercel CLI is not a project dependency and
may require linking the project. No Supabase credentials are needed to run the
Phase 1 tests.

Vercel can serve the existing root HTML/assets as static files and map
`api/**/*.js` to Node.js serverless functions. Same-origin frontend calls can
use relative URLs such as `/api/reviews`; no CORS allowlist or frontend API
base URL is required. There is no `vercel.json` today; add one only if a
specific runtime or routing override is needed. The existing `404.html`
provides the not-found page. A Git repository must be initialized or another
Vercel deployment method selected before deployment.

## Waiting for Phase 2

- Supabase schema/migrations, RLS policies, and repository implementations.
- Inquiry and review persistence; public approved-review reads and statistics.
- Supabase Auth administrator provisioning, session cookies, and role-backed
  authorization.
- A shared rate-limit provider and any CAPTCHA/honeypot integration.
- Admin UI for inquiries and review moderation.
- Frontend form wiring. Existing demo behavior is deliberately unchanged.
- Privacy/Terms updates for actual collection, review publication, retention,
  and third-party processing.

Do not treat a `503` from an unconfigured endpoint as a successful submission.
