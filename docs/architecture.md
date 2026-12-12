# Architecture

## Overview

This is a pnpm workspace monorepo: a single Next.js (App Router) application at the repo root,
plus one local package, `@shareger/auth`, which owns all authentication logic.

The app follows a layered design — routes call server actions, which validate input and
delegate to a data-access layer (`lib/dal`) backed by Firestore. Domain types (`lib/domain`)
are the shared vocabulary between the app and the data layer.

## Workspace & packages

```
packages/
  auth/            # @shareger/auth — auth logic (server + client + shared)
app/               # Next.js App Router application
lib/               # app-side code: domain, dal, helpers
```

- `packages/auth` is a private, source-only workspace package resolved through its `exports`
  field and Next's `transpilePackages` (no build step, no `tsconfig` `paths`).
- `lib/firebaseAdmin.ts` is the app's single `firebase-admin` initializer for Firestore.

## App Router structure

```
app/
  (auth)/            # unauthenticated routes
    actions.ts       # thin server actions (createSession / removeSession)
    signin/ signup/  # pages + forms
    components/      # presentational auth UI
  (home)/            # authenticated routes (guarded by layout.tsx)
    page.tsx
    tag/             # tag feature (list + form)
    transaction/     # transaction feature (results + form)
  components/ui/     # shared UI primitives (Button, Form, Link, Select, ...)
  types.ts           # ActionResponse<Z>
```

Each feature under `(home)` owns its own server actions (`actions/actions.ts`) and zod
validation schemas (`actions/schema.ts`).

## `lib/` layering

```
lib/
  domain/            # pure domain types (no runtime/server deps)
    tag.ts           # TagProps
    transaction.ts   # TransactionProps, TypeTransaction, StatusType
  dal/               # data access layer (server-only)
    tag/             # tag Firestore CRUD
    transaction/     # transaction Firestore CRUD
    types.ts         # DBProps (Timestamp-backed persistence shape)
    tags.ts          # cache tags
  firebaseAdmin.ts   # firebase-admin init (Firestore)
  constants.ts       # app navigation/branding constants
  date.ts utils.ts   # pure helpers
```

- **`domain/`** — plain TypeScript types shared across the app and DAL. No `server-only`, no
  imports from Firebase or routes.
- **`dal/`** — the only layer that touches Firestore. Every function is `server-only`, takes a
  `uid` for tenant scoping, and returns domain types. Read paths use `'use cache'` +
  `cacheTag(...)`.

## Data flow

1. A client component submits a form to a server action
   (e.g. `app/(home)/transaction/actions/actions.ts`).
2. The action resolves the current user via `getAuthenticatedUserServer()` (from
   `@shareger/auth/server`).
3. The action validates input with a zod schema (`actions/schema.ts`).
4. The action delegates to a `lib/dal` function, which reads/writes Firestore scoped by `uid`.
5. The action revalidates the relevant cache tags and `redirect()`s, returning an
   `ActionResponse`.

## Dependency-direction rules

- `lib/domain` has no dependencies on other layers.
- `lib/dal` depends on `lib/domain` and `lib/firebaseAdmin` (and cache tags).
- `app` depends on `lib/*` and `@shareger/auth/*` — never the reverse.
- `firebase` / `firebase-admin` are imported only inside `packages/auth` and
  `lib/firebaseAdmin.ts`.

## Auth (`@shareger/auth`)

Authentication lives in `packages/auth`, exposed behind a vendor-neutral `AuthAdapter`
interface. The app talks to the adapter, not to Firebase directly.

### Package layout

```
packages/auth/
  src/
    index.ts                 # re-exports shared + the AuthAdapter type
    shared/                  # pure code, no client/server directive
      types.ts               # AuthenticatedUser, SessionCookieOptions
      constants.ts           # cookie name, routes, expiry
      redirect.ts            # encode/decode/safe redirect helpers
    server/                  # server-only
      firebaseAdmin.ts       # firebase-admin init (Auth)
      session.ts             # session-cookie management
      adapter/
        types.ts             # AuthAdapter interface
        firebase.ts          # Firebase implementation
    client/                  # client-only ('use client')
      firebase.ts            # Firebase client init + sign-in/sign-up/sign-out helpers
      AuthProvider.tsx       # AuthProvider + useAuth
      useRedirect.ts         # redirect-to-auth hook
```

### Resolution & consumption

The app imports the package through three subpath specifiers only:

- `@shareger/auth/server` — `createSessionCookie`, `deleteSessionCookie`,
  `getAuthenticatedUserServer`, `firebaseAuthAdapter`.
- `@shareger/auth/client` — `AuthProvider`, `useAuth`, `useRedirect`,
  `signInWithEmailAndPassword`, `signUpWithEmailAndPassword`, `signOutUser`,
  `isUserDisabledError`.
- `@shareger/auth/shared` — pure types, constants, redirect helpers.

Resolution is via the package `exports` field + Next's `transpilePackages`
(`next.config.ts`). There are **no** `tsconfig` `paths` entries for the package — keeping both
`paths` and `exports` would be a dual resolution source that can drift.

### Auth flow (session cookies)

1. Client submits credentials via a `@shareger/auth/client` helper, which returns an `idToken`.
2. The app's thin server action (`app/(auth)/actions.ts#createSession`) calls
   `createSessionCookie(idToken)`, which verifies the idToken, mints a session cookie, and sets
   it as an `httpOnly` cookie.
3. Protected routes and the DAL call `getAuthenticatedUserServer()`, which verifies the session
   cookie and returns `{ uid, email }`. `app/(home)/layout.tsx` redirects to `/signin` when it
   throws.
4. Sign-out calls the client `signOutUser()` and the server `removeSession()`, which deletes the
   cookie.

### The adapter (bounded vendor-neutrality)

`AuthAdapter` exposes three operations:

```ts
interface AuthAdapter {
  verifyIdToken(idToken: string): Promise<{ uid: string }>
  createSessionCookie(idToken: string, expiresInMs: number): Promise<string>
  verifySessionCookie(sessionCookie: string): Promise<AuthenticatedUser>
}
```

`firebaseAuthAdapter` is the only implementation. The adapter accepts an injected instance for
testability (`createSessionCookie(idToken, adapter?)`).

Neutrality is **bounded**: Firebase-specific identifiers must not leak into `shared/` or the
app. For example, the app uses `isUserDisabledError(error)` from `@shareger/auth/client` rather
than string-matching the Firebase code `auth/user-disabled`.

### Why two `firebase-admin` initializers are safe

The app keeps `lib/firebaseAdmin.ts` (for Firestore) and the package has
`server/firebaseAdmin.ts` (for Auth). Both guard with `if (!getApps().length)` and read the same
env vars, so whichever module initializes first wins and the second becomes a no-op.
`firebase-admin` stores the app in a global default-app singleton, so `getAuth()` and
`getFirestore()` always return the same app.

### Adding a new provider

To add a new auth provider (e.g. Auth0, Clerk), implement `AuthAdapter` against that provider
and wire its client SDK inside `packages/auth/src/client`. The app and its routes do not change.

## Identity model (single `uid`, per-user data)

All authentication methods — email/password, passkeys (WebAuthn), and any future OAuth or
magic-link providers — converge on **the same Firebase identity (`uid`)**.

- An account is a single Firebase Auth `uid`. Every sign-in method authenticates *that* `uid`;
  none creates a separate identity.
- Passkeys are registered against the signed-in account (`webauthn_credentials.uid`), and a
  passkey sign-in mints a Firebase custom token for the same `uid` → ID token → the same
  `createSession()` → the same `__session` cookie. So a passkey and a password sign into the exact
  same account.
- All app data is **tenant-scoped by `uid`**: transactions and tags store `uid` as a
  `users/{uid}` reference, and every DAL read/write/delete verifies ownership
  (`data.uid?.path !== 'users/${uid}'` returns early). List queries filter
  `where('uid', '==', firestore.doc('users/${uid}'))`.

Consequence: every authentication method is "available per user" — signing in via any method
yields the same account, the same passkeys, and the same transactions/tags, because they all
resolve to one `uid`.

## Design decisions

1. **Single resolution mechanism** — `exports` + `transpilePackages`, no `paths`.
2. **Errors throw; the app maps them** — server session helpers throw on failure; the thin
   server actions catch and map to `ActionResponse` (no `Promise<boolean>` + swallowed errors).
3. **Two `firebase-admin` initializers are accepted** — see above. Injecting the admin `app`
   into the adapter is possible later but unnecessary for a single-app workspace.
4. **Client config reads `NEXT_PUBLIC_*` at module scope** — acceptable for a single app (Next
   inlines them at build); switch to injected config only if the package is published for reuse.
5. **`AuthProvider` exposes `{ user, loading }` with no render gate** — consumers must check
   `loading` to avoid a logged-out flash. The client `onAuthStateChanged` state is independent of
   the server session cookie; the server guard in `app/(home)/layout.tsx` is the source of truth
   for `(home)`.
6. **Session-cookie flags (`httpOnly`/`secure`/`sameSite`) are hardcoded** in the package — make
   them injectable only if needed.
7. **Signin/Signup form duplication is left as-is** — optionally consolidate into a shared
   `CredentialsForm`/hook later.
