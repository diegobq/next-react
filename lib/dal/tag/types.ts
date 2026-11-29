import 'server-only'

import {
  DocumentData,
  DocumentReference,
  Timestamp,
} from 'firebase-admin/firestore'

import { TagProps } from '@/app/(home)/tag/actions/types'

import { DBProps } from '../types'

export interface TagDBProps extends Omit<TagProps, 'id' | 'date'>, DBProps {
  date: Timestamp
  uid: DocumentReference<DocumentData>
}

export type SaveType = (
  data: TagProps,
  uid: string
) => Promise<TagProps | undefined>

export type GetTag = (id: string, uid: string) => Promise<TagProps | undefined>

export type DeleteTag = (
  id: string,
  uid: string
) => Promise<TagProps | undefined>

export type TransformType = (props: TagDBProps, id: string) => TagProps
