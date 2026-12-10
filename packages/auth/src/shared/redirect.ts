export const encodeRedirectPage = (redirectPage: string) =>
  encodeURIComponent(redirectPage)

export const decodeRedirectPage = (encodedRedirectPage: string) =>
  decodeURIComponent(encodedRedirectPage)

export const getSafeRedirectPage = (
  encodedRedirectPage: string | null | undefined,
  fallback: string
): string => {
  if (!encodedRedirectPage) return fallback

  try {
    const page = decodeRedirectPage(encodedRedirectPage)
    const isInternalPath =
      page.startsWith('/') && !page.startsWith('//') && !page.includes('\\')

    return isInternalPath ? page : fallback
  } catch {
    return fallback
  }
}
