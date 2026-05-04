import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@shared/schema";

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is required. Point this to your Supabase Postgres connection string.");
}

// Supabase pooler requires SSL. Enable whenever URL points to Supabase
// regardless of sslmode query param value (no-verify / require / etc.)
const isSupabase = databaseUrl.includes("supabase.com");
const pool = new Pool({
  connectionString: databaseUrl,
  ssl: (isSupabase || databaseUrl.includes("sslmode=require"))
    ? { rejectUnauthorized: false }
    : undefined,
});

export const db = drizzle(pool, { schema });
