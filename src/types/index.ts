import { z } from 'zod';

// ✅ 1. Order schema validation
export const OrderSchema = z.object({
  tokenIn: z.string().min(1, 'tokenIn is required'),
  tokenOut: z.string().min(1, 'tokenOut is required'),
  amountIn: z.number().positive('amountIn must be positive'),
  type: z.literal('market', {
    errorMap: () => ({ message: "Order type must be 'market'" }),
  }),
});

// ✅ 2. Type inference for incoming order payload
export type OrderPayload = z.infer<typeof OrderSchema>;

// ✅ 3. Enum-like order statuses
export type OrderStatus =
  | 'pending'
  | 'routing'
  | 'building'
  | 'submitted'
  | 'confirmed'
  | 'failed';

// ✅ 4. DB order model
export interface Order extends OrderPayload {
  id: string;
  status: OrderStatus;
  userId: string;
  txHash?: string;
  executedPrice?: number;
  errorMessage?: string;
  bestQuoteDex?: string;
  createdAt: Date;
  updatedAt: Date;
}

// ✅ 5. WebSocket message typing (more robust)
export type WebSocketUpdate =
  | {
      type: 'connected';
      orderId?: null;
      message: string;
    }
  | {
      type: 'orderCreated';
      orderId: string;
      message?: string;
    }
  | {
      type: 'orderStatusUpdate';
      orderId: string;
      status: OrderStatus;
      txHash?: string;
      executedPrice?: number;
      bestQuoteDex?: string;
    }
  | {
      type: 'error';
      orderId?: string | null;
      message: string;
      details?: any;
    };

// ✅ 6. Job data sent to BullMQ queue
export type OrderJobData = OrderPayload & {
  orderId: string;
  userId: string;
};

// ✅ 7. Quote structure from a DEX
export interface Quote {
  dex: 'raydium' | 'meteora';
  price: number;
  fee: number;
  amountOut: number;
}
