ALTER TABLE "lead_rotation" ADD COLUMN "ai_first" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "lead_rotation" ADD COLUMN "ai_minutes" integer DEFAULT 30 NOT NULL;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "stage" text;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "ai_hold_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "boards" jsonb DEFAULT '{}'::jsonb NOT NULL;