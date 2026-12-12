import {
  getAuthenticatedUserServer,
  verifyRegistrationResponseFromBrowser,
} from '@shareger/auth/server'
import { NextResponse } from 'next/server'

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
