'use client'

import { signInWithCustomToken } from '@shareger/auth/client'
import { getSafeRedirectPage, REDIRECT_PAGE } from '@shareger/auth/shared'
import {
  browserSupportsWebAuthn,
  startAuthentication,
} from '@simplewebauthn/browser'
import { useRouter } from 'next/navigation'
import { useState, useSyncExternalStore } from 'react'
import toast from 'react-hot-toast'

import { createSession } from '@/app/(auth)/actions'
import { Button } from '@/app/components/ui'
import { HOME_PAGE } from '@/lib/constants'

const emptySubscribe = () => () => {}

export default function PasskeySignin() {
  const router = useRouter()
  const [isPending, setIsPending] = useState(false)
  const isSupported = useSyncExternalStore(
    emptySubscribe,
    () => browserSupportsWebAuthn(),
    () => false
  )

  if (!isSupported) return null

  const onClick = async () => {
    setIsPending(true)

    try {
      const optionsRes = await fetch('/api/auth/webauthn/login/options')
      if (!optionsRes.ok) throw new Error('Failed to start authentication')
      const optionsJSON = await optionsRes.json()

      const assertion = await startAuthentication({ optionsJSON })

      const verifyRes = await fetch('/api/auth/webauthn/login/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(assertion),
      })
      const verifyJSON = await verifyRes.json()

      if (!verifyRes.ok || !verifyJSON.customToken) {
        throw new Error('Authentication failed')
      }

      const { idToken } = await signInWithCustomToken(verifyJSON.customToken)
      const { success } = await createSession(idToken)

      if (!success) throw new Error('Session creation failed')

      toast.success('Signed in successfully!')

      const urlParams = new URLSearchParams(window.location.search)
      const page = getSafeRedirectPage(urlParams.get(REDIRECT_PAGE), HOME_PAGE)
      router.push(page)
    } catch {
      toast.error('Passkey sign-in failed')
    } finally {
      setIsPending(false)
    }
  }

  return (
    <Button
      variant="primary"
      onClick={onClick}
      isLoading={isPending}
      className="w-full"
    >
      Sign in with a passkey
    </Button>
  )
}
