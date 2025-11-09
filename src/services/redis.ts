// ✅ Import ioredis correctly in NodeNext + TypeScript
import RedisPkg from 'ioredis';
import type { RedisOptions } from 'ioredis';
import 'dotenv/config';

// ✅ Extract the actual constructor safely
const Redis = (RedisPkg as any).default || RedisPkg;

// ✅ Define Redis configuration
const redisConfig: RedisOptions = {
  host: process.env.REDIS_HOST || '127.0.0.1',
  port: Number(process.env.REDIS_PORT) || 6379,
  maxRetriesPerRequest: null, // Required for BullMQ
};

// ✅ Instantiate Redis clients
export const redisConnection = new Redis(redisConfig);
export const redis = new Redis(redisConfig);
export const redisSubscriber = new Redis(redisConfig);

// ✅ Connection logs
redis.on('connect', () => console.log('Redis publisher connected.'));
redisSubscriber.on('connect', () =>
  console.log('Redis subscriber connected.')
);
redisConnection.on('connect', () =>
  console.log('Redis (BullMQ) connection ready.')
);

// ✅ Strongly typed error handling
redis.on('error', (err: Error) =>
  console.error('Redis publisher error:', err)
);
redisSubscriber.on('error', (err: Error) =>
  console.error('Redis subscriber error:', err)
);
redisConnection.on('error', (err: Error) =>
  console.error('Redis (BullMQ) connection error:', err)
);
