CREATE TABLE "advisor_conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"participant_id" uuid NOT NULL,
	"locale" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	"user_turns" smallint DEFAULT 0 NOT NULL,
	CONSTRAINT "advisor_conversations_locale_check" CHECK ("advisor_conversations"."locale" IN ('he', 'en')),
	CONSTRAINT "advisor_conversations_turns_check" CHECK ("advisor_conversations"."user_turns" >= 0)
);
--> statement-breakpoint
CREATE TABLE "advisor_messages" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "advisor_messages_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"conversation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"role" text NOT NULL,
	"text" text NOT NULL,
	"suggested_experiment_id" text,
	CONSTRAINT "advisor_messages_role_check" CHECK ("advisor_messages"."role" IN ('user', 'advisor')),
	CONSTRAINT "advisor_messages_text_check" CHECK (char_length("advisor_messages"."text") BETWEEN 1 AND 2000),
	CONSTRAINT "advisor_messages_suggestion_check" CHECK ("advisor_messages"."suggested_experiment_id" IS NULL OR "advisor_messages"."role" = 'advisor')
);
--> statement-breakpoint
CREATE TABLE "participant_devices" (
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
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	CONSTRAINT "restore_tokens_expiry_check" CHECK ("restore_tokens"."expires_at" > "restore_tokens"."created_at")
);
--> statement-breakpoint
ALTER TABLE "participants" ADD COLUMN "advisor_consent_version" text;--> statement-breakpoint
ALTER TABLE "participants" ADD COLUMN "advisor_consent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "participants" ADD COLUMN "advisor_consent_declined_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "advisor_conversations" ADD CONSTRAINT "advisor_conversations_participant_id_participants_id_fk" FOREIGN KEY ("participant_id") REFERENCES "public"."participants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "advisor_messages" ADD CONSTRAINT "advisor_messages_conversation_id_advisor_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."advisor_conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "participant_devices" ADD CONSTRAINT "participant_devices_participant_id_participants_id_fk" FOREIGN KEY ("participant_id") REFERENCES "public"."participants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "restore_tokens" ADD CONSTRAINT "restore_tokens_participant_id_participants_id_fk" FOREIGN KEY ("participant_id") REFERENCES "public"."participants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "advisor_conversations_participant_idx" ON "advisor_conversations" USING btree ("participant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "advisor_conversations_one_open_idx" ON "advisor_conversations" USING btree ("participant_id") WHERE "advisor_conversations"."archived_at" IS NULL;--> statement-breakpoint
CREATE INDEX "advisor_messages_conversation_idx" ON "advisor_messages" USING btree ("conversation_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "participant_devices_token_hash_idx" ON "participant_devices" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "participant_devices_participant_idx" ON "participant_devices" USING btree ("participant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "restore_tokens_token_hash_idx" ON "restore_tokens" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "restore_tokens_participant_idx" ON "restore_tokens" USING btree ("participant_id");--> statement-breakpoint
CREATE INDEX "restore_tokens_expires_at_idx" ON "restore_tokens" USING btree ("expires_at");--> statement-breakpoint
ALTER TABLE "participants" ADD CONSTRAINT "participants_advisor_consent_check" CHECK ("participants"."advisor_consent_at" IS NULL OR "participants"."advisor_consent_version" IS NOT NULL);--> statement-breakpoint
-- Every participant who joined before this migration keeps their signed-in device: copy the one
-- cookie token hash each of them has into participant_devices (safe to run again).
INSERT INTO "participant_devices" ("participant_id", "token_hash", "created_at", "last_seen_at")
SELECT "id", "token_hash", "created_at", "last_seen_at" FROM "participants"
ON CONFLICT ("token_hash") DO NOTHING;--> statement-breakpoint
-- Same protection as the other pilot tables: the app reads and writes only from the server (DATABASE_URL),
-- so row-level security with no policies leaves Supabase's public API roles with no access at all.
ALTER TABLE "participant_devices" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "restore_tokens" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "advisor_conversations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "advisor_messages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON "participant_devices", "restore_tokens", "advisor_conversations", "advisor_messages" FROM %I', r);
    END IF;
  END LOOP;
END $$;
