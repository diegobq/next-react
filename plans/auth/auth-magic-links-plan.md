# Magic Links (Passwordless Email) Implementation Plan

> Complete, self-contained implementation guide for adding passwordless "sign in with an emailed
> link" using Firebase Auth email link sign-in. Follow the steps in order, copy the code exactly,
> then run the verification commands. Written to be executable with no prior context.

## 0. What we are building (read first)

Add **email magic-link sign-in** using Firebase Auth's email-link flow, integrated with the
existing auth architecture (see `../../docs/architecture.md`):

- A visitor enters their email and requests a sign-in link.
- Firebase emails a link that opens the app on `/signin` with `oobCode`/`apiKey` query params.
- The app detects the link (`isSignInWithEmailLink`), completes the sign-in, mints an ID token, and
  reuses the existing `createSession()` flow so the `__session` cookie is produced exactly as today.

**Chosen approach (already decided — do not change):**

- Use the Firebase client SDK (`sendSignInLinkToEmail`, `isSignInWithEmailLink`,
  `signInWithEmailLink`) from `packages/auth`.
- Continue URL = `${origin}/signin` with `handleCodeInApp: true` (open in the app, not the Firebase
  hosted page).
- Bridge to session: ID token → existing `createSession` server action.

### Identity model (do not violate)

Magic links authenticate the **same Firebase `uid`** as every other method (see
`../../docs/architecture.md#identity-model-single-uid-per-user-data`). They never create a separate
account; all data (transactions, tags, passkeys) remains tenant-scoped to that `uid`.

### Key facts about the codebase (do not violate)

- There is **no `src/` directory**. Routes live under top-level `app/`.
- Auth logic lives in `packages/auth` (`@shareger/auth`); the app imports it only via
  `@shareger/auth/client`, `@shareger/auth/server`, `@shareger/auth/shared`.
- `firebase` is imported only inside `packages/auth`.
- Code style: no semicolons, single quotes, 2-space indent. Run `pnpm lint:fix` to normalize import
  order (simple-import-sort) after editing.
- The existing sign-in page already renders `SigninForm` + `PasskeySignin` (`app/(auth)/signin/page.tsx`).

---

## 1. Package changes (`packages/auth`)

### 1.1 Edit `packages/auth/src/client/firebase.ts` — add magic-link helpers

Add these imports to the existing `firebase/auth` import:

```ts
import {
  createUserWithEmailAndPassword as fbCreateUser,
  EmailAuthProvider,
  getAuth,
  isSignInWithEmailLink as fbIsSignInWithEmailLink,
  onAuthStateChanged as fbOnAuthStateChanged,
  reauthenticateWithCredential as fbReauthenticate,
  sendSignInLinkToEmail as fbSendSignInLinkToEmail,
  signInWithCustomToken as fbSignInWithCustomToken,
  signInWithEmailAndPassword as fbSignIn,
  signInWithEmailLink as fbSignInWithEmailLink,
  signOut as fbSignOut,
  updatePassword as fbUpdatePassword,
} from 'firebase/auth'
```

Add a localStorage key constant at module scope (after `firebaseAuth`):

```ts
const MAGIC_LINK_EMAIL_KEY = 'emailForSignIn'
```

Add these functions (place them after `signInWithCustomToken`):

```ts
export async function sendMagicLink(email: string): Promise<void> {
  const continueUrl = `${window.location.origin}/signin`

  await fbSendSignInLinkToEmail(firebaseAuth, email, {
    url: continueUrl,
    handleCodeInApp: true,
  })

  window.localStorage.setItem(MAGIC_LINK_EMAIL_KEY, email)
}

export const isMagicLink = (href: string): boolean =>
  fbIsSignInWithEmailLink(firebaseAuth, href)

export async function signInWithMagicLink(
  email: string,
  href: string
): Promise<{ uid: string; email?: string; idToken: string }> {
  const { user } = await fbSignInWithEmailLink(firebaseAuth, email, href)
  window.localStorage.removeItem(MAGIC_LINK_EMAIL_KEY)
  const idToken = await user.getIdToken()
  return { uid: user.uid, email: user.email ?? undefined, idToken }
}
```

Add this helper (used by the client component to retrieve the stored email):

```ts
export const getMagicLinkEmail = (): string | null =>
  window.localStorage.getItem(MAGIC_LINK_EMAIL_KEY)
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
  signInWithMagicLink,
  signOutUser,
  signUpWithEmailAndPassword,
} from './firebase'
```

---

## 2. App: sign-in with magic link (client)

### 2.1 Create `app/(auth)/signin/MagicLinkSignin.tsx` (NEW — full file)

```tsx
'use client'

import {
  getMagicLinkEmail,
  isMagicLink,
  sendMagicLink,
  signInWithMagicLink,
} from '@shareger/auth/client'
import { getSafeRedirectPage, REDIRECT_PAGE } from '@shareger/auth/shared'
import { useRouter } from 'next/navigation'
import { FormEvent, useEffect, useState } from 'react'
import toast from 'react-hot-toast'

import { createSession } from '@/app/(auth)/actions'
import {
  Button,
  Form,
  FormGroup,
  FormInput,
  FormLabel,
} from '@/app/components/ui'
import { HOME_PAGE } from '@/lib/constants'

export default function MagicLinkSignin() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [isSending, setIsSending] = useState(false)
  const [isVerifying, setIsVerifying] = useState(false)

  useEffect(() => {
    const href = window.location.href

    if (!isMagicLink(href)) return

    const storedEmail = getMagicLinkEmail()

    if (!storedEmail) {
      toast.error('Could not complete sign-in. Please request a new link.')
      return
    }

    const completeSignIn = async () => {
      setIsVerifying(true)
      try {
        const { idToken } = await signInWithMagicLink(storedEmail, href)
        const { success } = await createSession(idToken)

        if (!success) throw new Error('Session creation failed')

        toast.success('Signed in successfully!')
        router.push(HOME_PAGE)
      } catch {
        toast.error('Magic link sign-in failed')
      } finally {
        setIsVerifying(false)
      }
    }

    completeSignIn()
  }, [router])

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setIsSending(true)

    try {
      await sendMagicLink(email)
      toast.success('Check your email for the sign-in link')
    } catch {
      toast.error('Could not send sign-in link')
    } finally {
      setIsSending(false)
    }
  }

  return (
    <Form onSubmit={onSubmit} className="space-y-4">
      <FormGroup>
        <FormLabel htmlFor="magic-link-email">Email</FormLabel>
        <FormInput
          id="magic-link-email"
          type="email"
          autoComplete="email"
          required
          disabled={isSending}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </FormGroup>

      <div>
        <Button
          variant="secondary"
          type="submit"
          className="w-full"
          isLoading={isSending || isVerifying}
        >
          Email me a sign-in link
        </Button>
      </div>
    </Form>
  )
}
```

### 2.2 Edit `app/(auth)/signin/page.tsx` — render the magic-link form

```tsx
import MagicLinkSignin from './MagicLinkSignin'
import PasskeySignin from './PasskeySignin'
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

## 3. Environment variables

No new variables are required. The continue URL is derived from `window.location.origin` at runtime
(so it matches the serving host). For production, ensure the deploy origin is added to the
authorized domains in Firebase Console (Authentication → Settings → Authorized domains).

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
2. Enter an existing email and click **Email me a sign-in link**.
3. Open the emailed link (in the same browser) → you should be signed in and redirected to `/`.
4. Verify `/tag` and `/transaction` still load (same account + data).
5. If the link is opened in a different browser (no stored email), the app should show an error and
   prompt to request a new link.

---

## 6. Security & correctness notes

- `handleCodeInApp: true` keeps the flow in the app (no Firebase hosted redirect page), and the
  email is stored in `localStorage` only to re-supply it when completing the link — it is removed
  after a successful sign-in.
- The `oobCode` is single-use and short-lived, enforced by Firebase.
- The `/signin` page must be reachable as the continue URL; `window.location.origin` guarantees it
  matches the serving host (avoids `rpID`/`origin` mismatch seen in WebAuthn).

---

## 7. Out of scope (do NOT implement in this task)

- Customizing the email template (title/body) in Firebase Console.
- Re-sending / throttling requests (Firebase enforces its own limits).
- Linking a magic-link sign-in to an existing account when the email is new (Firebase creates a new
  account by default; account linking is a separate feature).
