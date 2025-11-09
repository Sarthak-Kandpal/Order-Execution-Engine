// Note: Running this test file requires Jest setup (ts-jest).
// This is provided for completeness as requested.

import { MockDexRouter } from '../src/services/dexRouter';
import { OrderJobData, Quote } from '../src/types';

describe('MockDexRouter', () => {
  let router: MockDexRouter;

  beforeEach(() => {
    router = new MockDexRouter();
  });

  it('should be defined', () => {
    expect(router).toBeDefined();
  });

  it('should return a best quote', async () => {
    const quote = await router.getBestQuote('SOL', 'USDC', 1);

    expect(quote).toBeDefined();
    expect(quote.dex).toBeDefined();
    expect(quote.price).toBeGreaterThan(100); // Based on basePrice
    expect(quote.amountOut).toBeGreaterThan(0);
  });

  it('getBestQuote should select the higher amountOut', async () => {
    // Mock the private methods
    jest
      .spyOn(MockDexRouter.prototype as any, 'getRaydiumQuote')
      .mockResolvedValue({
        dex: 'raydium',
        price: 150,
        fee: 0.0025,
        amountOut: 149.625,
      });

    jest
      .spyOn(MockDexRouter.prototype as any, 'getMeteoraQuote')
      .mockResolvedValue({
        dex: 'meteora',
        price: 149,
        fee: 0.003,
        amountOut: 148.553,
      });

    const quote = await router.getBestQuote('SOL', 'USDC', 1);
    expect(quote.dex).toBe('raydium');
    expect(quote.amountOut).toBe(149.625);
  });

  it('executeSwap should return a mock hash and price', async () => {
    const quote: Quote = { dex: 'raydium', price: 150, fee: 0.0025, amountOut: 149.6 };
    
    // --- THIS IS THE FIX ---
    const order: OrderJobData = {
      orderId: 'test-id',
      userId: 'mock-user',
      tokenIn: 'SOL',
      tokenOut: 'USDC',
      amountIn: 1,
      type: 'market', // <-- This line was missing
    };
    // --- END OF FIX ---
    
    // Mock Math.random to prevent random failure
    const randomSpy = jest.spyOn(Math, 'random').mockReturnValue(0.5); // 0.5 > 0.1, so no failure

    const result = await router.executeSwap('raydium', order, quote);

    expect(result).toBeDefined();
    expect(result.txHash).toContain('mock_tx_raydium');
    expect(result.executedPrice).toBeLessThanOrEqual(150);

    randomSpy.mockRestore(); // Restore original Math.random
  });

  it('executeSwap should throw a mock error sometimes', async () => {
    const quote: Quote = { dex: 'raydium', price: 150, fee: 0.0025, amountOut: 149.6 };

    // --- THIS IS THE FIX ---
    const order: OrderJobData = {
      orderId: 'test-id',
      userId: 'mock-user',
      tokenIn: 'SOL',
      tokenOut: 'USDC',
      amountIn: 1,
      type: 'market', // <-- This line was missing
    };
    // --- END OF FIX ---

    // Force a failure
    const randomSpy = jest.spyOn(Math, 'random').mockReturnValue(0.05); // 0.05 < 0.1, so it fails

    await expect(router.executeSwap('raydium', order, quote)).rejects.toThrow(
      'Mock Execution Error: Slippage threshold exceeded',
    );

    randomSpy.mockRestore();
  });
});