import { Worker, Job } from 'bullmq';
import { redisConnection, redis } from '../services/redis.js';
import { db } from '../db/client.js';
import { MockDexRouter } from '../services/dexRouter.js';
import { OrderJobData, OrderStatus, WebSocketUpdate } from '../types/index.js';
 // Correctly import OrderJobData

const queueName = 'order-processing';

const dexRouter = new MockDexRouter();

/**
 * Publishes a status update to the order-specific Redis channel.
 */
const publishStatus = async (
  orderId: string,
  update: { status: OrderStatus; message?: string; txHash?: string; executedPrice?: number; bestQuoteDex?: string; details?: string }
) => {
  const channel = `order_status:${orderId}`;
  const message: WebSocketUpdate = {
    type: 'orderStatusUpdate',
    orderId,
    ...update, // Merge fields like status, message, txHash, etc.
  };

  console.log(`[Worker ${orderId}] Publishing status: ${update.status}`);
  await redis.publish(channel, JSON.stringify(message));
};


/**
 * Updates the order status in the PostgreSQL database.
 */
const updateDbStatus = async (
  orderId: string,
  status: OrderStatus,
  data: Record<string, any> = {}
) => {
  const fields = ['status = $2', 'updated_at = NOW()'];
  const values: any[] = [orderId, status];

  if (data.bestQuoteDex) {
    fields.push('best_quote_dex = $3');
    values.push(data.bestQuoteDex);
  }
  if (data.txHash) {
    fields.push('tx_hash = $' + (values.length + 1));
    values.push(data.txHash);
  }
  if (data.executedPrice) {
    fields.push('executed_price = $' + (values.length + 1));
    values.push(data.executedPrice);
  }
  if (data.errorMessage) {
    fields.push('error_message = $' + (values.length + 1));
    values.push(data.errorMessage);
  }

  const query = `UPDATE orders SET ${fields.join(', ')} WHERE id = $1`;
  await db.query(query, values);
};

/**
 * The main job processing function.
 * This simulates the entire order execution lifecycle.
 */
// --- THIS IS THE FIX ---
// Changed from Job<Order> to Job<OrderJobData>
const processOrder = async (job: Job<OrderJobData>) => {
  const order = job.data; // 'order' is now correctly typed as OrderJobData
  const { orderId, tokenIn, tokenOut, amountIn } = order;

  console.log(`[Worker ${orderId}] Processing order...`);

  try {
    // 1. PENDING (Status was set by route handler, just publish)
    await publishStatus(orderId, { status: 'pending' });

    // 2. ROUTING
    await updateDbStatus(orderId, 'routing');
    await publishStatus(orderId, { status: 'routing' });

    const quote = await dexRouter.getBestQuote(tokenIn, tokenOut, amountIn);
    console.log(
      `[Worker ${orderId}] Best quote from ${quote.dex} at price ${quote.price}`
    );

    // 3. BUILDING
    await updateDbStatus(orderId, 'building', { bestQuoteDex: quote.dex });
    await publishStatus(orderId, {
      status: 'building',
      message: `Found best quote at ${quote.dex}`,
      bestQuoteDex: quote.dex,
    });
    await dexRouter.simulateBuildTx(); // Simulate build delay

    // 4. SUBMITTED
    await updateDbStatus(orderId, 'submitted');
    await publishStatus(orderId, { status: 'submitted' });

    // This call is now valid because 'order' is OrderJobData
    const executionResult = await dexRouter.executeSwap(quote.dex, order, quote);
    console.log(
      `[Worker ${orderId}] Swap executed. Tx: ${executionResult.txHash}`
    );

    // 5. CONFIRMED
    await updateDbStatus(orderId, 'confirmed', {
      txHash: executionResult.txHash,
      executedPrice: executionResult.executedPrice,
    });
    await publishStatus(orderId, {
      status: 'confirmed',
      txHash: executionResult.txHash,
      executedPrice: executionResult.executedPrice,
    });

    console.log(`[Worker ${orderId}] Order completed successfully.`);
    return executionResult;
  } catch (error: any) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error(
      `[Worker ${orderId}] Order failed on attempt ${job.attemptsMade}: ${errorMessage}`
    );

    // 6. FAILED - Update DB only on final failure
    if (job.attemptsMade >= (job.opts.attempts || 3)) {
      console.error(`[Worker ${orderId}] Job failed permanently. Storing error.`);
      await updateDbStatus(orderId, 'failed', { errorMessage });
      await publishStatus(orderId, {
        status: 'failed',
        message: 'Order execution failed',
        details: errorMessage,
      });
    }

    // Re-throw error to trigger BullMQ retry
    throw new Error(errorMessage);
  }
};

// --- Worker Initialization ---
const worker = new Worker(queueName, processOrder, {
  connection: redisConnection,
  concurrency: 10,
  limiter: {
    max: 100,
    duration: 60000,
  },
});

worker.on('ready', () => {
  console.log('Order worker is ready and listening for jobs...');
});

worker.on('failed', (job, err) => {
  if (job) {
    console.error(
      `[Worker ${job.id}] Job failed after all retries: ${err.message}`
    );
  } else {
    console.error(`Worker failed with error: ${err.message}`);
  }
});