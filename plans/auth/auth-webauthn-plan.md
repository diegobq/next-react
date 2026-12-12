# WebAuthn / Passkey Implementation Plan

> Complete, self-contained implementation guide. Every file to create/edit is listed with
> its **exact full contents**. Follow the steps in order, copy the code exactly, then run the
> verification commands. This is written to be executable by a simple model with no prior
> context about this repo.

## 0. What we are building (read first)

Add **passwordless "sign in with a passkey"** using the Web Authentication (WebAuthn / FIDO2)
standard, integrated with the **existing** auth architecture (see `../../docs/architecture.md`):

- A logged-in user can **register a passkey** to their existing Firebase account.
- A visitor can **sign in with a passkey** (discoverable credential — no username needed).
- A passkey login ends by minting a **Firebase custom token**, exchanging it for an ID token,
  and reusing the existing `createSession()` flow so the session cookie (`__session`) is
  produced exactly as it is today.

**Chosen approach (already decided — do not change):**

- Library: `@simplewebauthn/server` (server crypto) + `@simplewebauthn/browser` (client), v14.x.
- Credential storage: Firestore, collection `webauthn_credentials`, owned by the app's DAL.
- Bridge to session: Firebase **custom token** → `signInWithCustomToken` (client) → ID token →
  existing `createSession` server action.
- Scope: **register to an existing account** only (no passkey-first signup in this task).

### Identity model

Passkeys authenticate the **same Firebase `uid`** as every other method (see
`../../docs/architecture.md#identity-model-single-uid-per-user-data`). A passkey is registered against the
signed-in account (`webauthn_credentials.uid`) and a passkey sign-in mints a custom token for that
same `uid`, producing the same `__session` cookie. It never creates a separate account, and all
data (transactions, tags) remains tenant-scoped to that `uid`.

### Key facts about the codebase (do not violate)

- There is **no `src/` directory**. Routes live under top-level `app/`. Route handlers go under
  `app/api/...`.
- Auth logic lives in the workspace package `packages/auth` (`@shareger/auth`). The app imports
  it only via `@shareger/auth/server`, `@shareger/auth/client`, `@shareger/auth/shared`.
- The app's data-access layer is `lib/dal/...` and is the only place that touches Firestore.
- `firebase` / `firebase-admin` are imported only inside `packages/auth` and
  `lib/firebaseAdmin.ts`. `@simplewebauthn/server` is imported only inside `packages/auth`;
  `@simplewebauthn/browser` is imported only inside client components.
- Code style: no semicolons, single quotes, 2-space indent. Run `pnpm lint:fix` to normalize
  import order (simple-import-sort) after editing.
- The server session helper `getAuthenticatedUserServer()` (from `@shareger/auth/server`)
  throws when there is no valid session — use it to guard the register endpoints.

---

## 1. Add dependencies

### 1.1 Root `package.json`

Add to `dependencies`:

```json
"@simplewebauthn/browser": "^14.2.0"
```

(The `dependencies` block already contains `@shareger/auth`, `firebase`, `firebase-admin`,
`next`, `react`, `react-dom`, `react-hot-toast`, `server-only`. Keep them, add the new entry.)

### 1.2 `packages/auth/package.json`

Add to `dependencies` (the block currently contains only `"server-only": "^0.0.1"`):

```json
"@simplewebauthn/server": "^14.2.0"
```

Final `dependencies` block of the package:

```json
"dependencies": {
  "@simplewebauthn/server": "^14.2.0",
  "server-only": "^0.0.1"
}
```

---

## 2. Package changes (`packages/auth`)

### 2.1 Edit `packages/auth/src/server/firebaseAdmin.ts` — add `createCustomToken`

Append one export to the end of the existing file (everything else stays the same):

```ts
export const createCustomToken = (uid: string) => adminAuth.createCustomToken(uid)
```

The file should now end with:

```ts
export const adminAuth = getAuth()
export const createCustomToken = (uid: string) => adminAuth.createCustomToken(uid)
```

### 2.2 Create `packages/auth/src/server/webauthn.ts` (NEW — full file)

```ts
import 'server-only'

import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server'
import type {
  AuthenticationResponseJSON,
  AuthenticatorTransportFuture,
  RegistrationResponseJSON,
} from '@simplewebauthn/server'

const rpName = 'Shareger'
const rpID = process.env.NEXT_PUBLIC_HOSTNAME || 'localhost'
const origin = process.env.NEXT_PUBLIC_ORIGIN || 'http://localhost:3000'

export interface WebAuthnCredentialData {
  id: string
  publicKey: Uint8Array
  counter: number
  transports?: string[]
}

export interface WebAuthnCredentialDescriptor {
  id: string
  transports?: string[]
}

const toAuthenticatorTransports = (
  transports?: string[]
): AuthenticatorTransportFuture[] | undefined =>
  transports as AuthenticatorTransportFuture[] | undefined

export const generateRegistrationOptionsForUser = ({
  uid,
  email,
  excludeCredentials = [],
}: {
  uid: string
  email?: string
  excludeCredentials?: WebAuthnCredentialDescriptor[]
}) =>
  generateRegistrationOptions({
    rpName,
    rpID,
    userID: new TextEncoder().encode(uid),
    userName: email ?? uid,
    userDisplayName: email ?? uid,
    attestationType: 'none',
    excludeCredentials: excludeCredentials.map((credential) => ({
      id: credential.id,
      transports: toAuthenticatorTransports(credential.transports),
    })),
    authenticatorSelection: {
      residentKey: 'required',
      userVerification: 'preferred',
    },
  })

export const verifyRegistrationResponseFromBrowser = ({
  response,
  expectedChallenge,
}: {
  response: unknown
  expectedChallenge: string
}) =>
  verifyRegistrationResponse({
    response: response as RegistrationResponseJSON,
    expectedChallenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
  })

export const generateAuthenticationOptionsForLogin = ({
  allowCredentials = [],
}: {
  allowCredentials?: WebAuthnCredentialDescriptor[]
} = {}) =>
  generateAuthenticationOptions({
    rpID,
    allowCredentials: allowCredentials.map((credential) => ({
      id: credential.id,
      transports: toAuthenticatorTransports(credential.transports),
    })),
    userVerification: 'preferred',
  })

export const verifyAuthenticationResponseFromBrowser = ({
  response,
  expectedChallenge,
  credential,
}: {
  response: unknown
  expectedChallenge: string
  credential: WebAuthnCredentialData
}) =>
  verifyAuthenticationResponse({
    response: response as AuthenticationResponseJSON,
    expectedChallenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
    credential: {
      id: credential.id,
      publicKey: credential.publicKey,
      counter: credential.counter,
      transports: toAuthenticatorTransports(credential.transports),
    },
  })
```

### 2.3 Edit `packages/auth/src/server/index.ts` — re-export the new APIs

Replace the file with:

```ts
export {
  createSessionCookie,
  deleteSessionCookie,
  getAuthenticatedUserServer,
} from './session'

export { firebaseAuthAdapter } from './adapter/firebase'
export type { AuthAdapter } from './adapter/types'

export { createCustomToken } from './firebaseAdmin'

export {
  generateAuthenticationOptionsForLogin,
  generateRegistrationOptionsForUser,
  verifyAuthenticationResponseFromBrowser,
  verifyRegistrationResponseFromBrowser,
} from './webauthn'
export type { WebAuthnCredentialData } from './webauthn'
```

### 2.4 Edit `packages/auth/src/client/firebase.ts` — add `signInWithCustomToken`

Add `signInWithCustomToken as fbSignInWithCustomToken` to the existing `firebase/auth` import:

```ts
import {
  createUserWithEmailAndPassword as fbCreateUser,
  getAuth,
  onAuthStateChanged as fbOnAuthStateChanged,
  signInWithEmailAndPassword as fbSignIn,
  signInWithCustomToken as fbSignInWithCustomToken,
  signOut as fbSignOut,
} from 'firebase/auth'
```

Then add this function (place it right after `signUpWithEmailAndPassword`):

```ts
export async function signInWithCustomToken(
  customToken: string
): Promise<{ uid: string; email?: string; idToken: string }> {
  const { user } = await fbSignInWithCustomToken(firebaseAuth, customToken)
  const idToken = await user.getIdToken()
  return { uid: user.uid, email: user.email ?? undefined, idToken }
}
```

### 2.5 Edit `packages/auth/src/client/index.ts` — export `signInWithCustomToken`

Replace the file with:

```ts
export { AuthProvider, useAuth } from './AuthProvider'
export { useRedirect } from './useRedirect'
export {
  isUserDisabledError,
  signInWithCustomToken,
  signInWithEmailAndPassword,
  signOutUser,
  signUpWithEmailAndPassword,
} from './firebase'
```

---

## 3. App: data-access layer (`lib/dal`)

### 3.1 Create `lib/dal/webauthn/types.ts` (NEW — full file)

```ts
export type WebAuthnDeviceType = 'singleDevice' | 'multiDevice'

export interface WebAuthnCredentialRecord {
  credentialID: string
  uid: string
  publicKey: string
  counter: number
  transports?: string[]
  deviceType: WebAuthnDeviceType
  backedUp: boolean
  createdAt: number
}

export interface ResolvedWebAuthnCredential {
  credentialID: string
  uid: string
  publicKey: Uint8Array
  counter: number
  transports?: string[]
}
```

### 3.2 Create `lib/dal/webauthn/webauthn.ts` (NEW — full file)

```ts
import 'server-only'

import { firestore } from '@/lib/firebaseAdmin'

import {
  ResolvedWebAuthnCredential,
  WebAuthnCredentialRecord,
} from './types'

const collectionName = 'webauthn_credentials'

const toBuffer = (base64Url: string): Uint8Array =>
  new Uint8Array(Buffer.from(base64Url, 'base64url'))

const toBase64Url = (bytes: Uint8Array): string =>
  Buffer.from(bytes).toString('base64url')

export const saveCredential = async (
  record: WebAuthnCredentialRecord
): Promise<void> => {
  await firestore.collection(collectionName).doc(record.credentialID).set(record)
}

export const getCredentialById = async (
  credentialID: string
): Promise<ResolvedWebAuthnCredential | null> => {
  const doc = await firestore.collection(collectionName).doc(credentialID).get()

  if (!doc.exists) return null

  const data = doc.data() as WebAuthnCredentialRecord | undefined

  if (!data) return null

  return {
    credentialID: data.credentialID,
    uid: data.uid,
    publicKey: toBuffer(data.publicKey),
    counter: data.counter,
    transports: data.transports,
  }
}

export const listCredentialsByUid = async (
  uid: string
): Promise<WebAuthnCredentialRecord[]> => {
  const snapshot = await firestore
    .collection(collectionName)
    .where('uid', '==', uid)
    .get()

  return snapshot.docs.map((doc) => doc.data() as WebAuthnCredentialRecord)
}

export const deleteCredential = async (
  credentialID: string,
  uid: string
): Promise<boolean> => {
  const doc = await firestore.collection(collectionName).doc(credentialID).get()

  if (!doc.exists) return false

  const data = doc.data() as WebAuthnCredentialRecord | undefined

  if (!data || data.uid !== uid) return false

  await doc.ref.delete()

  return true
}

export const updateCredentialCounter = async (
  credentialID: string,
  counter: number
): Promise<void> => {
  await firestore
    .collection(collectionName)
    .doc(credentialID)
    .set({ counter }, { merge: true })
}
```

### 3.3 Create `lib/dal/webauthn/index.ts` (NEW — full file)

```ts
export {
  deleteCredential,
  getCredentialById,
  listCredentialsByUid,
  saveCredential,
  updateCredentialCounter,
} from './webauthn'
export type {
  ResolvedWebAuthnCredential,
  WebAuthnCredentialRecord,
  WebAuthnDeviceType,
} from './types'
```

---

## 4. App: challenge cookie helper

### 4.1 Create `lib/webauthn.ts` (NEW — full file)

```ts
import 'server-only'

import { cookies } from 'next/headers'

const WEB_AUTHN_CHALLENGE_COOKIE = '__webauthn_challenge'

export async function setChallengeCookie(challenge: string): Promise<void> {
  const cookieStore = await cookies()
  cookieStore.set(WEB_AUTHN_CHALLENGE_COOKIE, challenge, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 5 * 60,
  })
}

export async function getChallengeCookie(): Promise<string | null> {
  const cookieStore = await cookies()
  return cookieStore.get(WEB_AUTHN_CHALLENGE_COOKIE)?.value ?? null
}

export async function clearChallengeCookie(): Promise<void> {
  const cookieStore = await cookies()
  cookieStore.delete(WEB_AUTHN_CHALLENGE_COOKIE)
}
```

---

## 5. App: route handlers (`app/api`)

### 5.1 Create `app/api/auth/webauthn/register/options/route.ts` (NEW — full file)

```ts
import { NextResponse } from 'next/server'

import {
  generateRegistrationOptionsForUser,
  getAuthenticatedUserServer,
} from '@shareger/auth/server'
import { listCredentialsByUid } from '@/lib/dal/webauthn'
import { setChallengeCookie } from '@/lib/webauthn'

export async function GET() {
  try {
    const { uid, email } = await getAuthenticatedUserServer()

    const existing = await listCredentialsByUid(uid)

    const options = await generateRegistrationOptionsForUser({
      uid,
      email,
      excludeCredentials: existing.map((credential) => ({
        id: credential.credentialID,
        transports: credential.transports,
      })),
    })

    await setChallengeCookie(options.challenge)

    return NextResponse.json(options)
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
}
```

### 5.2 Create `app/api/auth/webauthn/register/verify/route.ts` (NEW — full file)

```ts
import { NextResponse } from 'next/server'

import {
  getAuthenticatedUserServer,
  verifyRegistrationResponseFromBrowser,
} from '@shareger/auth/server'
import { saveCredential } from '@/lib/dal/webauthn'
import { clearChallengeCookie, getChallengeCookie } from '@/lib/webauthn'

export async function POST(request: Request) {
  try {
    const { uid } = await getAuthenticatedUserServer()

    const expectedChallenge = await getChallengeCookie()

    if (!expectedChallenge) {
      return NextResponse.json({ error: 'Missing challenge' }, { status: 400 })
    }

    const body = await request.json()

    const verification = await verifyRegistrationResponseFromBrowser({
      response: body,
      expectedChallenge,
    })

    await clearChallengeCookie()

    if (!verification.verified || !verification.registrationInfo) {
      return NextResponse.json({ verified: false }, { status: 400 })
    }

    const { credential, credentialDeviceType, credentialBackedUp } =
      verification.registrationInfo

    await saveCredential({
      credentialID: credential.id,
      uid,
      publicKey: Buffer.from(credential.publicKey).toString('base64url'),
      counter: credential.counter,
      transports: credential.transports,
      deviceType: credentialDeviceType,
      backedUp: credentialBackedUp,
      createdAt: Date.now(),
    })

    return NextResponse.json({ verified: true })
  } catch (error) {
    console.error(
      'WebAuthn register verify error:',
      error instanceof Error ? error.message : error
    )
    return NextResponse.json({ error: 'Registration failed' }, { status: 400 })
  }
}
```

### 5.3 Create `app/api/auth/webauthn/login/options/route.ts` (NEW — full file)

```ts
import { NextResponse } from 'next/server'

import { generateAuthenticationOptionsForLogin } from '@shareger/auth/server'
import { setChallengeCookie } from '@/lib/webauthn'

export async function GET() {
  const options = await generateAuthenticationOptionsForLogin({
    allowCredentials: [],
  })

  await setChallengeCookie(options.challenge)

  return NextResponse.json(options)
}
```

### 5.4 Create `app/api/auth/webauthn/login/verify/route.ts` (NEW — full file)

```ts
import { NextResponse } from 'next/server'

import {
  createCustomToken,
  verifyAuthenticationResponseFromBrowser,
} from '@shareger/auth/server'
import { getCredentialById, updateCredentialCounter } from '@/lib/dal/webauthn'
import { clearChallengeCookie, getChallengeCookie } from '@/lib/webauthn'

export async function POST(request: Request) {
  try {
    const expectedChallenge = await getChallengeCookie()

    if (!expectedChallenge) {
      return NextResponse.json({ error: 'Missing challenge' }, { status: 400 })
    }

    const body = await request.json()
    const credentialID = body.id as string

    const record = await getCredentialById(credentialID)

    if (!record) {
      return NextResponse.json({ error: 'Unknown credential' }, { status: 400 })
    }

    const verification = await verifyAuthenticationResponseFromBrowser({
      response: body,
      expectedChallenge,
      credential: {
        id: record.credentialID,
        publicKey: record.publicKey,
        counter: record.counter,
        transports: record.transports,
      },
    })

    await clearChallengeCookie()

    if (!verification.verified || !verification.authenticationInfo) {
      return NextResponse.json({ verified: false }, { status: 400 })
    }

    await updateCredentialCounter(
      record.credentialID,
      verification.authenticationInfo.newCounter
    )

    const customToken = await createCustomToken(record.uid)

    return NextResponse.json({ verified: true, customToken })
  } catch (error) {
    console.error(
      'WebAuthn login verify error:',
      error instanceof Error ? error.message : error
    )
    return NextResponse.json({ error: 'Authentication failed' }, { status: 400 })
  }
}
```

### 5.5 Create `app/api/auth/webauthn/credential/route.ts` (NEW — full file)

```ts
import { NextResponse } from 'next/server'

import { getAuthenticatedUserServer } from '@shareger/auth/server'
import { deleteCredential } from '@/lib/dal/webauthn'

export async function DELETE(request: Request) {
  try {
    const { uid } = await getAuthenticatedUserServer()

    const body = await request.json()
    const id = body.id as string

    if (!id || typeof id !== 'string') {
      return NextResponse.json({ error: 'Invalid credential id' }, { status: 400 })
    }

    const ok = await deleteCredential(id, uid)

    if (!ok) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 })
    }

    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
}
```

---

## 6. App: constants

### 6.1 Edit `lib/constants.ts` — add `PASSKEYS_PAGE`

Replace the file with:

```ts
export const APP_NAME = 'Shareger'
export const HOME_PAGE = '/'
export const TRANSACTION_PAGE = '/transaction'
export const TAG_PAGE = '/tag'
export const PASSKEYS_PAGE = '/passkeys'
```

---

## 7. App: sign-in with passkey (client)

### 7.1 Create `app/(auth)/signin/PasskeySignin.tsx` (NEW — full file)

```tsx
'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import toast from 'react-hot-toast'
import { browserSupportsWebAuthn, startAuthentication } from '@simplewebauthn/browser'

import { createSession } from '@/app/(auth)/actions'
import { Button } from '@/app/components/ui'
import { signInWithCustomToken } from '@shareger/auth/client'
import { getSafeRedirectPage, REDIRECT_PAGE } from '@shareger/auth/shared'
import { HOME_PAGE } from '@/lib/constants'

export default function PasskeySignin() {
  const router = useRouter()
  const [isPending, setIsPending] = useState(false)

  if (!browserSupportsWebAuthn()) return null

  const onClick = async () => {
    setIsPending(true)

    try {
      const optionsRes = await fetch('/api/auth/webauthn/login/options')
      if (!optionsRes.ok) throw new Error('Failed to start authentication')
      const optionsJSON = await optionsRes.json()

      const assertion = await startAuthentication({ optionsJSON })

      const verifyRes = await fetch('/api/auth/webauthn/login/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(assertion),
      })
      const verifyJSON = await verifyRes.json()

      if (!verifyRes.ok || !verifyJSON.customToken) {
        throw new Error('Authentication failed')
      }

      const { idToken } = await signInWithCustomToken(verifyJSON.customToken)
      const { success } = await createSession(idToken)

      if (!success) throw new Error('Session creation failed')

      toast.success('Signed in successfully!')

      const urlParams = new URLSearchParams(window.location.search)
      const page = getSafeRedirectPage(urlParams.get(REDIRECT_PAGE), HOME_PAGE)
      router.push(page)
    } catch (error) {
      toast.error('Passkey sign-in failed')
    } finally {
      setIsPending(false)
    }
  }

  return (
    <Button
      variant="primary"
      onClick={onClick}
      isLoading={isPending}
      className="w-full"
    >
      Sign in with a passkey
    </Button>
  )
}
```

### 7.2 Edit `app/(auth)/signin/page.tsx` — render the passkey button

Replace the file with:

```tsx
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
    </>
  )
}
```

---

## 8. App: passkey management page (register / list / remove)

### 8.1 Create `app/(home)/passkeys/PasskeyManager.tsx` (NEW — full file)

```tsx
'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import toast from 'react-hot-toast'
import { browserSupportsWebAuthn, startRegistration } from '@simplewebauthn/browser'

import { Button } from '@/app/components/ui'

interface PasskeyItem {
  credentialID: string
  deviceType: string
  transports?: string[]
  createdAt: number
}

export default function PasskeyManager({ initial }: { initial: PasskeyItem[] }) {
  const router = useRouter()
  const [passkeys, setPasskeys] = useState<PasskeyItem[]>(initial)
  const [isRegistering, setIsRegistering] = useState(false)

  if (!browserSupportsWebAuthn()) {
    return <p className="text-gray-500">This browser does not support passkeys.</p>
  }

  const register = async () => {
    setIsRegistering(true)

    try {
      const optionsRes = await fetch('/api/auth/webauthn/register/options')
      if (!optionsRes.ok) throw new Error('Failed to start registration')
      const optionsJSON = await optionsRes.json()

      const attResp = await startRegistration({ optionsJSON })

      const verifyRes = await fetch('/api/auth/webauthn/register/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(attResp),
      })
      const verifyJSON = await verifyRes.json()

      if (!verifyRes.ok || !verifyJSON.verified) {
        throw new Error('Verification failed')
      }

      toast.success('Passkey added')
      router.refresh()
    } catch {
      toast.error('Could not add passkey')
    } finally {
      setIsRegistering(false)
    }
  }

  const remove = async (credentialID: string) => {
    const res = await fetch('/api/auth/webauthn/credential', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: credentialID }),
    })

    if (!res.ok) {
      toast.error('Could not remove passkey')
      return
    }

    toast.success('Passkey removed')
    setPasskeys((prev) => prev.filter((p) => p.credentialID !== credentialID))
  }

  return (
    <div className="space-y-6">
      <div>
        <Button variant="primary" onClick={register} isLoading={isRegistering}>
          Add a passkey
        </Button>
      </div>

      {passkeys.length === 0 ? (
        <p className="text-gray-500">No passkeys registered yet.</p>
      ) : (
        <ul className="space-y-2">
          {passkeys.map((passkey) => (
            <li
              key={passkey.credentialID}
              className="flex items-center justify-between rounded-lg border border-gray-200 dark:border-dark-border-subtle px-4 py-3"
            >
              <div>
                <p className="font-medium">
                  {passkey.deviceType === 'multiDevice'
                    ? 'Synced passkey'
                    : 'Device passkey'}
                </p>
                <p className="text-sm text-gray-500">
                  Added {new Date(passkey.createdAt).toLocaleDateString()}
                </p>
              </div>
              <Button
                variant="ghost"
                onClick={() => remove(passkey.credentialID)}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
```

### 8.2 Create `app/(home)/passkeys/page.tsx` (NEW — full file)

```tsx
import { getAuthenticatedUserServer } from '@shareger/auth/server'
import { listCredentialsByUid } from '@/lib/dal/webauthn'

import PasskeyManager from './PasskeyManager'

export default async function PasskeysPage() {
  const { uid } = await getAuthenticatedUserServer()

  const credentials = await listCredentialsByUid(uid)

  const initial = credentials.map((credential) => ({
    credentialID: credential.credentialID,
    deviceType: credential.deviceType,
    transports: credential.transports,
    createdAt: credential.createdAt,
  }))

  return (
    <div className="p-8 max-w-md mx-auto">
      <h1 className="text-2xl font-bold mb-6">Passkeys</h1>
      <PasskeyManager initial={initial} />
    </div>
  )
}
```

### 8.3 Edit `app/(home)/components/Header/NavLinks.tsx` — add a "Passkeys" link

Replace the file with:

```tsx
import { PASSKEYS_PAGE, TAG_PAGE, TRANSACTION_PAGE } from '@/lib/constants'
import { Link } from '@/app/components/ui'

import { NavLinksProps } from './types'

const navLinks = [
  { href: TAG_PAGE, label: 'Tags' },
  { href: TRANSACTION_PAGE, label: 'Transactions' },
  { href: PASSKEYS_PAGE, label: 'Passkeys' },
]

export default function NavLinks(props: NavLinksProps) {
  const { onClick } = props

  return navLinks.map((link) => (
    <Link
      key={link.href}
      href={link.href}
      variant="ghost"
      className="block rounded-md px-3 py-2 text-base font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 hover:text-green-600 dark:hover:text-green-400"
      onClick={onClick}
    >
      {link.label}
    </Link>
  ))
}
```

---

## 9. Environment variables

WebAuthn requires the Relying Party ID (`rpID`) and `origin` to match the serving host.

- `NEXT_PUBLIC_HOSTNAME` — used as `rpID` (bare host, no scheme/port). Already `localhost` locally.
- `NEXT_PUBLIC_ORIGIN` — used as `origin` (full origin). Already `http://localhost:3000` locally.

No changes needed for local dev. For production (Vercel), set in the dashboard:

- `NEXT_PUBLIC_HOSTNAME` = your production domain, e.g. `shareger.example.com`
- `NEXT_PUBLIC_ORIGIN` = `https://shareger.example.com`

WebAuthn requires a secure context: HTTPS in production, or `localhost` in development.

---

## 10. Install, lint, typecheck, build

Run in order from the repo root:

```bash
pnpm install
pnpm lint:fix
pnpm typecheck
pnpm build
```

- `pnpm install` installs `@simplewebauthn/server` and `@simplewebauthn/browser`.
- `pnpm lint:fix` normalizes import order (simple-import-sort) and fixes trivial lint issues.
- `pnpm typecheck` must report **zero** errors. If `@simplewebauthn`'s exact type names differ,
  `tsc` will surface them — trust the installed package's `.d.ts` and adjust only type names.
- `pnpm build` must complete successfully.

---

## 11. Manual smoke test

1. `pnpm dev`, open `http://localhost:3000`.
2. Sign in with an existing email/password account.
3. In the header, click **Passkeys** → click **Add a passkey** → complete the OS prompt
   (Touch ID / Windows Hello / security key).
4. The passkey should appear in the list. Refresh the page — it should still be listed.
5. Sign out.
6. On `/signin`, click **Sign in with a passkey** → select the passkey → you should be signed
   in and redirected to `/`.
7. Verify `/tag` and `/transaction` still load (session + Firestore unchanged).
8. On the **Passkeys** page, click **Remove** on a passkey → confirm it disappears, then
   sign out and confirm passkey sign-in for that credential now fails.
9. In a browser without WebAuthn (or via devtools), the passkey sign-in button should be hidden
   (`browserSupportsWebAuthn()` returns false).

---

## 12. Security & correctness notes

- The challenge is stored in an httpOnly, sameSite=lax cookie (`__webauthn_challenge`) and is
  cleared after each verification. It is **never** read client-side. `@simplewebauthn/server`
  compares `expectedChallenge` against the authenticator response, providing replay protection.
- The signature counter is persisted and updated after every login
  (`updateCredentialCounter`), which lets `@simplewebauthn/server` detect cloned authenticators.
- Every credential is scoped to a `uid`; read/write/delete paths verify the `uid` matches the
  authenticated user (registration/delete) or the credential owner (login).
- Registration is **guarded** by `getAuthenticatedUserServer()` — only a signed-in user can add
  a passkey.
- `attestationType: 'none'` is used, meaning any authenticator is accepted and no device
  attestation (device make/model) is verified. This is the recommended simple configuration.
- The unauthenticated `/login/verify` endpoint is **not rate-limited** in this task (see §14).
  Acceptable for v1: passkey assertions cannot be guessed (the private key never leaves the
  authenticator), so the residual risk is DoS/abuse, not credential compromise.

---

## 13. Troubleshooting

- **`extractStrings is not a function`** (cbor-x during build): add
  `CBOR_NATIVE_ACCELERATION_DISABLED=true` to `.env.local` and rebuild.
- **Chrome `NotAllowedError` after scanning a QR code during registration**: ensure
  `userDisplayName` equals `userName` (already done in §2.2) to avoid the empty-displayName
  Chrome bug.
- **`rpID` mismatch / registration fails**: ensure `NEXT_PUBLIC_HOSTNAME` equals the page's
  hostname and `NEXT_PUBLIC_ORIGIN` equals the page's exact origin (scheme + host + port).

---

## 14. Out of scope (do NOT implement in this task)

- Passkey-first signup (creating a new account with only a passkey).
- Cross-device/roaming support beyond what the browser provides by default.
- WebAuthn "Signal API" (current-user-details / all-accepted-credentials) — optional future
  polish, not required for correct operation.
- Conditional UI / browser-autofill passkey prompt on the signin page.
- Rate-limiting the unauthenticated `/api/auth/webauthn/login/verify` endpoint. Deferred
  because passkey assertions cannot be brute-forced; revisit if DoS/abuse becomes a concern.
