import {
  createCustomToken,
  verifyAuthenticationResponseFromBrowser,
} from '@shareger/auth/server'
import { NextResponse } from 'next/server'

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
    return NextResponse.json(
      { error: 'Authentication failed' },
      { status: 400 }
    )
  }
}
