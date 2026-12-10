-- Defence in depth for Supabase: the app talks to Postgres only from the server (DATABASE_URL).
-- Row-level security with no policies means Supabase's public API roles (anon, authenticated)
-- can read or write nothing, even if a key were ever exposed.
ALTER TABLE "participants" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "sessions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "journey_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "experiments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "deletions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON "participants", "sessions", "journey_events", "experiments", "deletions" FROM %I', r);
    END IF;
  END LOOP;
END $$;
