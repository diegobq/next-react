import 'server-only'

import { cookies } from 'next/headers'

import {
  COOKIE_SESSION_NAME,
  EXPIRES_IN_MS,
  EXPIRES_IN_SECONDS,
} from '../shared/constants'
import { AuthenticatedUser, SessionCookieOptions } from '../shared/types'
import { firebaseAuthAdapter } from './adapter/firebase'
import { AuthAdapter } from './adapter/types'

const getSessionCookieOptions = (): SessionCookieOptions => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  sameSite: 'lax',
})

export async function createSessionCookie(
  idToken: string,
  adapter: AuthAdapter = firebaseAuthAdapter
): Promise<void> {
  await adapter.verifyIdToken(idToken)
  const value = await adapter.createSessionCookie(idToken, EXPIRES_IN_MS)

  const cookiesManager = await cookies()
  cookiesManager.set(COOKIE_SESSION_NAME, value, {
    maxAge: EXPIRES_IN_SECONDS,
    ...getSessionCookieOptions(),
  })
}

export async function deleteSessionCookie(): Promise<void> {
  const cookiesManager = await cookies()
  cookiesManager.delete({
    name: COOKIE_SESSION_NAME,
    ...getSessionCookieOptions(),
  })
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
