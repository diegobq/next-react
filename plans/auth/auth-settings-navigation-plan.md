# Authentication Settings Navigation Plan

> Proposal for grouping all authentication-management pages under a single **Settings** hub
> instead of scattering them in the main navigation.

## 0. Problem

Today `app/(home)/components/Header/NavLinks.tsx` lists feature links directly in the main menu:

```
Tags · Transactions · Passkeys
```

As more authentication-management pages are added (change password, linked OAuth providers,
active sessions, account deletion, …), putting each one in the top-level nav does not scale and
mixes "app features" (Tags/Transactions) with "account administration".

## 1. Proposed design: a Settings hub

Keep the main nav for **app features**, and add a single **Settings** entry that opens a hub page
listing every authentication/account management action.

```
Main nav:        Tags · Transactions · Settings

Settings hub (/settings):
  ├─ Password   (/settings/password)   → change password
  ├─ Passkeys   (/settings/passkeys)   → manage passkeys (moved from /passkeys)
  └─ (future)   Linked accounts, Active sessions, Delete account, …
```

Rationale:

- **One entry point** for all "admin" menus — no nav sprawl.
- **Scalable** — new auth-management pages are added under `/settings/*` without touching the main
  nav.
- **Clear separation** — app data (Tags, Transactions) vs account management (Settings).
- **Preserves the existing passkeys UX** — the page is just relocated under the hub.

## 2. Route structure

Move the existing passkeys route into a `settings` folder:

```
app/(home)/
  settings/
    page.tsx                 # hub (server component) — lists sections
    password/
      page.tsx               # change password (see auth-change-password-plan.md)
      PasswordForm.tsx
    passkeys/                # moved from app/(home)/passkeys/
      page.tsx
      PasskeyManager.tsx
```

All routes remain inside `(home)`, so `app/(home)/layout.tsx` still guards them with
`getAuthenticatedUserServer()`.

## 3. Constants

### 3.1 Edit `lib/constants.ts`

```ts
export const APP_NAME = 'Shareger'
export const HOME_PAGE = '/'
export const TRANSACTION_PAGE = '/transaction'
export const TAG_PAGE = '/tag'
export const SETTINGS_PAGE = '/settings'
export const CHANGE_PASSWORD_PAGE = '/settings/password'
export const PASSKEYS_PAGE = '/settings/passkeys'
```

`PASSKEYS_PAGE` changes from `/passkeys` to `/settings/passkeys`.

## 4. Move the passkeys route

```bash
git mv "app/(home)/passkeys" "app/(home)/settings/passkeys"
```

No change to `PasskeyManager.tsx` or `passkeys/page.tsx` internals — only the path changes.

## 5. Main nav

### 5.1 Edit `app/(home)/components/Header/NavLinks.tsx`

```tsx
import { Link } from '@/app/components/ui'
import { SETTINGS_PAGE, TAG_PAGE, TRANSACTION_PAGE } from '@/lib/constants'

import { NavLinksProps } from './types'

const navLinks = [
  { href: TAG_PAGE, label: 'Tags' },
  { href: TRANSACTION_PAGE, label: 'Transactions' },
  { href: SETTINGS_PAGE, label: 'Settings' },
]

export default function NavLinks(props: NavLinksProps) {
  const { onClick } = props

  return navLinks.map((link) => (
    <Link
      key={link.href}
      href={link.href}
      variant="ghost"
      className="block rounded-md px-3 py-2 text-base font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 hover:text-green-600 dark:hover:text-green-400"
      onClick={onClick}
    >
      {link.label}
    </Link>
  ))
}
```

## 6. Settings hub page

### 6.1 Create `app/(home)/settings/page.tsx` (NEW — full file)

```tsx
import { Link } from '@/app/components/ui'
import { CHANGE_PASSWORD_PAGE, PASSKEYS_PAGE } from '@/lib/constants'

const sections = [
  {
    href: PASSKEYS_PAGE,
    title: 'Passkeys',
    description: 'Manage your passwordless sign-in devices.',
  },
  {
    href: CHANGE_PASSWORD_PAGE,
    title: 'Password',
    description: 'Change the password for your account.',
  },
]

export default function SettingsPage() {
  return (
    <div className="p-8 max-w-md mx-auto">
      <h1 className="text-2xl font-bold mb-6">Settings</h1>
      <ul className="space-y-3">
        {sections.map((section) => (
          <li key={section.href}>
            <Link
              href={section.href}
              variant="ghost"
              className="flex w-full flex-col items-start rounded-lg border border-gray-200 dark:border-dark-border-subtle px-4 py-3 hover:bg-gray-50 dark:hover:bg-gray-800"
            >
              <span className="font-medium">{section.title}</span>
              <span className="text-sm text-gray-500">{section.description}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
```

## 7. Back-links (optional polish)

Each settings sub-page can link back to the hub with a small header link, e.g. on
`/settings/passkeys` and `/settings/password`:

```tsx
<Link href={SETTINGS_PAGE} variant="ghost" className="text-sm">
  ← Settings
</Link>
```

## 8. Future extension

The hub is the single place to add future authentication-management pages:

- **Linked accounts** — `/settings/providers` (OAuth linking, see `auth-oauth-plan.md`).
- **Active sessions** — `/settings/sessions` (list + revoke).
- **Email change / verification** — `/settings/email`.
- **Delete account** — `/settings/account`.

Each is a new `sections` entry + a route under `app/(home)/settings/*`; the main nav never changes.

## 9. Verification

```bash
pnpm lint:fix
pnpm typecheck
pnpm build
```

Then smoke-test: `/settings` lists both sections; `/settings/passkeys` and `/settings/password`
render; the main nav shows `Tags · Transactions · Settings` (no standalone Passkeys link).
