import "server-only";
import { randomBytes } from "node:crypto";
import { q, sb } from "../supabase";
import { MODULES, type Role, type SessionUser } from "./modules";
import { hashPassword, sessionUserFor } from "./users";
import { createWorkspace, getWorkspace, updateWorkspace } from "../tenant/workspaces";
import { links } from "./link-cache";

/**
 * Engage runs inside Orqad AI CRM and uses its sign-in. Each CRM company has one Engage workspace
 * (workspaces.config.crm.orgId) and each CRM user one Engage account (app_users, same email).
 * Both are created the first time someone opens Engage.
 */
export interface CrmIdentity {
  org: { id: string; name: string };
  user: { email: string; name: string; role: "owner" | "manager" | "agent"; isPlatformAdmin: boolean };
}

export interface UserRow { username: string; display_name: string; role: Role; modules: string[]; active: boolean; platform_admin: boolean; workspace_id: string }
interface WsRow { id: string; config: { crm?: { orgId?: string } } | null }

const ROLE: Record<CrmIdentity["user"]["role"], Role> = { owner: "owner", manager: "admin", agent: "member" };
const byOrg = new Map<string, { id: string; at: number }>();

async function freeUsername(email: string) {
  const base = email.split("@")[0].toLowerCase().replace(/[^a-z0-9._-]+/g, "").slice(0, 24) || "user";
  for (let i = 0; i < 50; i++) {
    const u = i ? `${base}${i + 1}` : base;
    if (!(await sb<unknown[]>(`app_users?username=eq.${q(u)}&select=username`)).length) return u;
  }
  return `${base}${randomBytes(3).toString("hex")}`;
}

/** The company's Engage workspace id, creating (or adopting) it on first use. */
export async function workspaceFor(id: CrmIdentity, existing?: UserRow): Promise<string> {
  const hit = byOrg.get(id.org.id);
  if (hit && Date.now() - hit.at < 60_000) return hit.id;
  const linked = await sb<WsRow[]>(`workspaces?config->crm->>orgId=eq.${q(id.org.id)}&select=id,config&limit=1`);
  let wsId = linked[0]?.id;
  if (!wsId && existing && id.user.role === "owner" && existing.role === "owner") {
    // A company that used Engage before it was part of the CRM: its owner's workspace comes along.
    const own = await getWorkspace(existing.workspace_id);
    if (own && !own.config.crm?.orgId) wsId = (await updateWorkspace(own.id, { config: { crm: { orgId: id.org.id, url: "" } } })).id;
  }
  if (!wsId) {
    // The first open sets the company up, so it's the owner's call (they may have a workspace to bring along).
    if (id.user.role !== "owner" && !id.user.isPlatformAdmin) throw new NotLinkedYet();
    const created = await createWorkspace({ name: id.org.name, status: "active", modules: [...MODULES], contactName: id.user.name, contactEmail: id.user.email, approvedBy: "orqad-crm" });
    wsId = (await updateWorkspace(created.id, { config: { crm: { orgId: id.org.id, url: "" } } })).id;
  }
  byOrg.set(id.org.id, { id: wsId, at: Date.now() });
  return wsId;
}

class NotLinkedYet extends Error {}

export type LinkResult = { user: SessionUser } | { error: string };

// Every page asks for this; reuse an answer for a short while instead of asking Engage's database again.
const LINK_TTL = 30_000;

export async function linkCrmUser(id: CrmIdentity, adminWorkspace?: string): Promise<LinkResult> {
  const key = [id.org.id, id.user.email.trim().toLowerCase(), id.user.role, id.user.isPlatformAdmin, adminWorkspace ?? ""].join("|");
  const hit = links.get(key);
  if (hit && Date.now() - hit.at < LINK_TTL) return hit.result as LinkResult;
  const result = await link(id, adminWorkspace);
  if ("user" in result) links.set(key, { at: Date.now(), result });
  return result;
}

async function link(id: CrmIdentity, adminWorkspace?: string): Promise<LinkResult> {
  const email = id.user.email.trim().toLowerCase();
  const found = (await sb<UserRow[]>(`app_users?email=eq.${q(email)}&select=username,display_name,role,modules,active,platform_admin,workspace_id&limit=1`))[0];
  let wsId: string;
  try {
    wsId = await workspaceFor(id, found);
  } catch (e) {
    if (e instanceof NotLinkedYet) return { error: "Engage hasn't been set up for your company yet. Ask your company owner to open Engage once; then it's ready for everyone." };
    throw e;
  }
  const ws = await getWorkspace(wsId);
  if (!ws) return { error: "Your Engage workspace could not be found." };

  let user = found;
  if (user && user.workspace_id !== ws.id && !id.user.isPlatformAdmin) {
    return { error: "This email already has an Engage account in another company. Contact the Orqad AI team to move it." };
  }
  if (user && !user.active) return { error: "Your Engage access is switched off. Ask your company owner." };
  // The CRM team page decides who is owner, manager or agent; Engage follows it.
  if (user && user.workspace_id === ws.id && user.role !== (ROLE[id.user.role] ?? "member")) {
    const role = ROLE[id.user.role] ?? "member";
    await sb(`app_users?email=eq.${q(email)}`, { method: "PATCH", body: { role } });
    user = { ...user, role };
  }
  if (!user) {
    const row = {
      workspace_id: ws.id, username: await freeUsername(email), display_name: id.user.name, email,
      // Signs in through Orqad AI CRM; this random password is never used.
      password_hash: hashPassword(randomBytes(24).toString("base64url")),
      role: ROLE[id.user.role] ?? "member", modules: ws.modules, active: true,
    };
    await sb("app_users", { method: "POST", body: row });
    user = { ...row, platform_admin: false };
  }

  // Platform admins can open any workspace (Engage admin console → "Open").
  const target = id.user.isPlatformAdmin && adminWorkspace ? (await getWorkspace(adminWorkspace)) ?? ws : ws;
  const session = sessionUserFor({ ...user, platform_admin: user.platform_admin || id.user.isPlatformAdmin }, target);
  if (target.id !== user.workspace_id) return { user: { ...session, role: "owner", modules: [...MODULES].filter((m) => target.modules.includes(m)) } };
  return { user: session };
}
