import { AuthenticatedUser } from '../../shared/types'

export interface AuthAdapter {
  verifyIdToken(idToken: string): Promise<{ uid: string }>
  createSessionCookie(idToken: string, expiresInMs: number): Promise<string>
  verifySessionCookie(sessionCookie: string): Promise<AuthenticatedUser>
}
