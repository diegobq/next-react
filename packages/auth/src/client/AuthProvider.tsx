'use client'

import { createContext, useContext, useEffect, useState } from 'react'

import { AuthenticatedUser } from '../shared/types'
import { fbOnAuthStateChanged, firebaseAuth } from './firebase'

interface AuthContextType {
  user: AuthenticatedUser | null
  loading: boolean
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthenticatedUser | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const unsubscribe = fbOnAuthStateChanged(firebaseAuth, (fbUser) => {
      setUser(
        fbUser ? { uid: fbUser.uid, email: fbUser.email ?? undefined } : null
      )
      setLoading(false)
    })

    return () => unsubscribe()
  }, [])

  return (
    <AuthContext.Provider value={{ user, loading }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useAuth must be used inside an AuthProvider')
  }
  return context
}
