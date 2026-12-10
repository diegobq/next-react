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
