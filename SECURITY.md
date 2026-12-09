# Security

## Done

- Dependency upgrades (Next 16, React 19, firebase-admin 14, etc.).
- Enforced document ownership (IDOR) on tag/transaction reads and writes.
- Removed mass assignment in `remove` actions.
- Session cookie hardened (`sameSite=lax`, aligned lifetime, unified `secure`).
- `server-only` guard on `firebase-admin` and DAL modules, with an ESLint rule
  (`server-only-guard/require-server-only`) that fails any file importing
  `firebase-admin` without the guard.
- Closed the post-login open redirect (`getSafeRedirectPage`).
- Hardened input validation (finite/positive numbers, date format, `.strict()`).
- Added security headers and a baseline CSP in `next.config.ts`.
- Sanitized server-action error logging.

## Pending (requires Firebase/GCP console access)

### 1. Rate limiting / anti brute-force

- No server-side throttling or Firebase App Check is enabled. Login/sign-up run
  directly through the Firebase client SDK.
- Recommended: enable **Firebase App Check** (reCAPTCHA Enterprise) and enable
  email-enumeration protection in Firebase Authentication.

### 2. Service account least-privilege (GCP/IAM)

- All data access goes through `firebase-admin`, which bypasses Firestore
  security rules. The database is therefore protected only by the service
  account key plus the app-level ownership checks.
- Recommended: create a dedicated service account with only the roles it needs
  (Firestore + Firebase Auth), and rotate the current key.

### 3. Client Firebase config (`.env.local`)

- `lib/firebase.ts` reads `NEXT_PUBLIC_AUTH_DOMAIN`, `NEXT_PUBLIC_PROJECT_ID`,
  `NEXT_PUBLIC_STORAGE_BUCKET`, `NEXT_PUBLIC_MESSAGING_SENDER_ID` and
  `NEXT_PUBLIC_APP_ID`, but only `NEXT_PUBLIC_API_KEY` is currently set in
  `.env.local`. The client SDK is initialized with most fields `undefined`.
- Add the missing `NEXT_PUBLIC_*` variables (they are public Firebase config).

### 4. Deprecated transitive dependency

- `node-domexception@1.0.0` is pulled in transitively by `firebase-admin`.
  Monitor upstream; no direct action.

## Notes

- The CSP currently includes `'unsafe-inline'` and `'unsafe-eval'` for scripts
  (baseline). `'unsafe-eval'` is required for `next dev --turbopack`; consider a
  stricter production CSP (drop `'unsafe-eval'`, nonce-based) and verify the
  sign-in/sign-up flow against Firebase before shipping.
