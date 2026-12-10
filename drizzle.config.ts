import { defineConfig } from "drizzle-kit";

/** `npx drizzle-kit generate` writes SQL migrations to ./drizzle; `npx drizzle-kit migrate` applies them (needs DATABASE_URL). */
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/services/pilot/server/db/schema.ts",
  out: "./drizzle",
  dbCredentials: { url: process.env.DATABASE_URL ?? "" },
});
