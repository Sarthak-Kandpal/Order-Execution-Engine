import { OrderJobData, Quote } from '../types/index.js';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class MockDexRouter {
  // Base price for SOL in USDC for simulation
  private basePrice = 150.0;

  private async getRaydiumQuote(
    tokenIn: string,
    tokenOut: string,
    amount: number
  ): Promise<Quote> {
    await sleep(200 + Math.random() * 300); // Simulate network delay
    // Simulate Raydium having a slightly better price but higher fee
    const price = this.basePrice * (0.99 + Math.random() * 0.02); // 0.99 - 1.01
    const fee = 0.0025;
    
    // --- THIS IS THE FIX ---
    const amountOut = amount * price * (1 - fee);
    return {
      dex: 'raydium',
      price: price,
      fee: fee,
      amountOut: amountOut, // Return the calculated amountOut
    };
    // -----------------------
  }

  private async getMeteoraQuote(
    tokenIn: string,
    tokenOut: string,
    amount: number
  ): Promise<Quote> {
    await sleep(200 + Math.random() * 300); // Simulate network delay
    // Simulate Meteora having a slightly worse price but lower fee
    const price = this.basePrice * (0.98 + Math.random() * 0.03); // 0.98 - 1.01
    const fee = 0.002;

    // --- THIS IS THE FIX ---
    const amountOut = amount * price * (1 - fee);
    return {
      dex: 'meteora',
      price: price,
      fee: fee,
      amountOut: amountOut, // Return the calculated amountOut
    };
    // -----------------------
  }

  async getBestQuote(
    tokenIn: string,
    tokenOut: string,
    amount: number
  ): Promise<Quote> {
    const [raydiumQuote, meteoraQuote] = await Promise.all([
      this.getRaydiumQuote(tokenIn, tokenOut, amount),
      this.getMeteoraQuote(tokenIn, tokenOut, amount),
    ]);

    // Best quote = highest amountOut (net of fees)
    if (raydiumQuote.amountOut >= meteoraQuote.amountOut) {
      return raydiumQuote;
    } else {
      return meteoraQuote;
    }
  }

  async simulateBuildTx() {
    // Simulate 0.5-1s transaction building time
    await sleep(500 + Math.random() * 500);
  }

  async executeSwap(
    dex: 'raydium' | 'meteora',
    order: OrderJobData,
    quote: Quote
  ) {
    // Simulate 2-3 second execution
    await sleep(2000 + Math.random() * 1000);

    // Simulate small slippage from quote
    const executedPrice = quote.price * (1 - Math.random() * 0.005); // 0-0.5% slippage
    const mockTxHash = `mock_tx_${dex}_${Date.now()}_${Math.random()
      .toString(36)
      .substring(2, 10)}`;

    // Simulate a random failure (e.g., 10% chance)
    if (Math.random() < 0.1) {
      throw new Error('Mock Execution Error: Slippage threshold exceeded');
    }

    return {
      txHash: mockTxHash,
      executedPrice: parseFloat(executedPrice.toFixed(4)),
    };
  }
}