# OAuth Providers (Google / GitHub) Implementation Plan

> Complete, self-contained implementation guide for adding "Sign in with Google / GitHub" using
> Firebase Auth OAuth providers. Follow the steps in order, copy the code exactly, then run the
> verification commands. Written to be executable with no prior context.

## 0. What we are building (read first)

Add **OAuth sign-in** (Google and GitHub to start) using Firebase Auth providers, integrated with
the existing auth architecture (see `../../docs/architecture.md`):

- A visitor clicks "Continue with Google" (or GitHub).
- Firebase opens a popup, the user authorizes, and Firebase returns a user.
- The app mints an ID token and reuses the existing `createSession()` flow so the `__session` cookie
  is produced exactly as today.

**Chosen approach (already decided — do not change):**

- Use the Firebase client SDK `signInWithPopup` (popup flow works in a Next.js client component
  without a redirect round-trip).
- Providers are created via `GoogleAuthProvider` / `GithubAuthProvider`.
- Bridge to session: ID token → existing `createSession` server action.

### Identity model (do not violate)

OAuth providers authenticate the **same Firebase `uid`** as every other method (see
`../../docs/architecture.md#identity-model-single-uid-per-user-data`). The first OAuth sign-in for a
new email creates a new account; subsequent sign-ins return the same account. All data
(transactions, tags, passkeys) remains tenant-scoped to that `uid`. (Linking a provider to an
already-signed-in account is out of scope here — see §7.)

### Key facts about the codebase (do not violate)

- There is **no `src/` directory**. Routes live under top-level `app/`.
- Auth logic lives in `packages/auth` (`@shareger/auth`); the app imports it only via
  `@shareger/auth/client`, `@shareger/auth/server`, `@shareger/auth/shared`.
- `firebase` is imported only inside `packages/auth`.
- Code style: no semicolons, single quotes, 2-space indent. Run `pnpm lint:fix` to normalize import
  order (simple-import-sort) after editing.
- The existing sign-in page already renders `SigninForm` + `PasskeySignin` (+ `MagicLinkSignin` once
  implemented) in `app/(auth)/signin/page.tsx`.

---

## 1. Package changes (`packages/auth`)

### 1.1 Edit `packages/auth/src/client/firebase.ts` — add OAuth helpers

Add these imports to the existing `firebase/auth` import:

```ts
import {
  createUserWithEmailAndPassword as fbCreateUser,
  EmailAuthProvider,
  getAuth,
  GithubAuthProvider,
  GoogleAuthProvider,
  isSignInWithEmailLink as fbIsSignInWithEmailLink,
  onAuthStateChanged as fbOnAuthStateChanged,
  reauthenticateWithCredential as fbReauthenticate,
  sendSignInLinkToEmail as fbSendSignInLinkToEmail,
  signInWithCustomToken as fbSignInWithCustomToken,
  signInWithEmailAndPassword as fbSignIn,
  signInWithEmailLink as fbSignInWithEmailLink,
  signInWithPopup as fbSignInWithPopup,
  signOut as fbSignOut,
  updatePassword as fbUpdatePassword,
} from 'firebase/auth'
```

Add a shared helper + the two provider helpers (place them after `signInWithCustomToken`):

```ts
const toSessionUser = async (
  user: Awaited<ReturnType<typeof fbSignInWithPopup>>['user']
): Promise<{ uid: string; email?: string; idToken: string }> => {
  const idToken = await user.getIdToken()
  return { uid: user.uid, email: user.email ?? undefined, idToken }
}

export async function signInWithGoogle(): Promise<{
  uid: string
  email?: string
  idToken: string
}> {
  const { user } = await fbSignInWithPopup(firebaseAuth, new GoogleAuthProvider())
  return toSessionUser(user)
}

export async function signInWithGitHub(): Promise<{
  uid: string
  email?: string
  idToken: string
}> {
  const { user } = await fbSignInWithPopup(firebaseAuth, new GithubAuthProvider())
  return toSessionUser(user)
}
```

### 1.2 Edit `packages/auth/src/client/index.ts` — export the new APIs

```ts
export { AuthProvider, useAuth } from './AuthProvider'
export { useRedirect } from './useRedirect'
export {
  changePassword,
  getMagicLinkEmail,
  isMagicLink,
  isRequiresRecentLoginError,
  isUserDisabledError,
  isWeakPasswordError,
  isWrongPasswordError,
  sendMagicLink,
  signInWithCustomToken,
  signInWithEmailAndPassword,
  signInWithGitHub,
  signInWithGoogle,
  signInWithMagicLink,
  signOutUser,
  signUpWithEmailAndPassword,
} from './firebase'
```

---

## 2. App: sign-in with OAuth (client)

### 2.1 Create `app/(auth)/signin/ProviderSignin.tsx` (NEW — full file)

```tsx
'use client'

import { signInWithGitHub, signInWithGoogle } from '@shareger/auth/client'
import { getSafeRedirectPage, REDIRECT_PAGE } from '@shareger/auth/shared'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import toast from 'react-hot-toast'

import { createSession } from '@/app/(auth)/actions'
import { Button } from '@/app/components/ui'
import { HOME_PAGE } from '@/lib/constants'

type ProviderId = 'google' | 'github'

const providers: { id: ProviderId; label: string }[] = [
  { id: 'google', label: 'Google' },
  { id: 'github', label: 'GitHub' },
]

const signIn = (provider: ProviderId) =>
  provider === 'google' ? signInWithGoogle() : signInWithGitHub()

export default function ProviderSignin() {
  const router = useRouter()
  const [pending, setPending] = useState<ProviderId | null>(null)

  const onClick = async (provider: ProviderId) => {
    setPending(provider)

    try {
      const { idToken } = await signIn(provider)
      const { success } = await createSession(idToken)

      if (!success) throw new Error('Session creation failed')

      toast.success('Signed in successfully!')

      const urlParams = new URLSearchParams(window.location.search)
      const page = getSafeRedirectPage(urlParams.get(REDIRECT_PAGE), HOME_PAGE)
      router.push(page)
    } catch {
      toast.error('Sign-in failed')
    } finally {
      setPending(null)
    }
  }

  return (
    <div className="space-y-2">
      {providers.map((provider) => (
        <Button
          key={provider.id}
          variant="secondary"
          className="w-full"
          isLoading={pending === provider.id}
          disabled={pending !== null && pending !== provider.id}
          onClick={() => onClick(provider.id)}
        >
          Continue with {provider.label}
        </Button>
      ))}
    </div>
  )
}
```

### 2.2 Edit `app/(auth)/signin/page.tsx` — render the provider buttons

```tsx
import MagicLinkSignin from './MagicLinkSignin'
import PasskeySignin from './PasskeySignin'
import ProviderSignin from './ProviderSignin'
import SigninForm from './SigninForm'

export default function SignInPage() {
  return (
    <>
      <SigninForm />

      <div className="relative my-6">
        <div className="absolute inset-0 flex items-center">
          <span className="w-full border-t border-gray-200 dark:border-dark-border-subtle" />
        </div>
        <div className="relative flex justify-center text-xs uppercase">
          <span className="bg-white dark:bg-[#1A1A1A] px-2 text-gray-500">or</span>
        </div>
      </div>

      <ProviderSignin />

      <div className="relative my-6">
        <div className="absolute inset-0 flex items-center">
          <span className="w-full border-t border-gray-200 dark:border-dark-border-subtle" />
        </div>
        <div className="relative flex justify-center text-xs uppercase">
          <span className="bg-white dark:bg-[#1A1A1A] px-2 text-gray-500">or</span>
        </div>
      </div>

      <PasskeySignin />

      <div className="relative my-6">
        <div className="absolute inset-0 flex items-center">
          <span className="w-full border-t border-gray-200 dark:border-dark-border-subtle" />
        </div>
        <div className="relative flex justify-center text-xs uppercase">
          <span className="bg-white dark:bg-[#1A1A1A] px-2 text-gray-500">or</span>
        </div>
      </div>

      <MagicLinkSignin />
    </>
  )
}
```

---

## 3. Firebase Console setup (manual, outside code)

1. In Firebase Console → Authentication → Sign-in method, enable **Google** and **GitHub**.
2. For Google, keep the default Web client ID/secret (Firebase pre-fills it).
3. For GitHub, create an OAuth app at `github.com/settings/developers` and paste the client
   ID/secret into Firebase. Use `https://<project>.firebaseapp.com/__/auth/handler` as the
   callback URL (or the Firebase-provided handler shown in the console).
4. Add the app origin to Authentication → Settings → Authorized domains (localhost is allowed by
   default for dev).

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

1. `pnpm dev`, open `http://localhost:3000/signin`.
2. Click **Continue with Google** → authorize in the popup → you should be signed in and redirected
   to `/`.
3. Sign out, click **Continue with GitHub** → authorize → signed in.
4. Verify `/tag` and `/transaction` still load (data intact for that account).

---

## 6. Security & correctness notes

- `signInWithPopup` keeps the OAuth flow in a popup; no server-side redirect handler is needed.
- If a provider popup is blocked, `signInWithPopup` rejects with `auth/popup-blocked`; the generic
  "Sign-in failed" toast covers it (refine later if needed).
- First-time OAuth for a new email creates a new account with the same `uid` model as other methods
  — no special handling required.

---

## 7. Out of scope (do NOT implement in this task)

- **Account linking** — linking an OAuth provider to an already-signed-in account
  (`linkWithCredential`/`linkWithPopup`).
- **Account unlinking** and managing linked providers (future `/settings/providers` page).
- Additional providers (Apple, Microsoft, Twitter) — add them by following the same pattern.
- `signInWithRedirect` / `getRedirectResult` (not needed for the popup flow).
