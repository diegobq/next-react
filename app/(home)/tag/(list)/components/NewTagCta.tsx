'use client'

import { Link } from '@/app/components/ui'
import { TAG_PAGE } from '@/lib/constants'

export default function NewTagCta() {
  return (
    <Link href={`${TAG_PAGE}/new`} variant="primary">
      New Tag
    </Link>
  )
}
