Solana DEX Order Execution Engine (Mock)

This project implements a high-throughput, real-time order execution engine using a mock environment. It is built with Node.js, TypeScript, Fastify (for HTTP/WebSocket), BullMQ (for queuing), and PostgreSQL (for persistence).

The core function is to receive a market order, route it to the best simulated Decentralized Exchange (DEX) between Raydium and Meteora, and stream the order lifecycle status back to the client via a single WebSocket connection.

📐 Architecture Overview

The system is designed with microservice components to ensure scalability and reliability.

Client Connection: The client connects to the Fastify Server via WebSocket (ws://...).

Order Submission: The client sends the order details as a message over the established socket.

Persistence: The Fastify Server validates the order, inserts it into Postgres (with status: 'pending'), and adds a job to the BullMQ (Redis) queue.

Execution: A separate Worker process pulls the job, simulates the DEX routing and swap execution.

Real-time Update: The Worker publishes status updates to a unique Redis pub/sub channel. The Fastify Server (subscribed to that channel) immediately forwards these updates to the Client over the WebSocket.

⚙️ Core Requirements & Design Decisions

1. Order Type Chosen: Market Order

I chose the Market Order for implementation.

Reason: The Market Order provides the most immediate test case for the core requirements: DEX routing, queue concurrency, and WebSocket lifecycle streaming. This allows the focus to remain on infrastructure rather than complex trigger logic.

Extending to Other Order Types (Limit/Sniper)

The current architecture supports expansion to complex order types easily:

Limit Order: A separate Watcher Service would monitor market prices. When the observed price meets the pending limit price, the Watcher submits the order data to the same executeOrder queue for execution.

Sniper Order: A Blockchain Listener service would monitor the Solana network for trigger events (like new liquidity pools). Upon detection, the Listener submits the sniper order parameters to the executeOrder queue.

2. DEX Router Implementation

The MockDexRouter service simulates fetching quotes from two pools.

Routing Logic: The router compares quotes from the mock Raydium and Meteora endpoints. The decision is based on which DEX offers the highest amountOut (best execution for the user) after accounting for price and fee.

Concurrency: BullMQ handles up to 10 concurrent jobs with a rate limit of 100 orders per minute.

Retry Logic: Jobs are configured with 3 exponential backoff attempts. This ensures transient network failures are handled before marking an order as failed.

🚀 Setup and Running

Prerequisites

Node.js (v18+)

Docker Desktop (Must be running for database access)

1. Installation

# Clone the repository
git clone <your-repo-url>
cd order-execution-engine

# Install dependencies
npm install

# Create the environment file (uses defaults for Docker)
# On Windows: copy .env.example .env 
# On macOS/Linux: cp .env.example .env 
copy .env.example .env 


2. Start Services (Docker & DB)

You must ensure Docker Desktop is running before proceeding.

# Start Postgres (DB) and Redis (Queue/PubSub) containers
docker-compose up -d


Initialize Database Schema: This command creates the required orders table.

npm run db:init


(You should see: ✅ Database schema initialized successfully.)

3. Run Application Processes

You must open two separate terminal windows.

Terminal 1: Server (API/WS)

Terminal 2: Worker (Queue Processor)

npm run dev

npm run worker

Listens for connections and forwards status updates.

Pulls jobs, executes logic, and publishes status.

🧪 How to Test (Using Postman)

You must use a dedicated API client like Postman or Insomnia as the endpoint is a WebSocket.

Open Postman and create a New WebSocket Request.

Set the URL to:

ws://localhost:3000/api/orders/execute


Click "Connect".

Response: You will receive an immediate confirmation: {"type":"connected", "message": "Ready to receive order."}

Go to the "Message" tab, select JSON format, and paste the order payload:

{
  "tokenIn": "SOL",
  "tokenOut": "USDC",
  "amountIn": 1.5,
  "type": "market"
}


Click "Send".

Watch the output stream! You will see the full order lifecycle from orderCreated to confirmed.