import {
  boolean,
  customType,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { Boards } from "../../lib/boards";
import { sql } from "drizzle-orm";

// ---------- Enums ----------

export const roleEnum = pgEnum("role", ["owner", "manager", "agent"]);

export const leadSourceEnum = pgEnum("lead_source", [
  "property_finder",
  "bayut",
  "dubizzle",
  "meta",
  "google",
  "website",
  "whatsapp",
  "referral",
  "walk_in",
  "other",
  "facebook",
  "instagram",
  "linkedin",
  "tiktok",
  "google_form",
  "qr_code",
  "email",
]);

export const leadStatusEnum = pgEnum("lead_status", [
  "new",
  "contacted",
  "qualified",
  "viewing",
  "negotiation",
  "won",
  "lost",
]);

export const purposeEnum = pgEnum("purpose", ["buy", "rent", "sell", "let"]);

export const activityTypeEnum = pgEnum("activity_type", [
  "created",
  "duplicate",
  "assignment",
  "status_change",
  "note",
  "call",
  "whatsapp",
  "email",
  "viewing",
  "brochure_view",
]);

export const priorityEnum = pgEnum("priority", ["high", "medium", "low"]);

/** Company access, controlled from /admin by Devmate. */
export const orgStatusEnum = pgEnum("org_status", ["pending", "active", "suspended", "rejected"]);

export const taskTypeEnum = pgEnum("task_type", ["call", "callback", "meeting", "site_visit", "follow_up", "other"]);

/** What happens to a new lead nobody contacts in time. */
export const rotationModeEnum = pgEnum("rotation_mode", ["circulate", "escalate", "pool"]);
/** After the last agent in a circulation: send to the escalation person, the pool, or leave it. */
export const rotationFallbackEnum = pgEnum("rotation_fallback", ["escalate", "pool", "stay"]);
/** Old leads with no activity: remind the agent, or move to the pool. */
export const staleActionEnum = pgEnum("stale_action", ["remind", "pool"]);

export const lostReasonEnum = pgEnum("lost_reason", [
  "not_interested",
  "dropped",
  "budget",
  "bought_elsewhere",
  "unreachable",
  "other",
]);

export const notificationTypeEnum = pgEnum("notification_type", ["new_lead", "assigned", "task_due", "system", "brochure_view"]);

export const listingPurposeEnum = pgEnum("listing_purpose", ["sale", "rent"]);
export const listingStatusEnum = pgEnum("listing_status", ["draft", "live", "reserved", "sold", "rented", "archived"]);
export const projectStatusEnum = pgEnum("project_status", ["off_plan", "under_construction", "ready"]);
export const unitStatusEnum = pgEnum("unit_status", ["available", "reserved", "sold"]);
export const supportRequestStatusEnum = pgEnum("support_request_status", ["open", "done"]);
export const aiProviderEnum = pgEnum("ai_provider", ["anthropic", "openai", "google", "meta", "custom"]);
export const aiRoleEnum = pgEnum("ai_role", ["user", "assistant", "tool"]);
export const connectionKindEnum = pgEnum("connection_kind", ["lead_email", "webhook", "google_ads"]);
export const metaConnectionKindEnum = pgEnum("meta_connection_kind", ["facebook_page", "whatsapp"]);
export const metaConnectionStatusEnum = pgEnum("meta_connection_status", ["pending", "connected", "failed"]);
export const whatsappDirectionEnum = pgEnum("whatsapp_direction", ["in", "out"]);
export const whatsappMessageStatusEnum = pgEnum("whatsapp_message_status", ["sent", "delivered", "read", "failed"]);
/** A closed deal moves booked -> invoiced (commission billed) -> collected (cash in). */
export const dealStageEnum = pgEnum("deal_stage", ["booked", "invoiced", "collected", "cancelled"]);
export const dealTypeEnum = pgEnum("deal_type", ["sale", "off_plan", "rent"]);

// ---------- Tables ----------

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
};

/** A tenant: one brokerage or developer company. Every other row carries org_id. */
export const organizations = pgTable("organizations", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  /** Key used by portals, websites and webhooks to push leads in. */
  apiKey: text("api_key").notNull().unique(),
  country: text("country").notNull().default("AE"),
  currency: text("currency").notNull().default("AED"),
  /** New companies wait for Devmate to approve them in /admin. */
  status: orgStatusEnum("status").notNull().default("pending"),
  /** Paid user seats (owner included). */
  seats: integer("seats").notNull().default(10),
  /** Access ends after this date (null = no end date). */
  accessUntil: timestamp("access_until", { withTimezone: true }),
  /** Amount agreed per year, in AED (record only; payment happens outside Orqad AI CRM). */
  annualPrice: integer("annual_price"),
  adminNote: text("admin_note"),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  /** Orqad AI products this company may use (see server/products.ts), switched on by the admin. */
  products: text("products").array().notNull().default(sql`ARRAY['crm']::text[]`),
  /** Orqad AI SEO: most this company may spend on SEO data (DataForSEO) each calendar month, in US dollars. */
  seoMonthlyLimitUsd: integer("seo_monthly_limit_usd").notNull().default(25),
  /** The company's own lead board and Engage pipeline columns (see lib/boards.ts). Empty = the default template. */
  boards: jsonb("boards").$type<Boards>().notNull().default(sql`'{}'::jsonb`),
  ...timestamps,
});

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    passwordHash: text("password_hash").notNull(),
    role: roleEnum("role").notNull().default("agent"),
    phone: text("phone"),
    /** RERA broker card number (Dubai compliance). */
    brokerCardNo: text("broker_card_no"),
    isActive: boolean("is_active").notNull().default(true),
    /** Whether this user takes part in automatic lead assignment. */
    receivesLeads: boolean("receives_leads").notNull().default(true),
    lastAssignedAt: timestamp("last_assigned_at", { withTimezone: true }),
    /** Devmate staff who can open /admin. */
    isPlatformAdmin: boolean("is_platform_admin").notNull().default(false),
    ...timestamps,
  },
  (t) => [index("users_org_idx").on(t.orgId)],
);

export const leads = pgTable(
  "leads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** Normalised to digits with country code, e.g. 971501234567. */
    phone: text("phone"),
    email: text("email"),
    source: leadSourceEnum("source").notNull().default("other"),
    status: leadStatusEnum("status").notNull().default("new"),
    /** The company's own board column the lead sits in, inside its status (see lib/boards.ts). Null = the status's own column. */
    stage: text("stage"),
    purpose: purposeEnum("purpose").notNull().default("buy"),
    propertyType: text("property_type"),
    area: text("area"),
    bedrooms: integer("bedrooms"),
    budgetMin: integer("budget_min"),
    budgetMax: integer("budget_max"),
    message: text("message"),
    /** Portal listing reference or campaign id the enquiry came from. */
    externalRef: text("external_ref"),
    score: integer("score").notNull().default(0),
    /** Why a lead was lost (set when status becomes "lost"). */
    lostReason: lostReasonEnum("lost_reason"),
    assignedToId: uuid("assigned_to_id").references(() => users.id, { onDelete: "set null" }),
    /** When the current agent got the lead (the rotation clock starts here). */
    assignedAt: timestamp("assigned_at", { withTimezone: true }),
    /** How many times rotation has moved this lead. */
    rotationCount: integer("rotation_count").notNull().default(0),
    /** Rotation has finished with this lead (escalated, pooled, claimed or left). */
    rotationDone: boolean("rotation_done").notNull().default(false),
    /** In the shared lead pool since (unassigned, any agent can take it). */
    pooledAt: timestamp("pooled_at", { withTimezone: true }),
    /** With the AI agent (Freya) until she hands over, or until this time at the latest. Null = with the team. */
    aiHoldUntil: timestamp("ai_hold_until", { withTimezone: true }),
    firstResponseAt: timestamp("first_response_at", { withTimezone: true }),
    lastActivityAt: timestamp("last_activity_at", { withTimezone: true }).notNull().defaultNow(),
    ...timestamps,
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("leads_org_status_idx").on(t.orgId, t.status),
    index("leads_org_assignee_idx").on(t.orgId, t.assignedToId),
    index("leads_org_phone_idx").on(t.orgId, t.phone),
    index("leads_org_pool_idx").on(t.orgId, t.pooledAt),
  ],
);

/** Lead rotation rules, one row per company. */
export const leadRotation = pgTable("lead_rotation", {
  orgId: uuid("org_id")
    .primaryKey()
    .references(() => organizations.id, { onDelete: "cascade" }),
  enabled: boolean("enabled").notNull().default(false),
  /** Minutes an agent has to make first contact with a new lead. */
  minutes: integer("minutes").notNull().default(15),
  mode: rotationModeEnum("mode").notNull().default("circulate"),
  /** Circulate: how many agents in turn before the fallback. */
  maxHops: integer("max_hops").notNull().default(3),
  fallback: rotationFallbackEnum("fallback").notNull().default("pool"),
  /** Who gets escalated leads; null = the first active manager, else the owner. */
  escalateToId: uuid("escalate_to_id").references(() => users.id, { onDelete: "set null" }),
  /** Only count time inside working hours (Dubai time). */
  workHoursOnly: boolean("work_hours_only").notNull().default(true),
  workStart: integer("work_start").notNull().default(9),
  workEnd: integer("work_end").notNull().default(21),
  /** Re-engage open leads with no activity for this many days (null = off). */
  staleDays: integer("stale_days"),
  staleAction: staleActionEnum("stale_action").notNull().default("remind"),
  /** AI first: new WhatsApp and Instagram chats stay with the AI agent until she has the key details, then go to an agent. */
  aiFirst: boolean("ai_first").notNull().default(false),
  /** Longest the AI agent keeps a lead before an agent gets it anyway. */
  aiMinutes: integer("ai_minutes").notNull().default(30),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const activities = pgTable(
  "activities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    type: activityTypeEnum("type").notNull(),
    body: text("body"),
    meta: jsonb("meta").$type<Record<string, unknown>>(),
    ...timestamps,
  },
  (t) => [index("activities_lead_idx").on(t.leadId, t.createdAt)],
);

export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    leadId: uuid("lead_id").references(() => leads.id, { onDelete: "cascade" }),
    assignedToId: uuid("assigned_to_id").references(() => users.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    type: taskTypeEnum("type").notNull().default("follow_up"),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    priority: priorityEnum("priority").notNull().default("medium"),
    done: boolean("done").notNull().default(false),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("tasks_org_assignee_idx").on(t.orgId, t.assignedToId, t.done)],
);

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: notificationTypeEnum("type").notNull(),
    title: text("title").notNull(),
    body: text("body"),
    leadId: uuid("lead_id").references(() => leads.id, { onDelete: "cascade" }),
    readAt: timestamp("read_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("notifications_user_idx").on(t.userId, t.readAt, t.createdAt)],
);

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    developer: text("developer"),
    area: text("area"),
    status: projectStatusEnum("status").notNull().default("off_plan"),
    /** Free text such as "Q4 2027". */
    handover: text("handover"),
    paymentPlan: text("payment_plan"),
    startingPrice: integer("starting_price"),
    description: text("description"),
    ...timestamps,
  },
  (t) => [index("projects_org_idx").on(t.orgId)],
);

export const units = pgTable(
  "units",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    unitNo: text("unit_no").notNull(),
    unitType: text("unit_type"),
    bedrooms: integer("bedrooms"),
    sizeSqft: integer("size_sqft"),
    price: integer("price"),
    status: unitStatusEnum("status").notNull().default("available"),
    ...timestamps,
  },
  (t) => [index("units_project_idx").on(t.projectId)],
);

export const listings = pgTable(
  "listings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** Short reference shown to agents and portals, e.g. PM-1042. */
    ref: text("ref").notNull(),
    title: text("title").notNull(),
    purpose: listingPurposeEnum("purpose").notNull().default("sale"),
    status: listingStatusEnum("status").notNull().default("draft"),
    propertyType: text("property_type"),
    area: text("area"),
    building: text("building"),
    bedrooms: integer("bedrooms"),
    bathrooms: integer("bathrooms"),
    sizeSqft: integer("size_sqft"),
    price: integer("price"),
    /** DLD / Trakheesi advertising permit number. */
    permitNumber: text("permit_number"),
    description: text("description"),
    agentId: uuid("agent_id").references(() => users.id, { onDelete: "set null" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    ...timestamps,
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("listings_org_status_idx").on(t.orgId, t.status), uniqueIndex("listings_org_ref_idx").on(t.orgId, t.ref)],
);

/** Monthly goals per agent. */
export const targets = pgTable(
  "targets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Month as YYYY-MM. */
    month: text("month").notNull(),
    calls: integer("calls").notNull().default(0),
    siteVisits: integer("site_visits").notNull().default(0),
    deals: integer("deals").notNull().default(0),
    ...timestamps,
  },
  (t) => [uniqueIndex("targets_user_month_idx").on(t.userId, t.month)],
);

/** Daily check-in / check-out for office and field teams. */
export const attendance = pgTable(
  "attendance",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Dubai calendar day. */
    workDate: date("work_date").notNull(),
    checkInAt: timestamp("check_in_at", { withTimezone: true }).notNull().defaultNow(),
    checkOutAt: timestamp("check_out_at", { withTimezone: true }),
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
    note: text("note"),
  },
  (t) => [uniqueIndex("attendance_user_day_idx").on(t.userId, t.workDate)],
);

/** Personal access tokens for the Orqad AI CRM MCP server (AI assistants). Only a hash is stored. */
export const apiTokens = pgTable(
  "api_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** SHA-256 of the token. The token itself is shown once and never stored. */
    tokenHash: text("token_hash").notNull().unique(),
    /** First characters, so people can tell their tokens apart. */
    prefix: text("prefix").notNull(),
    /** Read-only tokens can look things up but never change data. */
    readOnly: boolean("read_only").notNull().default(false),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("api_tokens_user_idx").on(t.userId)],
);

/** A company asking Devmate to switch on a "coming soon" feature, or a general support message. */
export const supportRequests = pgTable(
  "support_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    /** Feature key from src/lib/integrations.ts, or "support" for a general message. */
    feature: text("feature").notNull(),
    message: text("message"),
    status: supportRequestStatusEnum("status").notNull().default("open"),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("support_requests_org_idx").on(t.orgId), index("support_requests_status_idx").on(t.status)],
);

/** The company's own AI provider key for the in-app assistant. The key is stored encrypted. */
export const aiSettings = pgTable("ai_settings", {
  orgId: uuid("org_id")
    .primaryKey()
    .references(() => organizations.id, { onDelete: "cascade" }),
  provider: aiProviderEnum("provider").notNull(),
  /** Only for "custom" (Kimi, DeepSeek or any OpenAI-compatible service): its name and API address. */
  providerName: text("provider_name"),
  baseUrl: text("base_url"),
  model: text("model").notNull(),
  /** AES-256-GCM: iv.tag.ciphertext, base64url. */
  encryptedKey: text("encrypted_key").notNull(),
  keyLast4: text("key_last4").notNull(),
  /** Owners can let the assistant change data without a Confirm step. */
  autoAct: boolean("auto_act").notNull().default(false),
  updatedById: uuid("updated_by_id").references(() => users.id, { onDelete: "set null" }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** A person's own AI key. It is used for them instead of the company's key. */
export const aiUserSettings = pgTable("ai_user_settings", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  provider: aiProviderEnum("provider").notNull(),
  providerName: text("provider_name"),
  baseUrl: text("base_url"),
  model: text("model").notNull(),
  /** AES-256-GCM: iv.tag.ciphertext, base64url. */
  encryptedKey: text("encrypted_key").notNull(),
  keyLast4: text("key_last4").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}).enableRLS();

export const aiConversations = pgTable(
  "ai_conversations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    ...timestamps,
  },
  (t) => [index("ai_conversations_user_idx").on(t.userId, t.updatedAt)],
);

export const aiMessages = pgTable(
  "ai_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => aiConversations.id, { onDelete: "cascade" }),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    role: aiRoleEnum("role").notNull(),
    content: text("content").notNull().default(""),
    /** Tool calls, tool results, pending confirmations, provider-native message and token usage. */
    meta: jsonb("meta").$type<Record<string, unknown>>().notNull().default({}),
    ...timestamps,
  },
  (t) => [index("ai_messages_conversation_idx").on(t.conversationId, t.createdAt)],
);

/**
 * A way for leads to reach a company without Devmate's help: its lead email address,
 * a webhook URL for one source, or a Google Ads lead form webhook.
 */
export const leadConnections = pgTable(
  "lead_connections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    kind: connectionKindEnum("kind").notNull(),
    name: text("name").notNull(),
    /** Source given to leads from this connection (email detects the portal itself). */
    source: leadSourceEnum("source").notNull().default("other"),
    /** Email local part or URL token. Unguessable. */
    token: text("token").notNull().unique(),
    /** Google Ads "key" that Google sends with each lead. */
    secret: text("secret"),
    active: boolean("active").notNull().default(true),
    eventCount: integer("event_count").notNull().default(0),
    lastEventAt: timestamp("last_event_at", { withTimezone: true }),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [index("lead_connections_org_idx").on(t.orgId)],
);

/** What arrived on a connection, so companies can see it working (or why it didn't). */
export const leadConnectionEvents = pgTable(
  "lead_connection_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    connectionId: uuid("connection_id")
      .notNull()
      .references(() => leadConnections.id, { onDelete: "cascade" }),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** lead, duplicate, test, confirmation (e.g. Gmail forwarding code), failed */
    outcome: text("outcome").notNull(),
    summary: text("summary").notNull(),
    leadId: uuid("lead_id").references(() => leads.id, { onDelete: "set null" }),
    /** Small excerpt of what arrived, for failed or confirmation events. */
    detail: text("detail"),
    ...timestamps,
  },
  (t) => [index("lead_connection_events_conn_idx").on(t.connectionId, t.createdAt)],
);

/**
 * A company's own portal API credentials (Property Finder, Bayut/Dubizzle), entered by the
 * company and stored encrypted. Devmate switches the connection on and marks it connected.
 */
export const portalCredentials = pgTable(
  "portal_credentials",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** property_finder | bayut_dubizzle */
    portal: text("portal").notNull(),
    /** AES-256-GCM JSON of the fields the company entered. */
    encrypted: text("encrypted").notNull(),
    /** Last 4 characters of the main key, so people can tell it apart. */
    hint: text("hint").notNull(),
    /** received | connected | failed */
    status: text("status").notNull().default("received"),
    note: text("note"),
    submittedById: uuid("submitted_by_id").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("portal_credentials_org_portal_idx").on(t.orgId, t.portal)],
);

/**
 * A Facebook Page or WhatsApp Business number connected to a company through Meta.
 * Tokens are stored encrypted; only the last 4 characters are shown in the app.
 */
export const metaConnections = pgTable(
  "meta_connections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    kind: metaConnectionKindEnum("kind").notNull(),
    /** Page name or WhatsApp display name, as shown in the app. */
    name: text("name").notNull(),
    /** Facebook Page id, WhatsApp phone number id, or "pending" while OAuth finishes. */
    externalId: text("external_id").notNull(),
    /** WhatsApp Business Account id (WhatsApp connections only). */
    wabaId: text("waba_id"),
    /** Phone number in international format (WhatsApp connections only). */
    phoneNumber: text("phone_number"),
    /** AES-256-GCM of the Page access token or WhatsApp token. */
    encryptedToken: text("encrypted_token").notNull(),
    /** Last 4 characters of the token, so people can tell it apart. */
    hint: text("hint").notNull(),
    status: metaConnectionStatusEnum("status").notNull().default("pending"),
    /** Whether this Page / WABA is subscribed to Meta webhooks. */
    webhookSubscribed: boolean("webhook_subscribed").notNull().default(false),
    eventCount: integer("event_count").notNull().default(0),
    lastEventAt: timestamp("last_event_at", { withTimezone: true }),
    connectedById: uuid("connected_by_id").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("meta_connections_org_idx").on(t.orgId),
    uniqueIndex("meta_connections_org_kind_external_idx").on(t.orgId, t.kind, t.externalId),
  ],
);

/** WhatsApp messages sent or received through a connected number. */
export const whatsappMessages = pgTable(
  "whatsapp_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    connectionId: uuid("connection_id")
      .notNull()
      .references(() => metaConnections.id, { onDelete: "cascade" }),
    leadId: uuid("lead_id").references(() => leads.id, { onDelete: "set null" }),
    direction: whatsappDirectionEnum("direction").notNull(),
    /** Meta message id (wamid...). */
    waMessageId: text("wa_message_id"),
    /** The other party's phone, normalised to digits with country code. */
    phone: text("phone").notNull(),
    body: text("body"),
    /** text | template | image | audio | ... */
    type: text("type").notNull().default("text"),
    templateName: text("template_name"),
    status: whatsappMessageStatusEnum("status").notNull().default("sent"),
    /** Raw webhook payload, for debugging. */
    raw: jsonb("raw").$type<Record<string, unknown>>(),
    ...timestamps,
  },
  (t) => [
    index("whatsapp_messages_org_lead_idx").on(t.orgId, t.leadId, t.createdAt),
    index("whatsapp_messages_org_phone_idx").on(t.orgId, t.phone, t.createdAt),
  ],
);

/** What arrived on a Meta connection, so companies can see it working (or why it didn't). */
export const metaConnectionEvents = pgTable(
  "meta_connection_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    connectionId: uuid("connection_id").references(() => metaConnections.id, { onDelete: "set null" }),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** lead, message, test, failed */
    outcome: text("outcome").notNull(),
    summary: text("summary").notNull(),
    leadId: uuid("lead_id").references(() => leads.id, { onDelete: "set null" }),
    detail: text("detail"),
    ...timestamps,
  },
  (t) => [index("meta_connection_events_org_idx").on(t.orgId, t.createdAt)],
);

/** A closed deal and the brokerage commission it earns (UAE-style splits). */
export const deals = pgTable(
  "deals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    leadId: uuid("lead_id").references(() => leads.id, { onDelete: "set null" }),
    agentId: uuid("agent_id").references(() => users.id, { onDelete: "set null" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    listingId: uuid("listing_id").references(() => listings.id, { onDelete: "set null" }),
    /** e.g. "2BR Marina Gate 1, unit 1203". */
    title: text("title").notNull(),
    type: dealTypeEnum("type").notNull().default("sale"),
    stage: dealStageEnum("stage").notNull().default("booked"),
    /** Sale price, or annual rent, in org currency. */
    dealValue: integer("deal_value").notNull(),
    /** Commission rate in basis points: 200 = 2%. */
    commissionBps: integer("commission_bps").notNull().default(200),
    /** Gross commission to the brokerage, in org currency. */
    commission: integer("commission").notNull(),
    /** Share of the commission paid to the agent, in percent. */
    agentSharePct: integer("agent_share_pct").notNull().default(50),
    /** Outside broker sharing the deal, if any, and their share of the commission. */
    coBroker: text("co_broker"),
    coBrokerSharePct: integer("co_broker_share_pct").notNull().default(0),
    invoiceNo: text("invoice_no"),
    notes: text("notes"),
    bookedAt: timestamp("booked_at", { withTimezone: true }).notNull().defaultNow(),
    invoicedAt: timestamp("invoiced_at", { withTimezone: true }),
    collectedAt: timestamp("collected_at", { withTimezone: true }),
    ...timestamps,
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("deals_org_stage_idx").on(t.orgId, t.stage), index("deals_org_agent_idx").on(t.orgId, t.agentId, t.bookedAt)],
);

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

/** Logos and agent photos, shown on brochures. One logo per company and one photo per person. */
export const brandImages = pgTable(
  "brand_images",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** Null for the company logo. */
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    mime: text("mime").notNull(),
    /** "light" logos need a dark backing, "dark" ones a light backing. */
    tone: text("tone"),
    data: bytea("data").notNull(),
    ...timestamps,
  },
  (t) => [index("brand_images_org_idx").on(t.orgId, t.userId)],
);

/** What clients read about an agent on brochures. Name, phone and broker number stay on users. */
export const agentProfiles = pgTable("agent_profiles", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  title: text("title"),
  bio: text("bio"),
  languages: text("languages"),
  areas: text("areas"),
  years: integer("years"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Each person's place in the company: level, department and who they report to. */
export const teamMembers = pgTable(
  "team_members",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** head, manager, agent or support. What they may do still comes from users.role. */
    level: text("level").notNull(),
    department: text("department"),
    /** Null means they report to the owner. */
    managerId: uuid("manager_id").references(() => users.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("team_members_org_idx").on(t.orgId)],
);

/** What a company can buy: which products, how many seats, for how long. Set up by Devmate in /admin/packages. */
export const packages = pgTable("packages", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  products: text("products").array().notNull().default(sql`ARRAY['crm']::text[]`),
  /** Parts of Engage: whatsapp, calls. */
  engageModules: text("engage_modules").array().notNull().default(sql`ARRAY[]::text[]`),
  autoListing: boolean("auto_listing").notNull().default(false),
  seats: integer("seats").notNull().default(10),
  /** How long access lasts. Null = no end date. */
  months: integer("months").default(12),
  /** AED for the year. */
  annualPrice: integer("annual_price"),
  ...timestamps,
});

/** Admin details about a company: the package it's on, and why it was rejected. */
export const orgPlans = pgTable("org_plans", {
  orgId: uuid("org_id")
    .primaryKey()
    .references(() => organizations.id, { onDelete: "cascade" }),
  packageId: uuid("package_id").references(() => packages.id, { onDelete: "set null" }),
  rejectReason: text("reject_reason"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** A named set of filters on the leads page, for one person or shared with the company. */
export const savedViews = pgTable(
  "saved_views",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** The page's address after the "?". */
    query: text("query").notNull().default(""),
    shared: boolean("shared").notNull().default(false),
    ...timestamps,
  },
  (t) => [index("saved_views_org_idx").on(t.orgId, t.userId)],
);

/** How the company's brochures look. */
export const brandSettings = pgTable("brand_settings", {
  orgId: uuid("org_id")
    .primaryKey()
    .references(() => organizations.id, { onDelete: "cascade" }),
  /** Brand colour, #rrggbb. */
  accent: text("accent"),
  /** Brochure design: classic, noir or editorial. */
  design: text("design"),
});

/**
 * Agent-branded brochures behind short links (/b/{code}). One row per agent + project +
 * settings (+ lead, when sent to one), so opens can be traced back to the client.
 */
export const brochures = pgTable(
  "brochures",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    leadId: uuid("lead_id").references(() => leads.id, { onDelete: "set null" }),
    code: text("code").notNull().unique(),
    reellyProjectId: integer("reelly_project_id").notNull(),
    projectName: text("project_name").notNull(),
    /** What the agent chose: contact details, note, sections, currency, cover. */
    settings: jsonb("settings").$type<Record<string, unknown>>().notNull(),
    /** Hash of settings + lead, so sharing the same brochure twice reuses one link. */
    fingerprint: text("fingerprint").notNull(),
    views: integer("views").notNull().default(0),
    lastViewedAt: timestamp("last_viewed_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index("brochures_user_project_idx").on(t.userId, t.reellyProjectId),
    index("brochures_lead_idx").on(t.leadId),
    uniqueIndex("brochures_fingerprint_idx").on(t.userId, t.fingerprint),
  ],
);

export const brochureViews = pgTable(
  "brochure_views",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    brochureId: uuid("brochure_id")
      .notNull()
      .references(() => brochures.id, { onDelete: "cascade" }),
    /** "mobile" or "desktop", from the browser. */
    device: text("device"),
    viewedAt: timestamp("viewed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("brochure_views_brochure_idx").on(t.brochureId, t.viewedAt)],
);

// ---------- Orqad AI Email (outreach campaigns) ----------

export const emailMailboxStatusEnum = pgEnum("email_mailbox_status", ["active", "paused", "error"]);
export const emailCampaignStatusEnum = pgEnum("email_campaign_status", ["draft", "active", "paused", "done"]);
export const emailRecipientStatusEnum = pgEnum("email_recipient_status", ["active", "replied", "bounced", "unsubscribed", "finished", "stopped"]);
export const emailOutboxStatusEnum = pgEnum("email_outbox_status", ["pending_review", "approved", "sending", "sent", "failed", "blocked", "cancelled"]);

/** One email step of a campaign: sent `delayDays` after the step before it (the first goes when the campaign starts). */
export type EmailStep = { subject: string; body: string; delayDays: number };

/** A company's own sending mailbox (SMTP: Gmail/Google Workspace app password, Microsoft 365, Zoho…). */
export const emailMailboxes = pgTable(
  "email_mailboxes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    fromName: text("from_name").notNull(),
    fromEmail: text("from_email").notNull(),
    smtpHost: text("smtp_host").notNull(),
    smtpPort: integer("smtp_port").notNull().default(587),
    /** true = TLS from the start (port 465); false = STARTTLS (port 587). */
    smtpSecure: boolean("smtp_secure").notNull().default(false),
    smtpUser: text("smtp_user").notNull(),
    /** AES-256-GCM: iv.tag.ciphertext, base64url. */
    encryptedPassword: text("encrypted_password").notNull(),
    /** Most emails this mailbox sends in one Dubai day (cold email is safest at 30-50). */
    dailyLimit: integer("daily_limit").notNull().default(30),
    /** Added under every email, above the unsubscribe line. */
    signature: text("signature"),
    status: emailMailboxStatusEnum("status").notNull().default("active"),
    lastError: text("last_error"),
    ...timestamps,
  },
  (t) => [index("email_mailboxes_org_idx").on(t.orgId)],
);

export const emailCampaigns = pgTable(
  "email_campaigns",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    mailboxId: uuid("mailbox_id").references(() => emailMailboxes.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    status: emailCampaignStatusEnum("status").notNull().default("draft"),
    /** What the campaign offers and to whom: what the AI writes from. */
    brief: text("brief"),
    steps: jsonb("steps").$type<EmailStep[]>().notNull().default(sql`'[]'::jsonb`),
    /** Send window, Dubai time: emails go out from startHour to endHour. */
    sendStartHour: integer("send_start_hour").notNull().default(9),
    sendEndHour: integer("send_end_hour").notNull().default(18),
    /** Monday to Friday only (the UAE weekend is Saturday and Sunday). */
    weekdaysOnly: boolean("weekdays_only").notNull().default(true),
    /** Send without waiting for approval. Off by default: every email waits for a person's OK. */
    autopilot: boolean("autopilot").notNull().default(false),
    startedAt: timestamp("started_at", { withTimezone: true }),
    ...timestamps,
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("email_campaigns_org_idx").on(t.orgId, t.status)],
);

/** One person in a campaign, usually a CRM lead. */
export const emailRecipients = pgTable(
  "email_recipients",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    campaignId: uuid("campaign_id").notNull().references(() => emailCampaigns.id, { onDelete: "cascade" }),
    leadId: uuid("lead_id").references(() => leads.id, { onDelete: "set null" }),
    email: text("email").notNull(),
    name: text("name").notNull().default(""),
    /** Merge fields for this person (area, propertyType…), read when each email is written. */
    fields: jsonb("fields").$type<Record<string, string>>().notNull().default(sql`'{}'::jsonb`),
    status: emailRecipientStatusEnum("status").notNull().default("active"),
    /** Index of the next step to write (0 = the first email). */
    nextStep: integer("next_step").notNull().default(0),
    /** When the next step is due; null while one waits in the outbox. */
    nextAt: timestamp("next_at", { withTimezone: true }),
    lastSentAt: timestamp("last_sent_at", { withTimezone: true }),
    repliedAt: timestamp("replied_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("email_recipients_campaign_email_idx").on(t.campaignId, t.email),
    index("email_recipients_due_idx").on(t.status, t.nextAt),
  ],
);

/** Every email written for a recipient: waits for approval, then for its send time. */
export const emailOutbox = pgTable(
  "email_outbox",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    campaignId: uuid("campaign_id").notNull().references(() => emailCampaigns.id, { onDelete: "cascade" }),
    recipientId: uuid("recipient_id").notNull().references(() => emailRecipients.id, { onDelete: "cascade" }),
    step: integer("step").notNull(),
    subject: text("subject").notNull(),
    body: text("body").notNull(),
    status: emailOutboxStatusEnum("status").notNull().default("pending_review"),
    sendAt: timestamp("send_at", { withTimezone: true }).notNull().defaultNow(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    mailboxId: uuid("mailbox_id").references(() => emailMailboxes.id, { onDelete: "set null" }),
    messageId: text("message_id"),
    /** Why it failed or was blocked by the pre-send check. */
    error: text("error"),
    approvedById: uuid("approved_by_id").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    index("email_outbox_due_idx").on(t.status, t.sendAt),
    index("email_outbox_campaign_idx").on(t.campaignId),
    index("email_outbox_mailbox_sent_idx").on(t.mailboxId, t.sentAt),
  ],
);

/** Never email these: an address or a whole domain (unsubscribed, bounced, or added by hand). */
export const emailSuppressions = pgTable(
  "email_suppressions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    /** Lower-case address ("name@example.com") or bare domain ("example.com"). */
    entry: text("entry").notNull(),
    reason: text("reason").notNull().default("manual"),
    ...timestamps,
  },
  (t) => [uniqueIndex("email_suppressions_org_entry_idx").on(t.orgId, t.entry)],
);

export type EmailMailbox = typeof emailMailboxes.$inferSelect;
export type EmailCampaign = typeof emailCampaigns.$inferSelect;
export type EmailRecipient = typeof emailRecipients.$inferSelect;
export type EmailOutbox = typeof emailOutbox.$inferSelect;

export type Brochure = typeof brochures.$inferSelect;
export type Deal = typeof deals.$inferSelect;
export type DealStage = (typeof dealStageEnum.enumValues)[number];
export type DealType = (typeof dealTypeEnum.enumValues)[number];
export type MetaConnection = typeof metaConnections.$inferSelect;
export type WhatsappMessage = typeof whatsappMessages.$inferSelect;
export type LeadConnection = typeof leadConnections.$inferSelect;
export type ConnectionKind = (typeof connectionKindEnum.enumValues)[number];
export type SupportRequest = typeof supportRequests.$inferSelect;
export type AiProvider = (typeof aiProviderEnum.enumValues)[number];
export type AiSettings = typeof aiSettings.$inferSelect;
export type AiMessage = typeof aiMessages.$inferSelect;
export type Organization = typeof organizations.$inferSelect;
export type User = typeof users.$inferSelect;
export type Package = typeof packages.$inferSelect;
export type Lead = typeof leads.$inferSelect;
export type Activity = typeof activities.$inferSelect;
export type Task = typeof tasks.$inferSelect;
export type LeadSource = (typeof leadSourceEnum.enumValues)[number];
export type LeadStatus = (typeof leadStatusEnum.enumValues)[number];
export type Purpose = (typeof purposeEnum.enumValues)[number];
export type Priority = (typeof priorityEnum.enumValues)[number];
export type TaskType = (typeof taskTypeEnum.enumValues)[number];
export type LostReason = (typeof lostReasonEnum.enumValues)[number];
export type OrgStatus = (typeof orgStatusEnum.enumValues)[number];
export type Listing = typeof listings.$inferSelect;
export type ListingStatus = (typeof listingStatusEnum.enumValues)[number];
export type Project = typeof projects.$inferSelect;
export type ProjectStatus = (typeof projectStatusEnum.enumValues)[number];
export type UnitStatus = (typeof unitStatusEnum.enumValues)[number];
export type LeadRotation = typeof leadRotation.$inferSelect;

// ---------- Orqad AI SEO ----------

/** A website a company does SEO for: its domain, the Google market it targets, and its rivals. */
export const seoProjects = pgTable(
  "seo_projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** Bare domain, e.g. marinaheights.ae */
    domain: text("domain").notNull(),
    /** Brand name people would type or ask an AI about. */
    brand: text("brand"),
    /** DataForSEO location code (2784 = United Arab Emirates). */
    locationCode: integer("location_code").notNull().default(2784),
    languageCode: text("language_code").notNull().default("en"),
    competitors: text("competitors").array().notNull().default(sql`ARRAY[]::text[]`),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [index("seo_projects_org_idx").on(t.orgId)],
);

/** A keyword whose Google position is checked every week. */
export const seoKeywords = pgTable(
  "seo_keywords",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => seoProjects.id, { onDelete: "cascade" }),
    keyword: text("keyword").notNull(),
    searchVolume: integer("search_volume"),
    /** Position on Google (1-100); null = not in the top 100. */
    position: integer("position"),
    previousPosition: integer("previous_position"),
    bestPosition: integer("best_position"),
    url: text("url"),
    checkedAt: timestamp("checked_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [uniqueIndex("seo_keywords_project_keyword_idx").on(t.projectId, t.keyword), index("seo_keywords_org_checked_idx").on(t.orgId, t.checkedAt)],
);

/** Each position check, for the history chart. */
export const seoRankChecks = pgTable(
  "seo_rank_checks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    keywordId: uuid("keyword_id")
      .notNull()
      .references(() => seoKeywords.id, { onDelete: "cascade" }),
    position: integer("position"),
    url: text("url"),
    ...timestamps,
  },
  (t) => [index("seo_rank_checks_keyword_idx").on(t.keywordId, t.createdAt)],
);

/**
 * A saved result (keyword ideas, competitors, backlinks, site audit, AI visibility), so
 * opening it again costs nothing. kind + input identify it.
 */
export const seoReports = pgTable(
  "seo_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => seoProjects.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    input: text("input").notNull(),
    data: jsonb("data").$type<unknown>().notNull(),
    costUsd: doublePrecision("cost_usd").notNull().default(0),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [index("seo_reports_lookup_idx").on(t.orgId, t.kind, t.input, t.createdAt)],
);

/** Every paid SEO data call, for the monthly limit and the admin's bill. */
export const seoUsage = pgTable(
  "seo_usage",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    endpoint: text("endpoint").notNull(),
    costUsd: doublePrecision("cost_usd").notNull(),
    ...timestamps,
  },
  (t) => [index("seo_usage_org_idx").on(t.orgId, t.createdAt)],
);

export type SeoProject = typeof seoProjects.$inferSelect;
export type SeoKeyword = typeof seoKeywords.$inferSelect;
