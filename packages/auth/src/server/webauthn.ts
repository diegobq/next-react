import 'server-only'

import type {
  AuthenticationResponseJSON,
  RegistrationResponseJSON,
} from '@simplewebauthn/server'
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server'

const rpName = 'Shareger'
const rpID = process.env.NEXT_PUBLIC_HOSTNAME || 'localhost'
const origin = process.env.NEXT_PUBLIC_ORIGIN || 'http://localhost:3000'

export interface WebAuthnCredentialData {
  id: string
  publicKey: Uint8Array<ArrayBuffer>
  counter: number
  transports?: string[]
}

export interface WebAuthnCredentialDescriptor {
  id: string
  transports?: string[]
}

export const generateRegistrationOptionsForUser = ({
  uid,
  email,
  excludeCredentials = [],
}: {
  uid: string
  email?: string
  excludeCredentials?: WebAuthnCredentialDescriptor[]
}) =>
  generateRegistrationOptions({
    rpName,
    rpID,
    userID: new TextEncoder().encode(uid),
    userName: email ?? uid,
    userDisplayName: email ?? uid,
    attestationType: 'none',
    excludeCredentials: excludeCredentials.map((credential) => ({
      id: credential.id,
      transports: credential.transports,
    })),
    authenticatorSelection: {
      residentKey: 'required',
      userVerification: 'preferred',
    },
  })

export const verifyRegistrationResponseFromBrowser = ({
  response,
  expectedChallenge,
}: {
  response: unknown
  expectedChallenge: string
}) =>
  verifyRegistrationResponse({
    response: response as RegistrationResponseJSON,
    expectedChallenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
  })

export const generateAuthenticationOptionsForLogin = ({
  allowCredentials = [],
}: {
  allowCredentials?: WebAuthnCredentialDescriptor[]
} = {}) =>
  generateAuthenticationOptions({
    rpID,
    allowCredentials: allowCredentials.map((credential) => ({
      id: credential.id,
      transports: credential.transports,
    })),
    userVerification: 'preferred',
  })

export const verifyAuthenticationResponseFromBrowser = ({
  response,
  expectedChallenge,
  credential,
}: {
  response: unknown
  expectedChallenge: string
  credential: WebAuthnCredentialData
}) =>
  verifyAuthenticationResponse({
    response: response as AuthenticationResponseJSON,
    expectedChallenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
    credential: {
      id: credential.id,
      publicKey: credential.publicKey,
      counter: credential.counter,
      transports: credential.transports,
    },
  })
