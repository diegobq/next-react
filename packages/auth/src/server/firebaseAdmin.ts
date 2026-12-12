import 'server-only'

import { cert, getApps, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'

const getFirebaseAdminConfig = () => ({
  credential: cert({
    projectId: process.env.FIREBASE_PROJECT_ID,
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
  }),
})

if (!getApps().length) {
  initializeApp(getFirebaseAdminConfig())
}

export const adminAuth = getAuth()

export const createCustomToken = (uid: string) =>
  adminAuth.createCustomToken(uid)
