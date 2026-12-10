'use client'

import {
  isUserDisabledError,
  signInWithEmailAndPassword,
} from '@shareger/auth/client'
import { getSafeRedirectPage, REDIRECT_PAGE } from '@shareger/auth/shared'
import { useRouter } from 'next/navigation'
import { useActionState } from 'react'
import toast from 'react-hot-toast'

import { createSession } from '@/app/(auth)/actions'
import { AuthForm } from '@/app/(auth)/components'
import { ActionResponse } from '@/app/types'
import { HOME_PAGE } from '@/lib/constants'

const initialState: ActionResponse = {
  success: false,
  message: '',
  errors: undefined,
}

export default function SigninForm() {
  const router = useRouter()

  const [state, formAction, isPending] = useActionState<
    ActionResponse,
    FormData
  >(async (_, formData: FormData) => {
    const email = formData.get('email') as string
    const password = formData.get('password') as string

    return signInWithEmailAndPassword(email, password)
      .then(({ idToken }) => createSession(idToken))
      .then(({ success }) => {
        if (!success) {
          throw new Error('Signin failed')
        }

        toast.success('Signed in successfully!')
        const urlParams = new URLSearchParams(window.location.search)
        const redirectPage = urlParams.get(REDIRECT_PAGE)

        const page = getSafeRedirectPage(redirectPage, HOME_PAGE)
        router.push(page)
        return {
          success: true,
          message: 'Signed in successfully!',
        }
      })
      .catch((error) => {
        const message = isUserDisabledError(error)
          ? 'Your account is disabled.'
          : 'Signin failed'

        toast.error(message)
        return {
          success: false,
          message,
        }
      })
  }, initialState)

  return (
    <AuthForm
      action={formAction}
      state={state}
      isPending={isPending}
      ctaLabel="Sign in"
    />
  )
}
