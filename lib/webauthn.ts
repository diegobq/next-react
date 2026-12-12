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
