'use client'

import {
  browserSupportsWebAuthn,
  startRegistration,
} from '@simplewebauthn/browser'
import { useRouter } from 'next/navigation'
import { useState, useSyncExternalStore } from 'react'
import toast from 'react-hot-toast'

import { Button } from '@/app/components/ui'

const emptySubscribe = () => () => {}

interface PasskeyItem {
  credentialID: string
  deviceType: string
  transports?: string[]
  createdAt: number
}

export default function PasskeyManager({
  initial,
}: {
  initial: PasskeyItem[]
}) {
  const router = useRouter()
  const [passkeys, setPasskeys] = useState<PasskeyItem[]>(initial)
  const [isRegistering, setIsRegistering] = useState(false)
  const isSupported = useSyncExternalStore(
    emptySubscribe,
    () => browserSupportsWebAuthn(),
    () => false
  )

  if (!isSupported) {
    return (
      <p className="text-gray-500">This browser does not support passkeys.</p>
    )
  }

  const register = async () => {
    setIsRegistering(true)

    try {
      const optionsRes = await fetch('/api/auth/webauthn/register/options')
      if (!optionsRes.ok) throw new Error('Failed to start registration')
      const optionsJSON = await optionsRes.json()

      const attResp = await startRegistration({ optionsJSON })

      const verifyRes = await fetch('/api/auth/webauthn/register/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(attResp),
      })
      const verifyJSON = await verifyRes.json()

      if (!verifyRes.ok || !verifyJSON.verified) {
        throw new Error('Verification failed')
      }

      toast.success('Passkey added')
      router.refresh()
    } catch {
      toast.error('Could not add passkey')
    } finally {
      setIsRegistering(false)
    }
  }

  const remove = async (credentialID: string) => {
    const res = await fetch('/api/auth/webauthn/credential', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: credentialID }),
    })

    if (!res.ok) {
      toast.error('Could not remove passkey')
      return
    }

    toast.success('Passkey removed')
    setPasskeys((prev) => prev.filter((p) => p.credentialID !== credentialID))
  }

  return (
    <div className="space-y-6">
      <div>
        <Button variant="primary" onClick={register} isLoading={isRegistering}>
          Add a passkey
        </Button>
      </div>

      {passkeys.length === 0 ? (
        <p className="text-gray-500">No passkeys registered yet.</p>
      ) : (
        <ul className="space-y-2">
          {passkeys.map((passkey) => (
            <li
              key={passkey.credentialID}
              className="flex items-center justify-between rounded-lg border border-gray-200 dark:border-dark-border-subtle px-4 py-3"
            >
              <div>
                <p className="font-medium">
                  {passkey.deviceType === 'multiDevice'
                    ? 'Synced passkey'
                    : 'Device passkey'}
                </p>
                <p className="text-sm text-gray-500">
                  Added {new Date(passkey.createdAt).toLocaleDateString()}
                </p>
              </div>
              <Button
                variant="ghost"
                onClick={() => remove(passkey.credentialID)}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
