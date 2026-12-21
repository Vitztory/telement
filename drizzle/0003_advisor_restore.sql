CREATE TABLE "advisor_conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"participant_id" uuid NOT NULL,
	"session_id" uuid,
	"locale" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"turn_count" smallint DEFAULT 0 NOT NULL,
	"suggested_experiment_id" text,
	"prompt_version" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "advisor_conversations_status_check" CHECK ("advisor_conversations"."status" IN ('active', 'archived')),
	CONSTRAINT "advisor_conversations_locale_check" CHECK ("advisor_conversations"."locale" IN ('he', 'en')),
	CONSTRAINT "advisor_conversations_turns_check" CHECK ("advisor_conversations"."turn_count" BETWEEN 0 AND 6)
);
--> statement-breakpoint
CREATE TABLE "advisor_messages" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "advisor_messages_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"conversation_id" uuid NOT NULL,
	"participant_id" uuid NOT NULL,
	"role" text NOT NULL,
	"text" text NOT NULL,
	"experiment_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "advisor_messages_role_check" CHECK ("advisor_messages"."role" IN ('user', 'advisor')),
	CONSTRAINT "advisor_messages_text_check" CHECK (char_length("advisor_messages"."text") BETWEEN 1 AND 900)
);
--> statement-breakpoint
CREATE TABLE "device_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"participant_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "restore_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"participant_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "advisor_conversations" ADD CONSTRAINT "advisor_conversations_participant_id_participants_id_fk" FOREIGN KEY ("participant_id") REFERENCES "public"."participants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "advisor_conversations" ADD CONSTRAINT "advisor_conversations_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "advisor_messages" ADD CONSTRAINT "advisor_messages_conversation_id_advisor_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."advisor_conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "advisor_messages" ADD CONSTRAINT "advisor_messages_participant_id_participants_id_fk" FOREIGN KEY ("participant_id") REFERENCES "public"."participants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "device_tokens" ADD CONSTRAINT "device_tokens_participant_id_participants_id_fk" FOREIGN KEY ("participant_id") REFERENCES "public"."participants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "restore_tokens" ADD CONSTRAINT "restore_tokens_participant_id_participants_id_fk" FOREIGN KEY ("participant_id") REFERENCES "public"."participants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "advisor_conversations_participant_idx" ON "advisor_conversations" USING btree ("participant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "advisor_conversations_one_active_idx" ON "advisor_conversations" USING btree ("participant_id") WHERE "advisor_conversations"."status" = 'active';--> statement-breakpoint
CREATE INDEX "advisor_messages_conversation_idx" ON "advisor_messages" USING btree ("conversation_id");--> statement-breakpoint
CREATE INDEX "advisor_messages_participant_idx" ON "advisor_messages" USING btree ("participant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "device_tokens_token_hash_idx" ON "device_tokens" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "device_tokens_participant_idx" ON "device_tokens" USING btree ("participant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "restore_tokens_token_hash_idx" ON "restore_tokens" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "restore_tokens_participant_idx" ON "restore_tokens" USING btree ("participant_id");--> statement-breakpoint
-- Same protection as the other pilot tables: only the server (DATABASE_URL) reads and writes them, so row-level
-- security with no policies leaves Supabase's public API roles with no access at all.
ALTER TABLE "advisor_conversations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "advisor_messages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "device_tokens" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "restore_tokens" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DO $$
DECLARE r text; t text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      FOREACH t IN ARRAY ARRAY['advisor_conversations', 'advisor_messages', 'device_tokens', 'restore_tokens'] LOOP
        EXECUTE format('REVOKE ALL ON %I FROM %I', t, r);
      END LOOP;
    END IF;
  END LOOP;
END $$;
