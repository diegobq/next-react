'use client'

import { getApp, getApps, initializeApp } from 'firebase/app'
import {
  createUserWithEmailAndPassword as fbCreateUser,
  getAuth,
  onAuthStateChanged as fbOnAuthStateChanged,
  signInWithCustomToken as fbSignInWithCustomToken,
  signInWithEmailAndPassword as fbSignIn,
  signOut as fbSignOut,
} from 'firebase/auth'

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_APP_ID,
  measurementId: process.env.NEXT_PUBLIC_MEASUREMENT_ID,
}

const app = !getApps().length ? initializeApp(firebaseConfig) : getApp()
export const firebaseAuth = getAuth(app)

export async function signInWithEmailAndPassword(
  email: string,
  password: string
): Promise<{ uid: string; email?: string; idToken: string }> {
  const { user } = await fbSignIn(firebaseAuth, email, password)
  const idToken = await user.getIdToken()
  return { uid: user.uid, email: user.email ?? undefined, idToken }
}

export async function signUpWithEmailAndPassword(
  email: string,
  password: string
): Promise<{ uid: string; email?: string; idToken: string }> {
  const { user } = await fbCreateUser(firebaseAuth, email, password)
  const idToken = await user.getIdToken()
  return { uid: user.uid, email: user.email ?? undefined, idToken }
}

export async function signOutUser(): Promise<void> {
  await fbSignOut(firebaseAuth)
}

export async function signInWithCustomToken(
  customToken: string
): Promise<{ uid: string; email?: string; idToken: string }> {
  const { user } = await fbSignInWithCustomToken(firebaseAuth, customToken)
  const idToken = await user.getIdToken()
  return { uid: user.uid, email: user.email ?? undefined, idToken }
}

export const isUserDisabledError = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  (error as { code?: unknown }).code === 'auth/user-disabled'

export { fbOnAuthStateChanged }
