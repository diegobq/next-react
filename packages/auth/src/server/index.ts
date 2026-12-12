export { firebaseAuthAdapter } from './adapter/firebase'
export type { AuthAdapter } from './adapter/types'
export { createCustomToken } from './firebaseAdmin'
export {
  createSessionCookie,
  deleteSessionCookie,
  getAuthenticatedUserServer,
} from './session'
export type { WebAuthnCredentialData } from './webauthn'
export {
  generateAuthenticationOptionsForLogin,
  generateRegistrationOptionsForUser,
  verifyAuthenticationResponseFromBrowser,
  verifyRegistrationResponseFromBrowser,
} from './webauthn'
