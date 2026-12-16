CREATE TABLE "pilot_feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"session_id" uuid,
	"participant_id" uuid,
	"locale" text DEFAULT 'he' NOT NULL,
	"clarity_rating" text,
	"what_worked" text,
	"what_missed" text,
	"one_change" text,
	"free_note" text,
	CONSTRAINT "pilot_feedback_rating_check" CHECK ("pilot_feedback"."clarity_rating" IS NULL OR "pilot_feedback"."clarity_rating" IN ('spotOn', 'close', 'notMe')),
	CONSTRAINT "pilot_feedback_locale_check" CHECK ("pilot_feedback"."locale" IN ('he', 'en')),
	CONSTRAINT "pilot_feedback_lengths_check" CHECK (coalesce(char_length("pilot_feedback"."what_worked"), 0) <= 2000 AND coalesce(char_length("pilot_feedback"."what_missed"), 0) <= 2000 AND coalesce(char_length("pilot_feedback"."one_change"), 0) <= 2000 AND coalesce(char_length("pilot_feedback"."free_note"), 0) <= 2000),
	CONSTRAINT "pilot_feedback_not_empty_check" CHECK ("pilot_feedback"."clarity_rating" IS NOT NULL OR "pilot_feedback"."what_worked" IS NOT NULL OR "pilot_feedback"."what_missed" IS NOT NULL OR "pilot_feedback"."one_change" IS NOT NULL OR "pilot_feedback"."free_note" IS NOT NULL)
);
--> statement-breakpoint
ALTER TABLE "pilot_feedback" ADD CONSTRAINT "pilot_feedback_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pilot_feedback" ADD CONSTRAINT "pilot_feedback_participant_id_participants_id_fk" FOREIGN KEY ("participant_id") REFERENCES "public"."participants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pilot_feedback_created_at_idx" ON "pilot_feedback" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "pilot_feedback_participant_idx" ON "pilot_feedback" USING btree ("participant_id");--> statement-breakpoint
-- Same protection as the other pilot tables: the app writes and reads only from the server (DATABASE_URL),
-- so row-level security with no policies leaves Supabase's public API roles with no access at all.
ALTER TABLE "pilot_feedback" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON "pilot_feedback" FROM %I', r);
    END IF;
  END LOOP;
END $$;
