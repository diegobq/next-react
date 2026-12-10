'use client'

import { signOutUser, useRedirect } from '@shareger/auth/client'
import { useCallback } from 'react'

import { Button } from '@/app/components/ui'

import { removeSession } from '../actions'

export default function SignOutButton() {
  const redirect = useRedirect()

  const onClick = useCallback(async () => {
    await signOutUser()
    await removeSession()
    redirect()
  }, [redirect])

  return (
    <Button
      variant="secondary"
      onClick={onClick}
      className="flex items-center w-full px-2 py-2 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-md transition-colors"
    >
      <span>Sign Out</span>
    </Button>
  )
}
