export { firebaseAuthAdapter } from './adapter/firebase'
export type { AuthAdapter } from './adapter/types'
export {
  createSessionCookie,
  deleteSessionCookie,
  getAuthenticatedUserServer,
} from './session'
