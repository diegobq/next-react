import 'server-only'

import { firestore } from '@/lib/firebaseAdmin'

import { ResolvedWebAuthnCredential, WebAuthnCredentialRecord } from './types'

const collectionName = 'webauthn_credentials'

const toBuffer = (base64Url: string): Uint8Array<ArrayBuffer> =>
  new Uint8Array(Buffer.from(base64Url, 'base64url'))

export const saveCredential = async (
  record: WebAuthnCredentialRecord
): Promise<void> => {
  await firestore
    .collection(collectionName)
    .doc(record.credentialID)
    .set(record)
}

export const getCredentialById = async (
  credentialID: string
): Promise<ResolvedWebAuthnCredential | null> => {
  const doc = await firestore.collection(collectionName).doc(credentialID).get()

  if (!doc.exists) return null

  const data = doc.data() as WebAuthnCredentialRecord | undefined

  if (!data) return null

  return {
    credentialID: data.credentialID,
    uid: data.uid,
    publicKey: toBuffer(data.publicKey),
    counter: data.counter,
    transports: data.transports,
  }
}

export const listCredentialsByUid = async (
  uid: string
): Promise<WebAuthnCredentialRecord[]> => {
  const snapshot = await firestore
    .collection(collectionName)
    .where('uid', '==', uid)
    .get()

  return snapshot.docs.map((doc) => doc.data() as WebAuthnCredentialRecord)
}

export const deleteCredential = async (
  credentialID: string,
  uid: string
): Promise<boolean> => {
  const doc = await firestore.collection(collectionName).doc(credentialID).get()

  if (!doc.exists) return false

  const data = doc.data() as WebAuthnCredentialRecord | undefined

  if (!data || data.uid !== uid) return false

  await doc.ref.delete()

  return true
}

export const updateCredentialCounter = async (
  credentialID: string,
  counter: number
): Promise<void> => {
  await firestore
    .collection(collectionName)
    .doc(credentialID)
    .set({ counter }, { merge: true })
}
