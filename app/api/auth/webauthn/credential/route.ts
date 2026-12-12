import { getAuthenticatedUserServer } from '@shareger/auth/server'
import { NextResponse } from 'next/server'

import { deleteCredential } from '@/lib/dal/webauthn'

export async function DELETE(request: Request) {
  try {
    const { uid } = await getAuthenticatedUserServer()

    const body = await request.json()
    const id = body.id as string

    if (!id || typeof id !== 'string') {
      return NextResponse.json(
        { error: 'Invalid credential id' },
        { status: 400 }
      )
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
