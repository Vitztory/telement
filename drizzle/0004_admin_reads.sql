CREATE TABLE "admin_reads" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "admin_reads_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"action" text NOT NULL,
	"detail" text,
	"participant_id" uuid,
	"row_count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "admin_reads_action_check" CHECK ("admin_reads"."action" IN ('dashboard', 'participant', 'export')),
	CONSTRAINT "admin_reads_detail_check" CHECK ("admin_reads"."detail" IS NULL OR "admin_reads"."detail" ~ '^[a-z]{3,4}:[a-z]{1,12}$'),
	CONSTRAINT "admin_reads_rows_check" CHECK ("admin_reads"."row_count" >= 0)
);
--> statement-breakpoint
ALTER TABLE "admin_reads" ADD CONSTRAINT "admin_reads_participant_id_participants_id_fk" FOREIGN KEY ("participant_id") REFERENCES "public"."participants"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "admin_reads_at_idx" ON "admin_reads" USING btree ("at");--> statement-breakpoint
-- Same protection as the other pilot tables: server-only access, nothing for Supabase's public API roles.
ALTER TABLE "admin_reads" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON "admin_reads" FROM %I', r);
    END IF;
  END LOOP;
END $$;
