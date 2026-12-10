import { AuthProvider } from '@shareger/auth/client'
import { getAuthenticatedUserServer } from '@shareger/auth/server'
import { DEFAULT_AUTH_PAGE } from '@shareger/auth/shared'
import { redirect } from 'next/navigation'

import { Header } from './components'

export default async function HomeLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  try {
    await getAuthenticatedUserServer()
  } catch {
    redirect(DEFAULT_AUTH_PAGE)
  }

  return (
    <>
      <Header />

      <main className="flex-1">
        <AuthProvider>{children}</AuthProvider>
      </main>
    </>
  )
}
