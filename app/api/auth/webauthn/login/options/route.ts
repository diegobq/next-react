import { generateAuthenticationOptionsForLogin } from '@shareger/auth/server'
import { NextResponse } from 'next/server'

import { setChallengeCookie } from '@/lib/webauthn'

export async function GET() {
  const options = await generateAuthenticationOptionsForLogin({
    allowCredentials: [],
  })

  await setChallengeCookie(options.challenge)

  return NextResponse.json(options)
}
