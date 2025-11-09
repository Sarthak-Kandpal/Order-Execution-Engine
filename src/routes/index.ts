import { FastifyInstance, FastifyPluginOptions, FastifyRequest } from 'fastify';
import websocket from '@fastify/websocket';
import { WebSocket, RawData } from 'ws';
import { ZodError } from 'zod';
import { v4 as uuidv4 } from 'uuid';

import { orderQueue } from '../queue/index.js';
import {
  OrderSchema,
  OrderPayload,
  WebSocketUpdate,
} from '../types/index.js';
import { db } from '../db/client.js';
import { redisSubscriber } from '../services/redis.js';

export async function orderRoutes(
  fastify: FastifyInstance,
  options: FastifyPluginOptions
) {
  // Register websocket plugin
  fastify.register(websocket);

  // Use Fastify’s inferred websocket handler types (no custom SocketStream type)
  const wsHandler = (connection: any, req: FastifyRequest) => {
    let orderId: string | null = null;
    const userId = 'mock-user-id';

    const send = (payload: WebSocketUpdate) => {
      if (connection.socket.readyState === WebSocket.OPEN) {
        connection.socket.send(JSON.stringify(payload));
      } else {
        fastify.log.warn(`[WS ${orderId}] Socket not open.`);
      }
    };

    const onOrderMessage = async (message: RawData) => {
      try {
        if (!message || message.toString().trim() === '') {
          fastify.log.warn('Received empty message, ignoring.');
          connection.socket.once('message', onOrderMessage);
          return;
        }

        // 1️⃣ Validate payload
        let orderPayload: OrderPayload;
        try {
          const data = JSON.parse(message.toString());
          orderPayload = OrderSchema.parse(data);
        } catch (validationError) {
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
          connection.socket.close(1008, 'Invalid payload');
          return;
        }

        // 2️⃣ Create order in DB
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

        // 3️⃣ Subscribe to Redis channel
        const subscriber = redisSubscriber.duplicate();
        const channel = `order_status:${orderId}`;
        await subscriber.subscribe(channel);

        const messageHandler = (subChannel: string, message: string) => {
          if (subChannel === channel) {
            const update = JSON.parse(message) as WebSocketUpdate;
            send(update);

            if (
              update.type === 'orderStatusUpdate' &&
              (update.status === 'confirmed' || update.status === 'failed')
            ) {
              fastify.log.info(`[WS ${orderId}] Order complete, closing.`);
              subscriber.quit();
              connection.socket.close(1000, 'Order complete');
            }
          }
        };

        subscriber.on('message', messageHandler);

        connection.socket.on('close', async (code: number, reason: Buffer) => {
          fastify.log.info(
            `[WS ${orderId}] Client closed: ${code} ${reason.toString()}`
          );
          await subscriber.unsubscribe(channel);
          subscriber.removeListener('message', messageHandler);
          await subscriber.quit();
        });

        // 4️⃣ Add job to queue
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
      } catch (error) {
        fastify.log.error(error, `Error in onOrderMessage for ${orderId}`);
        send({
          type: 'error',
          orderId,
          message: 'Internal server error',
          details: error instanceof Error ? error.message : 'Unknown',
        });
        connection.socket.close(1011, 'Internal server error');
      }
    };

    connection.socket.once('message', onOrderMessage);
    connection.socket.on('error', (err: Error) =>
      fastify.log.error(err, 'WebSocket error')
    );

    send({ type: 'connected', orderId: null, message: 'Ready to receive order.' });
  };

  // ✅ Correct registration form — compatible with Fastify WebSocket
  fastify.get('/execute', { websocket: true }, wsHandler);
}
