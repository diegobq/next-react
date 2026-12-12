export type WebAuthnDeviceType = 'singleDevice' | 'multiDevice'

export interface WebAuthnCredentialRecord {
  credentialID: string
  uid: string
  publicKey: string
  counter: number
  transports?: string[]
  deviceType: WebAuthnDeviceType
  backedUp: boolean
  createdAt: number
}

export interface ResolvedWebAuthnCredential {
  credentialID: string
  uid: string
  publicKey: Uint8Array<ArrayBuffer>
  counter: number
  transports?: string[]
}
