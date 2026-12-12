# Change Password Implementation Plan

> Complete, self-contained implementation guide for letting a signed-in user change their own
> password (email/password account). Follow the steps in order, copy the code exactly, then run the
> verification commands. Written to be executable with no prior context.

## 0. What we are building (read first)

Add a **"Change password"** page for the logged-in user, integrated with the existing auth
architecture (see `../../docs/architecture.md`):

- A signed-in user can change their password by confirming their **current** password and entering
  a new one.
- The change is performed against Firebase Auth using the **client SDK** — re-authenticate with the
  current password, then update the password. This is the standard, secure self-service flow (the
  server never sees the plaintext passwords, and the current password is verified by Firebase).
- No server action is required for the mutation itself; Firebase enforces the recent-login
  requirement.

### Identity model (do not violate)

Changing the password mutates the **same Firebase `uid`** the user is already signed in as (see
`../../docs/architecture.md#identity-model-single-uid-per-user-data`). It does **not** create a new account
and does **not** change any per-user data (transactions, tags, passkeys) — those remain scoped to
the same `uid`.

### Key facts about the codebase (do not violate)

- There is **no `src/` directory**. Routes live under top-level `app/`. This page lives under the
  authenticated `(home)` group, so it is already guarded by `app/(home)/layout.tsx`.
- Auth client logic lives in `packages/auth` (`@shareger/auth`); the app imports it only via
  `@shareger/auth/client`. `firebase` is imported only inside `packages/auth`.
- Code style: no semicolons, single quotes, 2-space indent. Run `pnpm lint:fix` to normalize import
  order (simple-import-sort) after editing.
- The client Firebase auth instance is exported as `firebaseAuth` from
  `packages/auth/src/client/firebase.ts`; it already signs the user in via
  `signInWithEmailAndPassword` / `signInWithCustomToken`, so `firebaseAuth.currentUser` is populated
  for a signed-in user.
- Reuse the existing UI primitives (`Button`, `Form`, `FormGroup`, `FormInput`, `FormLabel`,
  `FormError` from `@/app/components/ui`) and `react-hot-toast` for feedback.

---

## 1. Package changes (`packages/auth`)

### 1.1 Edit `packages/auth/src/client/firebase.ts` — add re-auth + update helpers

Replace the `firebase/auth` import block with (add `EmailAuthProvider`,
`reauthenticateWithCredential`, `updatePassword`):

```ts
import {
  createUserWithEmailAndPassword as fbCreateUser,
  EmailAuthProvider,
  getAuth,
  onAuthStateChanged as fbOnAuthStateChanged,
  reauthenticateWithCredential as fbReauthenticate,
  signInWithCustomToken as fbSignInWithCustomToken,
  signInWithEmailAndPassword as fbSignIn,
  signOut as fbSignOut,
  updatePassword as fbUpdatePassword,
} from 'firebase/auth'
```

Then add this function (place it after `signInWithCustomToken`):

```ts
export async function changePassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const user = firebaseAuth.currentUser

  if (!user || !user.email) {
    throw new Error('auth/no-current-user')
  }

  const credential = EmailAuthProvider.credential(user.email, currentPassword)

  await fbReauthenticate(user, credential)
  await fbUpdatePassword(user, newPassword)
}
```

Add these error mappers (place them after `isUserDisabledError`):

```ts
export const isWrongPasswordError = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  (error as { code?: unknown }).code === 'auth/wrong-password'

export const isWeakPasswordError = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  (error as { code?: unknown }).code === 'auth/weak-password'

export const isRequiresRecentLoginError = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  (error as { code?: unknown }).code === 'auth/requires-recent-login'
```

> **Note on error codes:** the exact `auth/wrong-password` vs `auth/invalid-credential` code differs
> across Firebase SDK versions. If the installed `firebase` (v13.x) surfaces a different code for a
> wrong current password, adjust only the string in `isWrongPasswordError` — never string-match in
> the app.

### 1.2 Edit `packages/auth/src/client/index.ts` — export the new APIs

Replace the file with:

```ts
export { AuthProvider, useAuth } from './AuthProvider'
export { useRedirect } from './useRedirect'
export {
  changePassword,
  isRequiresRecentLoginError,
  isUserDisabledError,
  isWeakPasswordError,
  isWrongPasswordError,
  signInWithCustomToken,
  signInWithEmailAndPassword,
  signOutUser,
  signUpWithEmailAndPassword,
} from './firebase'
```

---

## 2. App: constants

### 2.1 Edit `lib/constants.ts` — add settings routes

Add the settings hub and change-password routes (see
`auth-settings-navigation-plan.md` for the full navigation rationale):

```ts
export const APP_NAME = 'Shareger'
export const HOME_PAGE = '/'
export const TRANSACTION_PAGE = '/transaction'
export const TAG_PAGE = '/tag'
export const SETTINGS_PAGE = '/settings'
export const CHANGE_PASSWORD_PAGE = '/settings/password'
export const PASSKEYS_PAGE = '/settings/passkeys'
```

---

## 3. App: change-password page

### 3.1 Create `app/(home)/settings/password/PasswordForm.tsx` (NEW — full file)

```tsx
'use client'

import {
  changePassword,
  isRequiresRecentLoginError,
  isWeakPasswordError,
  isWrongPasswordError,
} from '@shareger/auth/client'
import { FormEvent, useState } from 'react'
import toast from 'react-hot-toast'

import {
  Button,
  Form,
  FormGroup,
  FormInput,
  FormLabel,
} from '@/app/components/ui'

export default function PasswordForm() {
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [isPending, setIsPending] = useState(false)

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (newPassword !== confirmPassword) {
      toast.error('New passwords do not match')
      return
    }

    setIsPending(true)

    try {
      await changePassword(currentPassword, newPassword)
      toast.success('Password updated')

      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
    } catch (error) {
      if (isWrongPasswordError(error)) {
        toast.error('Current password is incorrect')
      } else if (isWeakPasswordError(error)) {
        toast.error('New password is too weak')
      } else if (isRequiresRecentLoginError(error)) {
        toast.error('Please sign out and sign in again to change your password')
      } else {
        toast.error('Could not change password')
      }
    } finally {
      setIsPending(false)
    }
  }

  return (
    <Form onSubmit={onSubmit} className="space-y-5">
      <FormGroup>
        <FormLabel htmlFor="current-password">Current password</FormLabel>
        <FormInput
          id="current-password"
          type="password"
          autoComplete="current-password"
          required
          disabled={isPending}
          value={currentPassword}
          onChange={(event) => setCurrentPassword(event.target.value)}
        />
      </FormGroup>

      <FormGroup>
        <FormLabel htmlFor="new-password">New password</FormLabel>
        <FormInput
          id="new-password"
          type="password"
          autoComplete="new-password"
          required
          disabled={isPending}
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
        />
      </FormGroup>

      <FormGroup>
        <FormLabel htmlFor="confirm-password">Confirm new password</FormLabel>
        <FormInput
          id="confirm-password"
          type="password"
          autoComplete="new-password"
          required
          disabled={isPending}
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
        />
      </FormGroup>

      <div>
        <Button variant="primary" type="submit" isLoading={isPending}>
          Change password
        </Button>
      </div>
    </Form>
  )
}
```

### 3.2 Create `app/(home)/settings/password/page.tsx` (NEW — full file)

```tsx
import PasswordForm from './PasswordForm'

export default function ChangePasswordPage() {
  return (
    <div className="p-8 max-w-md mx-auto">
      <h1 className="text-2xl font-bold mb-6">Change password</h1>
      <PasswordForm />
    </div>
  )
}
```

> The route is inside `(home)`, so `app/(home)/layout.tsx` already redirects unauthenticated
> visitors to `/signin` — no extra guard is needed.

---

## 4. Verification

```bash
pnpm install
pnpm lint:fix
pnpm typecheck
pnpm build
```

- `pnpm typecheck` must report **zero** errors.
- `pnpm build` must complete successfully.

---

## 5. Manual smoke test

1. `pnpm dev`, sign in with an email/password account.
2. Open `/settings/password` (reachable from the Settings hub).
3. Enter the wrong current password → expect "Current password is incorrect".
4. Enter the correct current password + a new password (≥ 6 chars) → expect "Password updated".
5. Sign out, then sign in with the **new** password → should succeed; the **old** password should
   now fail.
6. Confirm `/tag`, `/transaction`, and `/settings/passkeys` still load (same `uid`, data intact).

---

## 6. Security & correctness notes

- Passwords are handled entirely by the Firebase client SDK; the app/server never sees plaintext
  passwords.
- Re-authentication (`reauthenticateWithCredential`) enforces Firebase's recent-login requirement,
  so a hijacked session cannot silently change the password without the current password.
- The change does **not** invalidate the existing server session cookie (`__session`) or the current
  client session. Firebase revokes refresh tokens on password change, but the custom session cookie
  minted by `createSessionCookie` remains valid until it expires. If stricter behaviour is required
  later, add `adminAuth.revokeRefreshTokens(uid)` and/or a forced re-login.

---

## 7. Out of scope (do NOT implement in this task)

- **Forgot / reset password** (email link) — see a future `auth-reset-password-plan.md`.
- **Changing another user's password** (admin reset) — this plan is self-service only.
- **Password policy / strength meter** — rely on Firebase's `auth/weak-password` for now.
- **Email change**, **account deletion**, or other account-management features.
