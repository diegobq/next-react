export interface AuthenticatedUser {
  uid: string
  email?: string
}

export interface SessionCookieOptions {
  httpOnly: boolean
  secure: boolean
  path: string
  sameSite: 'lax' | 'strict' | 'none'
}
