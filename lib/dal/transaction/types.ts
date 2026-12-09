import 'server-only'

import {
  DocumentData,
  DocumentReference,
  Timestamp,
} from 'firebase-admin/firestore'

import { TransactionProps } from '@/lib/domain/transaction'

import { DBProps } from '../types'

export interface TransactionDBProps
  extends Omit<TransactionProps, 'id' | 'date'>, DBProps {
  date: Timestamp
  uid: DocumentReference<DocumentData>
}

export type SaveTxType = (
  tx: TransactionProps,
  uid: string
) => Promise<TransactionProps | undefined>

export type GetTransaction = (
  id: string,
  uid: string
) => Promise<TransactionProps | undefined>

export type SoftDeleteTx = (
  id: string,
  uid: string
) => Promise<TransactionProps | undefined>

export type GetAvailableTxs = ({
  uid,
}: {
  uid: string
}) => Promise<TransactionProps[]>

export type TransformTxType = (
  props: TransactionDBProps,
  id: string
) => TransactionProps
