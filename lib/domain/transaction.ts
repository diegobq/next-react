export type TypeTransaction = 'buy' | 'sell'

export type StatusType = 'created' | 'pending' | 'deleted'

export interface TransactionProps {
  id?: string
  type: TypeTransaction
  status: StatusType
  period: number
  month: number
  date: string
  quantity: number
  price: number
}
