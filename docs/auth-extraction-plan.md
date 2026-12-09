# Auth Extraction Plan — Option 2 (pnpm workspace package) + Option 3 (vendor-neutral adapter)

> This document is a complete, self-contained implementation guide. It contains every
> file to create, every file to delete, every edit, and the exact verification commands.
> Follow the steps in order, copy the file contents exactly.

## 0. Goal

Extract all authentication logic out of `app/(auth)/` into a dedicated pnpm workspace
package `@shareger/auth`, and expose it behind a vendor-neutral `AuthAdapter` interface so
the rest of the app talks to an interface (not to Firebase directly).

- **Server side**: session-cookie management + a `AuthAdapter` interface with a Firebase
  implementation.
- **Client side**: `AuthProvider`, `useAuth`, `useRedirect`, and Firebase client helpers
  (the `firebase` SDK is only imported inside the package).
- **Shared**: pure types, constants, redirect helpers (no client/server directive).
- **App**: keeps only the auth *routes* (`signin/`, `signup/`) and their presentational UI
  components (`AuthForm`, `AuthFooter`, `AuthHeader`, `AuthFormLayout`, `Signout`).

### Why it is safe to have two `firebase-admin` initializers

The app keeps `lib/firebaseAdmin.ts` (for Firestore) and the package has its own
`server/firebaseAdmin.ts` (for Auth). Both use the guard `if (!getApps().length)` and read
the **same** env vars, so whichever module initializes first wins and the second becomes a
no-op. `firebase-admin` stores the app in a global default-app singleton, so
`getAuth()`/`getFirestore()` always return the same app. This is safe.

### Dependency-direction rules (must not be violated)

- The package (`packages/auth`) must **never** import from `app/` or `lib/` of the app.
- The app imports from the package using these specifiers only:
  - `@shareger/auth/server`
  - `@shareger/auth/client`
  - `@shareger/auth/shared`
- `firebase` / `firebase-admin` are imported **only** inside the package (plus
  `lib/firebaseAdmin.ts` for Firestore).

---

## 1. Target structure

```
packages/auth/
  package.json
  tsconfig.json
  src/
    index.ts
    shared/
      index.ts
      constants.ts
      redirect.ts
      types.ts
    server/
      index.ts
      firebaseAdmin.ts
      session.ts
      adapter/
        types.ts
        firebase.ts
    client/
      index.ts
      firebase.ts
      AuthProvider.tsx
      useRedirect.ts

app/
  (auth)/
    layout.tsx          (unchanged)
    actions.ts          (NEW - server actions, thin wrappers)
    signin/
      layout.tsx        (unchanged)
      page.tsx          (unchanged)
      SigninForm.tsx    (rewrite)
    signup/
      layout.tsx        (unchanged)
      page.tsx          (unchanged)
      SignupForm.tsx    (rewrite)
    components/         (keep: AuthForm*, AuthFooter*, AuthHeader, AuthFormLayout, Signout)
  (home)/               (only import-path edits, listed in §7)

lib/
  constants.ts          (NEW - app navigation/branding constants)
  firebaseAdmin.ts      (trim: remove adminAuth/getAuth, keep firestore)
```

---

## 2. Workspace setup (root)

### 2.1 Create `pnpm-workspace.yaml` (new file, repo root)

```yaml
packages:
  - packages/*
```

### 2.2 Edit `package.json` — add the workspace dependency

Add `"@shareger/auth": "workspace:*"` to `dependencies`. Final `dependencies` block:

```json
  "dependencies": {
    "@shareger/auth": "workspace:*",
    "firebase": "^13.4.0",
    "firebase-admin": "^14.5.1",
    "next": "^16.4.6",
    "react": "^19.3.1",
    "react-dom": "^19.3.1",
    "react-hot-toast": "^2.6.1",
    "server-only": "^0.0.1"
  },
```

### 2.3 Edit `tsconfig.json` — add path aliases

Replace the `paths` block so it reads exactly:

```json
    "paths": {
      "@/*": [
        "./*"
      ],
      "@shareger/auth": [
        "./packages/auth/src/index.ts"
      ],
      "@shareger/auth/server": [
        "./packages/auth/src/server/index.ts"
      ],
      "@shareger/auth/client": [
        "./packages/auth/src/client/index.ts"
      ],
      "@shareger/auth/shared": [
        "./packages/auth/src/shared/index.ts"
      ]
    },
```

### 2.4 Edit `next.config.ts` — transpile the package

Add `transpilePackages` to the `nextConfig` object:

```ts
const nextConfig: NextConfig = {
  transpilePackages: ['@shareger/auth'],
  experimental: {
    useCache: true,
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
};
```

(Everything else in the file stays the same.)

---

## 3. Create `packages/auth` (all new files)

### 3.1 `packages/auth/package.json`

```json
{
  "name": "@shareger/auth",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "sideEffects": false,
  "exports": {
    ".": "./src/index.ts",
    "./server": "./src/server/index.ts",
    "./client": "./src/client/index.ts",
    "./shared": "./src/shared/index.ts"
  },
  "dependencies": {
    "server-only": "^0.0.1"
  },
  "peerDependencies": {
    "firebase": "^13.4.0",
    "firebase-admin": "^14.5.1",
    "next": "^16.4.6",
    "react": "^19.3.1"
  }
}
```

### 3.2 `packages/auth/tsconfig.json`

```json
{
  "compilerOptions": {
    "target": "ES2017",
    "lib": ["dom", "dom.iterable", "esnext"],
    "jsx": "react-jsx",
    "module": "esnext",
    "moduleResolution": "bundler",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "noEmit": true
  },
  "include": ["src"]
}
```

### 3.3 `packages/auth/src/index.ts`

```ts
export * from './shared'
export type { AuthAdapter } from './server/adapter/types'
```

### 3.4 `packages/auth/src/shared/types.ts`

```ts
export interface AuthenticatedUser {
  uid: string
  email?: string
}

export interface SessionCookieOptions {
  httpOnly: boolean
  secure: boolean
  path: string
  sameSite: 'lax' | 'strict' | 'none'
}
```

### 3.5 `packages/auth/src/shared/constants.ts`

```ts
export const COOKIE_SESSION_NAME = '__session'

const SIGNIN_PAGE = '/signin'
const SIGNUP_PAGE = '/signup'

export const DEFAULT_AUTH_PAGE = SIGNIN_PAGE
export const HOME_PAGE = '/'
export const REDIRECT_PAGE = 'redirect'

export const FIREBASE_AUTH_USER_DISABLED = 'auth/user-disabled'

const DAYS_IN_SECONDS = 60 * 60 * 24
export const EXPIRES_IN_SECONDS = 5 * DAYS_IN_SECONDS
export const EXPIRES_IN_MS = EXPIRES_IN_SECONDS * 1000

export { SIGNIN_PAGE, SIGNUP_PAGE }
```

### 3.6 `packages/auth/src/shared/redirect.ts`

```ts
export const encodeRedirectPage = (redirectPage: string) =>
  encodeURIComponent(redirectPage)

export const decodeRedirectPage = (encodedRedirectPage: string) =>
  decodeURIComponent(encodedRedirectPage)

export const getSafeRedirectPage = (
  encodedRedirectPage: string | null | undefined,
  fallback: string
): string => {
  if (!encodedRedirectPage) return fallback

  try {
    const page = decodeRedirectPage(encodedRedirectPage)
    const isInternalPath =
      page.startsWith('/') && !page.startsWith('//') && !page.includes('\\')

    return isInternalPath ? page : fallback
  } catch {
    return fallback
  }
}
```

### 3.7 `packages/auth/src/shared/index.ts`

```ts
export * from './constants'
export * from './redirect'
export * from './types'
```

### 3.8 `packages/auth/src/server/firebaseAdmin.ts`

```ts
import 'server-only'

import { cert, getApps, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'

const getFirebaseAdminConfig = () => ({
  credential: cert({
    projectId: process.env.FIREBASE_PROJECT_ID,
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
  }),
})

if (!getApps().length) {
  initializeApp(getFirebaseAdminConfig())
}

export const adminAuth = getAuth()
```

### 3.9 `packages/auth/src/server/adapter/types.ts`

```ts
import { AuthenticatedUser } from '../../shared/types'

export interface AuthAdapter {
  verifyIdToken(idToken: string): Promise<{ uid: string }>
  createSessionCookie(idToken: string, expiresInMs: number): Promise<string>
  verifySessionCookie(sessionCookie: string): Promise<AuthenticatedUser>
}
```

### 3.10 `packages/auth/src/server/adapter/firebase.ts`

```ts
import 'server-only'

import { adminAuth } from '../firebaseAdmin'

import { AuthAdapter } from './types'

export const firebaseAuthAdapter: AuthAdapter = {
  verifyIdToken: (idToken) => adminAuth.verifyIdToken(idToken),
  createSessionCookie: (idToken, expiresInMs) =>
    adminAuth.createSessionCookie(idToken, { expiresIn: expiresInMs }),
  verifySessionCookie: (sessionCookie) =>
    adminAuth
      .verifySessionCookie(sessionCookie)
      .then(({ uid, email }) => ({ uid, email: email ?? undefined })),
}
```

### 3.11 `packages/auth/src/server/session.ts`

```ts
import 'server-only'

import { cookies } from 'next/headers'

import {
  COOKIE_SESSION_NAME,
  EXPIRES_IN_MS,
  EXPIRES_IN_SECONDS,
} from '../shared/constants'
import { AuthenticatedUser, SessionCookieOptions } from '../shared/types'

import { AuthAdapter } from './adapter/types'
import { firebaseAuthAdapter } from './adapter/firebase'

const getSessionCookieOptions = (): SessionCookieOptions => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  sameSite: 'lax',
})

export async function createSessionCookie(
  idToken: string,
  adapter: AuthAdapter = firebaseAuthAdapter
): Promise<boolean> {
  await adapter.verifyIdToken(idToken)

  try {
    const value = await adapter.createSessionCookie(idToken, EXPIRES_IN_MS)
    const cookiesManager = await cookies()
    cookiesManager.set(COOKIE_SESSION_NAME, value, {
      maxAge: EXPIRES_IN_SECONDS,
      ...getSessionCookieOptions(),
    })
    return true
  } catch (error) {
    console.error(
      'Create Session Cookie:',
      error instanceof Error ? error.message : error
    )
    return false
  }
}

export async function deleteSessionCookie(): Promise<boolean> {
  const cookiesManager = await cookies()
  cookiesManager.delete({
    name: COOKIE_SESSION_NAME,
    ...getSessionCookieOptions(),
  })

  return true
}

export async function getAuthenticatedUserServer(
  adapter: AuthAdapter = firebaseAuthAdapter
): Promise<AuthenticatedUser> {
  const cookiesManager = await cookies()
  const sessionCookie = cookiesManager.get(COOKIE_SESSION_NAME)

  if (!sessionCookie?.value) {
    throw new Error('session cookie unavailable')
  }

  const { uid, email } = await adapter.verifySessionCookie(sessionCookie.value)

  if (!uid) {
    throw new Error('session cookie unavailable')
  }

  return { uid, email }
}
```

### 3.12 `packages/auth/src/server/index.ts`

```ts
export {
  createSessionCookie,
  deleteSessionCookie,
  getAuthenticatedUserServer,
} from './session'

export { firebaseAuthAdapter } from './adapter/firebase'
export type { AuthAdapter } from './adapter/types'
```

### 3.13 `packages/auth/src/client/firebase.ts`

```ts
'use client'

import { getApp, getApps, initializeApp } from 'firebase/app'
import {
  createUserWithEmailAndPassword as fbCreateUser,
  getAuth,
  onAuthStateChanged as fbOnAuthStateChanged,
  signInWithEmailAndPassword as fbSignIn,
  signOut as fbSignOut,
} from 'firebase/auth'

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_APP_ID,
  measurementId: process.env.NEXT_PUBLIC_MEASUREMENT_ID,
}

const app = !getApps().length ? initializeApp(firebaseConfig) : getApp()
export const firebaseAuth = getAuth(app)

export async function signInWithEmailAndPassword(
  email: string,
  password: string
): Promise<{ uid: string; email?: string; idToken: string }> {
  const { user } = await fbSignIn(firebaseAuth, email, password)
  const idToken = await user.getIdToken()
  return { uid: user.uid, email: user.email ?? undefined, idToken }
}

export async function signUpWithEmailAndPassword(
  email: string,
  password: string
): Promise<{ uid: string; email?: string; idToken: string }> {
  const { user } = await fbCreateUser(firebaseAuth, email, password)
  const idToken = await user.getIdToken()
  return { uid: user.uid, email: user.email ?? undefined, idToken }
}

export async function signOutUser(): Promise<void> {
  await fbSignOut(firebaseAuth)
}

export { fbOnAuthStateChanged }
```

### 3.14 `packages/auth/src/client/AuthProvider.tsx`

```tsx
'use client'

import { createContext, useContext, useEffect, useState } from 'react'

import { AuthenticatedUser } from '../shared/types'

import { fbOnAuthStateChanged, firebaseAuth } from './firebase'

interface AuthContextType {
  user: AuthenticatedUser | null
  loading: boolean
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthenticatedUser | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const unsubscribe = fbOnAuthStateChanged(firebaseAuth, (fbUser) => {
      setUser(
        fbUser ? { uid: fbUser.uid, email: fbUser.email ?? undefined } : null
      )
      setLoading(false)
    })

    return () => unsubscribe()
  }, [])

  return (
    <AuthContext.Provider value={{ user, loading }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useAuth must be used inside an AuthProvider')
  }
  return context
}
```

> Note: the previous `AuthProvider` rendered a full-screen `LoadingSpinner` while
> resolving auth. That gate is intentionally removed here — the server-side check in
> `app/(home)/layout.tsx` already redirects unauthenticated users, so the client gate was
> redundant. `AuthProvider` now always renders children and exposes `{ user, loading }`.

### 3.15 `packages/auth/src/client/useRedirect.ts`

```ts
'use client'

import { usePathname, useRouter } from 'next/navigation'
import { useCallback } from 'react'

import {
  DEFAULT_AUTH_PAGE,
  HOME_PAGE,
  REDIRECT_PAGE,
} from '../shared/constants'
import { encodeRedirectPage } from '../shared/redirect'

export function useRedirect() {
  const router = useRouter()
  const pathname = usePathname()

  return useCallback(() => {
    const redirect =
      pathname === HOME_PAGE
        ? ''
        : `?${REDIRECT_PAGE}=${encodeRedirectPage(pathname)}`
    router.push(`${DEFAULT_AUTH_PAGE}${redirect}`)
  }, [router, pathname])
}
```

### 3.16 `packages/auth/src/client/index.ts`

```ts
export { AuthProvider, useAuth } from './AuthProvider'
export { useRedirect } from './useRedirect'
export {
  signInWithEmailAndPassword,
  signOutUser,
  signUpWithEmailAndPassword,
} from './firebase'
```

---

## 4. Create `lib/constants.ts` (new file, app)

```ts
export const APP_NAME = 'Shareger'
export const HOME_PAGE = '/'
export const TRANSACTION_PAGE = '/transaction'
export const TAG_PAGE = '/tag'
```

---

## 5. Rewrite the app's auth files

### 5.1 `app/(auth)/actions.ts` (NEW file — replaces the whole `actions/` folder)

```ts
'use server'

import { ActionResponse } from '@/app/types'
import {
  createSessionCookie,
  deleteSessionCookie,
} from '@shareger/auth/server'

export async function createSession(idToken: string): Promise<ActionResponse> {
  const success = await createSessionCookie(idToken)
  const status = success ? 'succeeded' : 'failed'

  return {
    success,
    message: `Session creation ${status}`,
  }
}

export async function removeSession(): Promise<void> {
  await deleteSessionCookie()
}
```

### 5.2 `app/(auth)/signin/SigninForm.tsx` (rewrite entire file)

```tsx
'use client'

import { useRouter } from 'next/navigation'
import { useActionState } from 'react'
import toast from 'react-hot-toast'

import { createSession } from '@/app/(auth)/actions'
import { AuthForm } from '@/app/(auth)/components'
import { ActionResponse } from '@/app/types'
import { signInWithEmailAndPassword } from '@shareger/auth/client'
import {
  FIREBASE_AUTH_USER_DISABLED,
  getSafeRedirectPage,
  REDIRECT_PAGE,
} from '@shareger/auth/shared'
import { HOME_PAGE } from '@/lib/constants'

const initialState: ActionResponse = {
  success: false,
  message: '',
  errors: undefined,
}

export default function SigninForm() {
  const router = useRouter()

  const [state, formAction, isPending] = useActionState<
    ActionResponse,
    FormData
  >(async (_, formData: FormData) => {
    const email = formData.get('email') as string
    const password = formData.get('password') as string

    return signInWithEmailAndPassword(email, password)
      .then(({ idToken }) => createSession(idToken))
      .then(({ success }) => {
        if (!success) {
          throw new Error('Signin failed')
        }

        toast.success('Signed in successfully!')
        const urlParams = new URLSearchParams(window.location.search)
        const redirectPage = urlParams.get(REDIRECT_PAGE)

        const page = getSafeRedirectPage(redirectPage, HOME_PAGE)
        router.push(page)
        return {
          success: true,
          message: 'Signed in successfully!',
        }
      })
      .catch((error) => {
        const message =
          error.code === FIREBASE_AUTH_USER_DISABLED
            ? 'Your account is disabled.'
            : 'Signin failed'

        toast.error(message)
        return {
          success: false,
          message,
        }
      })
  }, initialState)

  return (
    <AuthForm
      action={formAction}
      state={state}
      isPending={isPending}
      ctaLabel="Sign in"
    />
  )
}
```

### 5.3 `app/(auth)/signup/SignupForm.tsx` (rewrite entire file)

```tsx
'use client'

import { useRouter } from 'next/navigation'
import { useActionState } from 'react'
import toast from 'react-hot-toast'

import { createSession } from '@/app/(auth)/actions'
import { AuthForm } from '@/app/(auth)/components'
import { ActionResponse } from '@/app/types'
import { signUpWithEmailAndPassword } from '@shareger/auth/client'
import { HOME_PAGE } from '@/lib/constants'

const initialState: ActionResponse = {
  success: false,
  message: '',
  errors: undefined,
}

export default function SignupForm() {
  const router = useRouter()

  const [state, formAction, isPending] = useActionState<
    ActionResponse,
    FormData
  >(async (_, formData: FormData) => {
    const email = formData.get('email') as string
    const password = formData.get('password') as string

    return signUpWithEmailAndPassword(email, password)
      .then(({ idToken }) => createSession(idToken))
      .then(({ success }) => {
        if (!success) {
          throw new Error('Signup failed')
        }

        toast.success('Account created successfully!')
        router.push(HOME_PAGE)
        return {
          success: true,
          message: 'Account created successfully!',
        }
      })
      .catch(() => {
        toast.error('Signup call failed. Try again.')
        return {
          success: false,
          message: 'Signup call failed. Try again.',
        }
      })
  }, initialState)

  return (
    <AuthForm
      action={formAction}
      state={state}
      isPending={isPending}
      ctaLabel="Sign up"
    />
  )
}
```

### 5.4 `app/(auth)/components/Signout.tsx` (rewrite entire file)

```tsx
'use client'

import { useCallback } from 'react'

import { Button } from '@/app/components/ui'
import { signOutUser, useRedirect } from '@shareger/auth/client'

import { removeSession } from '../actions'

export default function SignOutButton() {
  const redirect = useRedirect()

  const onClick = useCallback(async () => {
    await signOutUser()
    await removeSession()
    redirect()
  }, [redirect])

  return (
    <Button
      variant="secondary"
      onClick={onClick}
      className="flex items-center w-full px-2 py-2 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-md transition-colors"
    >
      <span>Sign Out</span>
    </Button>
  )
}
```

### 5.5 `app/(home)/layout.tsx` (rewrite entire file)

```tsx
import { redirect } from 'next/navigation'

import { AuthProvider } from '@shareger/auth/client'
import { getAuthenticatedUserServer } from '@shareger/auth/server'
import { DEFAULT_AUTH_PAGE } from '@shareger/auth/shared'

import { Header } from './components'

export default async function HomeLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  try {
    await getAuthenticatedUserServer()
  } catch {
    redirect(DEFAULT_AUTH_PAGE)
  }

  return (
    <>
      <Header />

      <main className="flex-1">
        <AuthProvider>{children}</AuthProvider>
      </main>
    </>
  )
}
```

---

## 6. Edit `lib/firebaseAdmin.ts` (trim to Firestore only)

Replace the file with:

```ts
import 'server-only'

import { cert, getApps, initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'

const getFirebaseAdminConfig = () => ({
  credential: cert({
    projectId: process.env.FIREBASE_PROJECT_ID,
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
  }),
})

if (!getApps().length) {
  initializeApp(getFirebaseAdminConfig())
}

export const firestore = getFirestore()
```

---

## 7. Exhaustive import-path edits

For each file, replace the old import line with the new import line. Only the import
line changes; nothing else.

| File | Old import | New import |
|---|---|---|
| `app/(home)/components/Header/Header.tsx` | `import { APP_NAME, HOME_PAGE } from '@/app/(auth)/constants'` | `import { APP_NAME, HOME_PAGE } from '@/lib/constants'` |
| `app/(home)/components/Header/NavLinks.tsx` | `import { TAG_PAGE, TRANSACTION_PAGE } from '@/app/(auth)/constants'` | `import { TAG_PAGE, TRANSACTION_PAGE } from '@/lib/constants'` |
| `app/(home)/tag/(form)/components/BackCta.tsx` | `import { TAG_PAGE } from '@/app/(auth)/constants'` | `import { TAG_PAGE } from '@/lib/constants'` |
| `app/(home)/tag/(list)/components/NewTagCta.tsx` | `import { TAG_PAGE } from '@/app/(auth)/constants'` | `import { TAG_PAGE } from '@/lib/constants'` |
| `app/(home)/tag/(list)/components/Results/TagCard.tsx` | `import { TAG_PAGE } from '@/app/(auth)/constants'` | `import { TAG_PAGE } from '@/lib/constants'` |
| `app/(home)/transaction/(form)/components/BackCta.tsx` | `import { TRANSACTION_PAGE } from '@/app/(auth)/constants'` | `import { TRANSACTION_PAGE } from '@/lib/constants'` |
| `app/(home)/transaction/(results)/components/NewTxCta/NewTxCta.tsx` | `import { TRANSACTION_PAGE } from '@/app/(auth)/constants'` | `import { TRANSACTION_PAGE } from '@/lib/constants'` |
| `app/(home)/transaction/(results)/components/Results/TxCard.tsx` | `import { TRANSACTION_PAGE } from '@/app/(auth)/constants'` | `import { TRANSACTION_PAGE } from '@/lib/constants'` |
| `app/(home)/transaction/actions/actions.ts` | `import { TRANSACTION_PAGE } from '@/app/(auth)/constants'` | `import { TRANSACTION_PAGE } from '@/lib/constants'` |
| `app/(home)/tag/actions/actions.ts` | `import { TAG_PAGE } from '@/app/(auth)/constants'` | `import { TAG_PAGE } from '@/lib/constants'` |
| `app/(home)/transaction/actions/actions.ts` | `import { getAuthenticatedUserServer } from '@/app/(auth)/actions/authAction'` | `import { getAuthenticatedUserServer } from '@shareger/auth/server'` |
| `app/(home)/tag/actions/actions.ts` | `import { getAuthenticatedUserServer } from '@/app/(auth)/actions/authAction'` | `import { getAuthenticatedUserServer } from '@shareger/auth/server'` |

> Note: `app/(home)/components/Header/Header.tsx` keeps
> `import { Signout } from '@/app/(auth)/components'` unchanged (`Signout` still lives in
> the app). `import { getErrorMessage } from '@/lib/utils'`, `ActionResponse`, and other
> lines are unchanged.

---

## 8. Delete these files

Remove the following files (auth logic now lives in the package):

```
app/(auth)/index.ts
app/(auth)/types.ts
app/(auth)/constants.ts
app/(auth)/redirectPage.ts
app/(auth)/hooks/index.ts
app/(auth)/hooks/useRedirect.ts
app/(auth)/AuthContext/AuthContext.tsx
app/(auth)/AuthContext/types.ts
app/(auth)/actions/actions.ts
app/(auth)/actions/index.ts
app/(auth)/actions/authAction/authAction.ts
app/(auth)/actions/authAction/contants.ts
app/(auth)/actions/authAction/index.ts
app/(auth)/actions/authAction/types.ts
lib/firebase.ts
```

After deletion, ensure these directories are empty and remove them too:

```
app/(auth)/AuthContext/
app/(auth)/hooks/
app/(auth)/actions/
```

> `app/(auth)/components/` is **kept** (AuthForm, AuthFooter, AuthHeader, AuthFormLayout,
> Signout, and their `index.ts`/`types.ts`).

---

## 9. Install, lint, typecheck, build

Run in order (from repo root):

```bash
pnpm install
pnpm lint:fix
pnpm typecheck
pnpm build
```

- `pnpm install` creates the `node_modules/@shareger/auth` symlink and updates
  `pnpm-lock.yaml`.
- `pnpm lint:fix` auto-sorts imports (the `simple-import-sort` rule) and fixes trivial
  lint issues.
- `pnpm typecheck` must report zero errors.
- `pnpm build` must complete successfully.

---

## 10. Manual smoke test

1. `pnpm dev`, open the app.
2. Navigate to `/` → should redirect to `/signin` (server-side guard).
3. Sign in with valid credentials → redirected to `/` and header shows nav + Sign Out.
4. Sign out → redirected back to `/signin`.
5. Sign up → redirected to `/`.
6. Visit `/tag` and `/transaction`, create/read/delete one of each (verifies
   `getAuthenticatedUserServer` + Firestore still work).

---

## 11. Out of scope / known issues (do NOT fix in this task)

- **`.env.local` separator bug**: several `NEXT_PUBLIC_*` lines use `:` instead of `=`
  (e.g. `NEXT_PUBLIC_AUTH_DOMAIN: ...`). They are NOT loaded by Node. This pre-exists the
  refactor and affects Firebase client init. Verify/fix separators separately.
- **DAL imports app route types**: `lib/dal/*/types.ts` import `@/app/(home)/...` types.
  Separate layering issue, not addressed here (see `docs/auth-preexisting-issues-plan.md`).

> Note: the sign-up session bug is already fixed in §3.13/§5.3 above (sign-up creates the
> session cookie). It is NOT left as an out-of-scope issue.

---

## 12. Vercel deployment

**Yes, this workspace/monorepo approach works on Vercel.** Vercel natively supports
pnpm workspaces. What Vercel needs:

1. **Framework detection** — the Next.js app is at the **repo root**, so no "Root
   Directory" override is required. Vercel detects Next.js automatically.
2. **Package manager** — Vercel detects pnpm from `pnpm-lock.yaml`. Install command is
   `pnpm install` (auto). During install, `pnpm-workspace.yaml` is honored, so
   `@shareger/auth` is symlinked into `node_modules/@shareger/auth` exactly like locally.
3. **`workspace:*` protocol** — handled by pnpm on Vercel (no special config).
4. **`transpilePackages`** — honored by `next build` on Vercel. The package ships
   TypeScript source only (`exports` → `*.ts`), so Next transpiles it during build. No
   separate build step for the package.
5. **Node.js version** — set **Node.js 24.x** in Vercel (Project Settings → General →
   Node.js Version) to match `.nvmrc` / `engines`.
6. **Environment variables** — `.env.local` is **not** read by Vercel. Set these in the
   Vercel dashboard (Project Settings → Environment Variables), using the dashboard's key/
   value form (which always uses proper separation, so the `:` bug in `.env.local` does
   not apply here):
   - `NEXT_PUBLIC_API_KEY`, `NEXT_PUBLIC_AUTH_DOMAIN`, `NEXT_PUBLIC_PROJECT_ID`,
     `NEXT_PUBLIC_STORAGE_BUCKET`, `NEXT_PUBLIC_MESSAGING_SENDER_ID`,
     `NEXT_PUBLIC_APP_ID`, `NEXT_PUBLIC_MEASUREMENT_ID` (inlined into the client bundle at
     build time).
   - `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` (server-only).
     For `FIREBASE_PRIVATE_KEY`, paste the full value including the
     `-----BEGIN PRIVATE KEY-----` / `-----END PRIVATE KEY-----` markers with real
     newlines (the code already runs `.replace(/\\n/g, '\n')`, so it tolerates either
     escaped or literal newlines).
7. **Runtime** — Firebase Admin SDK runs on Vercel's Node.js runtime (serverless). Do
   **not** mark the app as Edge runtime (the project uses the default Node runtime, which
   is required for `firebase-admin`).
8. **CSP/security headers** — already defined in `next.config.ts` (includes the Firebase
   `connect-src` domains). No change needed; they apply identically on Vercel.

**Verification on Vercel**: deploy, then repeat the §10 smoke test against the production
URL.
```
