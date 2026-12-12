import { getAuthenticatedUserServer } from '@shareger/auth/server'

import { listCredentialsByUid } from '@/lib/dal/webauthn'

import PasskeyManager from './PasskeyManager'

export default async function PasskeysPage() {
  const { uid } = await getAuthenticatedUserServer()

  const credentials = await listCredentialsByUid(uid)

  const initial = credentials.map((credential) => ({
    credentialID: credential.credentialID,
    deviceType: credential.deviceType,
    transports: credential.transports,
    createdAt: credential.createdAt,
  }))

  return (
    <div className="p-8 max-w-md mx-auto">
      <h1 className="text-2xl font-bold mb-6">Passkeys</h1>
      <PasskeyManager initial={initial} />
    </div>
  )
}
