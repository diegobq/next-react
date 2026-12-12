export type {
  ResolvedWebAuthnCredential,
  WebAuthnCredentialRecord,
  WebAuthnDeviceType,
} from './types'
export {
  deleteCredential,
  getCredentialById,
  listCredentialsByUid,
  saveCredential,
  updateCredentialCounter,
} from './webauthn'
