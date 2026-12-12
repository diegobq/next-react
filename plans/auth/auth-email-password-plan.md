# Email/Password Authentication Plan

> **Status: already implemented.** This document accurately describes the current email/password
> flow so a model can understand and extend it. There is no `/src/` directory; routes live under
> top-level `app/`. See `../../docs/architecture.md` for the full architecture.

## 0. What exists today (read first)

Email/password sign-in and sign-up are fully implemented:

- `app/(auth)/signin/` — sign-in page (`page.tsx`, `SigninForm.tsx`, `PasskeySignin.tsx`).
- `app/(auth)/signup/` — sign-up page + form.
- `app/(auth)/actions.ts` — thin server actions `createSession(idToken)` / `removeSession()`.
- `packages/auth/src/client/firebase.ts` — `signInWithEmailAndPassword`, `signUpWithEmailAndPassword`,
  `signOutUser`, `isUserDisabledError`.
- `packages/auth/src/server` — `createSessionCookie`, `deleteSessionCookie`,
  `getAuthenticatedUserServer`.

### Identity model

Email/password authenticates the **same Firebase `uid`** as every other method (see
`../../docs/architecture.md#identity-model-single-uid-per-user-data`). It never creates a separate
account; all data (transactions, tags, passkeys) remains tenant-scoped to that `uid`.

## 1. Flow

1. Client submits credentials via `signInWithEmailAndPassword(email, password)` →
   `{ uid, email, idToken }`.
2. The server action `createSession(idToken)` calls `createSessionCookie(idToken)`, which verifies
   the ID token, mints a session cookie, and sets it as `httpOnly` (`__session`).
3. Protected routes call `getAuthenticatedUserServer()`, which verifies `__session` and returns
   `{ uid, email }`. `app/(home)/layout.tsx` redirects to `/signin` when it throws.
4. Sign-out calls client `signOutUser()` and server `removeSession()`, deleting the cookie.

## 2. Key files

| File | Purpose |
| --- | --- |
| `app/(auth)/signin/SigninForm.tsx` | Email/password sign-in form (client). |
| `app/(auth)/actions.ts` | `createSession`, `removeSession`. |
| `packages/auth/src/client/firebase.ts` | Firebase client init + sign-in/sign-up/sign-out helpers. |
| `packages/auth/src/server/session.ts` | Session-cookie management. |
| `packages/auth/src/server/adapter/firebase.ts` | `AuthAdapter` Firebase implementation. |

## 3. Error handling

- `isUserDisabledError(error)` (from `@shareger/auth/client`) maps the Firebase code
  `auth/user-disabled` to a friendly message ("Your account is disabled.").
- Generic sign-in failure maps to "Signin failed".

## 4. Out of scope (future enhancements)

- Email verification (`sendEmailVerification`).
- Password reset/forgot flow (see `auth-reset-password-plan.md`, future).
- Rate limiting on the sign-in action.
