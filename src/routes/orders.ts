import { FastifyInstance, FastifyPluginOptions, FastifyRequest } from 'fastify';
import { WebSocket, RawData } from 'ws';
import { ZodError } from 'zod';
import { v4 as uuidv4 } from 'uuid';

import { orderQueue } from '../queue/index.js';
import { OrderSchema, OrderPayload, WebSocketUpdate } from '../types/index.js';
import { db } from '../db/client.js';
import { redisSubscriber } from '../services/redis.js';

/**
 * ✅ Type guard — narrows WebSocketUpdate type safely
 */
function isOrderStatusUpdate(
  u: WebSocketUpdate
): u is Extract<WebSocketUpdate, { type: 'orderStatusUpdate' }> {
  return u.type === 'orderStatusUpdate';
}

/**
 * ✅ Order Routes — Handles both HTTP and WebSocket order processing
 */
export async function orderRoutes(
  fastify: FastifyInstance,
  options: FastifyPluginOptions
) {
  /**
   * 🧩 WebSocket Handler — handles one client connection per order
   */
  const wsHandler = (connection: WebSocket, req: FastifyRequest) => {
    let orderId: string | null = null;
    const userId = 'mock-user-id';

    const send = (payload: WebSocketUpdate) => {
      try {
        if (connection.readyState === WebSocket.OPEN) {
          connection.send(JSON.stringify(payload));
        } else {
          fastify.log.warn(`[WS ${orderId}] Socket not open.`);
        }
      } catch (err: unknown) {
        fastify.log.error({ err }, 'Failed to send WS message');
      }
    };

    const onOrderMessage = async (message: RawData) => {
      try {
        if (!message || message.toString().trim() === '') {
          fastify.log.warn('Received empty message, ignoring.');
          connection.once('message', onOrderMessage);
          return;
        }

        // ✅ Step 1: Validate payload
        let orderPayload: OrderPayload;
        try {
          const data = JSON.parse(message.toString());
          orderPayload = OrderSchema.parse(data);
        } catch (validationError: unknown) {
          const details =
            validationError instanceof ZodError
              ? validationError.flatten().fieldErrors
              : (validationError as Error).message;

          send({
            type: 'error',
            orderId: null,
            message: 'Invalid order payload',
            details,
          });
          connection.close(1008, 'Invalid payload');
          return;
        }

        // ✅ Step 2: Create order record in DB
        orderId = uuidv4();
        await db.query(
          `INSERT INTO orders (id, user_id, token_in, token_out, amount_in, order_type, status, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, 'pending', NOW(), NOW())`,
          [
            orderId,
            userId,
            orderPayload.tokenIn,
            orderPayload.tokenOut,
            orderPayload.amountIn,
            orderPayload.type,
          ]
        );

        fastify.log.info(`[Order ${orderId}] Created in DB.`);

        // ✅ Step 3: Subscribe to Redis channel for this order
        const subscriber = redisSubscriber.duplicate();
        const channel = `order_status:${orderId}`;
        await subscriber.subscribe(channel);

        const messageHandler = (subChannel: string, messageStr: string) => {
          if (subChannel !== channel) return;

          try {
            const update = JSON.parse(messageStr) as WebSocketUpdate;
            send(update);

            if (isOrderStatusUpdate(update)) {
              const st = update.status;
              if (st === 'confirmed' || st === 'failed') {
                fastify.log.info(
                  `[WS ${orderId}] Order finished (${st}). Closing socket.`
                );
                subscriber.quit().catch((err: unknown) =>
                  fastify.log.warn({ err }, 'Failed to quit subscriber (probably already closed)')
                );
                connection.close(1000, 'Order complete');
              }
            }
          } catch (err: unknown) {
            fastify.log.error({ err }, 'Failed to parse Redis message');
          }
        };

        subscriber.on('message', messageHandler);

        // ✅ Safe cleanup on socket close
        connection.on('close', async (code: number, reason: Buffer) => {
          fastify.log.info(
            `[WS ${orderId}] Client closed: ${code} ${reason.toString()}`
          );
          try {
            if (subscriber.isOpen) {
              await subscriber.unsubscribe(channel).catch((err: unknown) => {
                fastify.log.warn(
                  { err },
                  'Redis unsubscribe failed (probably already unsubscribed)'
                );
              });
              subscriber.removeListener('message', messageHandler);
              await subscriber.quit().catch((err: unknown) => {
                fastify.log.warn(
                  { err },
                  'Redis quit failed (probably already closed)'
                );
              });
            }
          } catch (e: unknown) {
            fastify.log.error(
              { e },
              'Unexpected error cleaning up subscriber on socket close'
            );
          }
        });

        // ✅ Step 4: Add job to processing queue
        send({ type: 'orderCreated', orderId, message: 'Order queued.' });
        await orderQueue.add(
          'executeOrder',
          { orderId, userId, ...orderPayload },
          {
            jobId: orderId,
            attempts: 3,
            backoff: { type: 'exponential', delay: 1000 },
          }
        );

        fastify.log.info(`[Job ${orderId}] Added to queue.`);
      } catch (error: unknown) {
        fastify.log.error({ error }, `Error in onOrderMessage for ${orderId}`);
        send({
          type: 'error',
          orderId,
          message: 'Internal server error',
          details: error instanceof Error ? error.message : 'Unknown error',
        });
        connection.close(1011, 'Internal server error');
      }
    };

    // ✅ Listen for messages directly on connection
    connection.once('message', onOrderMessage);

    connection.on('error', (err: Error) =>
      fastify.log.error({ err }, 'WebSocket error')
    );

    // ✅ Send initial connection confirmation
    send({
      type: 'connected',
      orderId: null,
      message: 'Ready to receive order.',
    });
  };

  // ✅ WebSocket route — single registration
  fastify.get('/execute', { websocket: true } as any, wsHandler as any);
}
