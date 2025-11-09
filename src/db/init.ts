import 'dotenv/config';
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
// --- THIS IS THE FIX ---
// Import the shared db client, don't create a new one!
import { db } from './client.js';
// --- END OF FIX ---

// Recreate __dirname and __filename in ESM
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const initDb = async () => {
  console.log('Connecting to PostgreSQL to initialize schema...');
  // Use the imported 'db' client
  const client = await db.connect();

  try {
    // Use ESM-safe __dirname
    const schemaPath = path.join(__dirname, 'schema.sql');
    const schemaSql = fs.readFileSync(schemaPath, 'utf-8');

    await client.query(schemaSql);
    console.log('✅ Database schema initialized successfully.');
  } catch (err) {
    console.error('❌ Failed to initialize database schema:', err);
  } finally {
    client.release();
    await db.end(); // Close the pool
    console.log('🛑 PostgreSQL connection closed.');
  }
};

initDb();