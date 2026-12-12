import {
  generateRegistrationOptionsForUser,
  getAuthenticatedUserServer,
} from '@shareger/auth/server'
import { NextResponse } from 'next/server'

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
