import { Pool } from 'pg';
import 'dotenv/config';

// This is the SINGLE source of truth for your DB connection
export const db = new Pool({
  host: process.env.PG_HOST || 'localhost',
  port: Number(process.env.PG_PORT) || 5432,
  user: process.env.PG_USER || 'user', // Default from .env.example
  password: process.env.PG_PASSWORD || 'password', // Default from .env.example
  database: process.env.PG_DATABASE || 'orders_db',
});

db.on('error', (err) => {
  console.error('PostgreSQL client error', err);
});