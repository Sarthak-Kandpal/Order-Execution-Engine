import Fastify from 'fastify';
import websocket from '@fastify/websocket';
import { orderRoutes } from './routes/orders.js';
import { redis, redisSubscriber } from './services/redis.js';
import { orderQueue } from './queue/index.js';
import 'dotenv/config';

const port = Number(process.env.PORT) || 3000;

const server = Fastify({
  logger: {
    transport: {
      target: 'pino-pretty',
    },
  },
});

// ✅ Register WebSocket plugin only once, globally
await server.register(websocket);

// ✅ Register all routes (don’t re-register websocket inside them)
await server.register(orderRoutes, {
  prefix: '/api/orders',
  redis,
  redisSubscriber,
  orderQueue,
});

// ✅ Health check endpoint
server.get('/health', async (req, reply) => {
  return { status: 'ok', timestamp: new Date().toISOString() };
});

// ✅ Start server safely
const start = async () => {
  try {
    await server.listen({ port, host: '0.0.0.0' });
    server.log.info(`🚀 Server listening on port ${port}`);
    server.log.info(
      `📦 Order queue: ${await orderQueue.getWaitingCount()} jobs waiting`,
    );
  } catch (err) {
    server.log.error(err);
    process.exit(1);
  }
};

start();
