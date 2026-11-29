import { z } from 'zod'

export const TagSchema = z
  .object({
    id: z.string().optional(),
    title: z.string(),
    total: z.coerce.number().finite().int().min(1),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  })
  .strict()
