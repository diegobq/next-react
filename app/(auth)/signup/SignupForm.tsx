'use client'

import { signUpWithEmailAndPassword } from '@shareger/auth/client'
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

export default function SignupForm() {
  const router = useRouter()

  const [state, formAction, isPending] = useActionState<
    ActionResponse,
    FormData
  >(async (_, formData: FormData) => {
    const email = formData.get('email') as string
    const password = formData.get('password') as string

    return signUpWithEmailAndPassword(email, password)
      .then(({ idToken }) => createSession(idToken))
      .then(({ success }) => {
        if (!success) {
          throw new Error('Signup failed')
        }

        toast.success('Account created successfully!')
        router.push(HOME_PAGE)
        return {
          success: true,
          message: 'Account created successfully!',
        }
      })
      .catch(() => {
        toast.error('Signup call failed. Try again.')
        return {
          success: false,
          message: 'Signup call failed. Try again.',
        }
      })
  }, initialState)

  return (
    <AuthForm
      action={formAction}
      state={state}
      isPending={isPending}
      ctaLabel="Sign up"
    />
  )
}
