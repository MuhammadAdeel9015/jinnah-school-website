# Backend Setup

The site remains static HTML/CSS/JavaScript with Vercel Node.js API functions.
The APIs use Firebase Admin SDK and Cloud Firestore for persistent inquiries,
published reviews, and shared submission rate limits. Firebase credentials are
server-only; never add a service-account JSON file to this repository.

## Requirements

- Node.js 22 or newer and npm.
- A Firebase project with Cloud Firestore enabled.
- A Firebase service account with the minimum Firestore access required by
  these APIs. Its JSON key must remain outside the project and Git history.
- Vercel project linked to this repository for deployed API functions.

Install dependencies and run the local checks:

```powershell
npm install
npm test
npm run check
```

## Firebase configuration

Set these server-side environment variables:

| Variable | Value |
|---|---|
| `FIREBASE_PROJECT_ID` | `jinnah-school-website` |
| `FIREBASE_SERVICE_ACCOUNT_BASE64` | Base64-encoded contents of the service-account JSON key. This is a secret and must never be exposed to browser code, logs, source control, or chat. |

For local work, copy `.env.example` to `.env.local`; `.env.local` is ignored by
Git. Do not copy the JSON key into the project. The API decodes the JSON in
memory and verifies that its project ID matches the configured Firebase
project.

### Prepare the service-account value without printing it

In PowerShell, this locates the downloaded key, converts it to Base64, and
places the encoded secret on the clipboard without displaying it:

```powershell
$keys = @(Get-ChildItem -LiteralPath (Join-Path $HOME 'Downloads') -File -Filter '*firebase-adminsdk*.json')
if ($keys.Count -ne 1) { throw 'Expected exactly one matching Firebase Admin SDK JSON file in Downloads.' }
$bytes = [System.IO.File]::ReadAllBytes($keys[0].FullName)
try {
  Set-Clipboard -Value ([Convert]::ToBase64String($bytes))
} finally {
  [Array]::Clear($bytes, 0, $bytes.Length)
}
Write-Host 'Base64 value copied to clipboard; it was not printed.'
```

Before using the clipboard, turn off Windows clipboard sync/history if enabled.
Paste the value directly into Vercel and clear the clipboard immediately
afterward with `Set-Clipboard -Value ''`; clear saved clipboard history too.
Never paste the value into a terminal command, source file, issue, chat, or log.

### Add it to Vercel (do this only when ready)

1. Open the Vercel project for this site and select **Settings → Environment
   Variables**.
2. Add the name `FIREBASE_SERVICE_ACCOUNT_BASE64` and paste the clipboard value
   directly into its **Value** field. Mark it sensitive/encrypted if that
   option is shown; do not reveal or screenshot the field.
3. Select only the environments that should access Firestore: **Production**
   for the live site, **Preview** if preview deployments need working forms,
   and **Development** only if using Vercel's remote development environment.
4. Add the non-secret `FIREBASE_PROJECT_ID` variable with value
   `jinnah-school-website` to the same environments.
5. Save the variables, clear the clipboard, and redeploy from Vercel so the
   functions receive them. Do not commit, push, or deploy as part of this setup
   preparation.

The service-account secret has not been added to Vercel as part of this work.

## Firestore data and access

The API uses two collections:

- `inquiries`: validated contact/admission submissions with status `new` and a
  server-generated creation timestamp.
- `reviews`: validated submissions with status `published`; new reviews are
  publicly visible immediately, with no administrator approval process.

Public API access must go through the Vercel functions. Keep Firestore client
access closed to unauthenticated users in Firestore Security Rules; Admin SDK
server credentials bypass those rules. The API also stores rate-limit counters
in a `rateLimits` collection. Do not expose service-account credentials or
Firestore write access to frontend code.

Review listing orders by publication timestamp. If Firestore reports a missing
composite index, create the suggested index for the `reviews` collection with
`status` ascending and `createdAt` descending (document-name descending as the
final tie-breaker).

## API routes

### `POST /api/inquiries`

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

Names are 2–100 characters, phone numbers at most 40, email at most 254,
class level at most 80, and messages at most 4,000. Contact phone/email are
optional; admission phone is required.

### `GET /api/reviews`

Returns only published reviews and public rating statistics. `limit` defaults
to 20 and must be 1–50. The optional opaque `cursor` supports pagination.
Each review response contains only its public fields.

### `POST /api/reviews`

```json
{
  "name": "Visitor Name",
  "relationship": "Parent",
  "rating": 5,
  "title": "Optional title",
  "feedback": "A sufficiently long plain-text review."
}
```

Relationship must be `Parent`, `Student`, `Alumni`, `Visitor`, or `Other`.
Rating must be an integer from 1 to 5. Name is 2–100 characters, title is
optional and at most 120, and feedback is 10–2,000 characters. Successful
submissions are saved as `published` and returned with HTTP `201`.

All writes retain server-side validation, JSON body limits, and fail-closed
rate limiting. Firestore rate limits each client identity/action to five
submissions per 15-minute window using hashed identifiers; raw client IPs are
not stored. A missing Firebase configuration or unavailable Firestore does not
produce a success-shaped response.

## Frontend behavior

Contact and admission forms submit to `/api/inquiries`; the review form submits
to `/api/reviews`. The Reviews page reads `/api/reviews` and renders published
reviews using text-only DOM content. API and network errors are shown in the
existing form status areas; no form reports success unless the API returns
success.

## Vercel runtime

Vercel maps `api/**/*.js` to Node.js serverless functions. The static site calls
same-origin API paths, so no client-side Firebase configuration or public
Firestore credentials are required. The deployed functions need the
environment variables above before submissions can be stored.
