import "server-only";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { pilotSchema } from "./schema";
import type { PilotDb } from "../store";

/**
 * Server-only Postgres connection (Supabase, EU region). Use the pooled connection string
 * (transaction mode, port 6543); prepared statements are off because the pooler doesn't keep them.
 */
export function createPostgresDb(url: string): PilotDb {
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
  // connect_timeout: give up on an unreachable database after 10 s (the default is 30 s, longer than a request may run).
  const client = postgres(url, { prepare: false, max: 5, idle_timeout: 20, connect_timeout: 10, ssl: local ? false : "require" });
  return drizzle(client, { schema: pilotSchema }) as unknown as PilotDb;
}
