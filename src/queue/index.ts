import { Queue } from 'bullmq';
import { redisConnection } from '../services/redis.js';

// Create (or reuse) a Redis-backed BullMQ queue for order processing
export const orderQueue = new Queue('order-processing', {
  connection: redisConnection,
  defaultJobOptions: {
    removeOnComplete: true,  // automatically remove completed jobs
    removeOnFail: false,     // keep failed jobs for inspection (optional)
  },
});

// Optional: log queue initialization
console.log('[Queue] order-processing initialized with Redis connection');
