'use server'

import { createSessionCookie, deleteSessionCookie } from '@shareger/auth/server'

import { ActionResponse } from '@/app/types'

export async function createSession(idToken: string): Promise<ActionResponse> {
  try {
    await createSessionCookie(idToken)
    return { success: true, message: 'Session creation succeeded' }
  } catch (error) {
    console.error(
      'Create Session Cookie:',
      error instanceof Error ? error.message : error
    )
    return { success: false, message: 'Session creation failed' }
  }
}

export async function removeSession(): Promise<void> {
  await deleteSessionCookie()
}
