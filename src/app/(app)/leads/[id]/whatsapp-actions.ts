"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/server/auth";
import { sendWhatsAppMessage } from "@/server/meta/whatsapp";

export type WhatsAppSendState = { error?: string; ok?: boolean } | undefined;

/** Send a WhatsApp message to this lead from the connected number. */
export async function sendWhatsAppAction(leadId: string, _: WhatsAppSendState, formData: FormData): Promise<WhatsAppSendState> {
  const s = await requireUser();
  const message = String(formData.get("message") ?? "");
  const result = await sendWhatsAppMessage(s.org.id, s.user.id, leadId, message);
  if (!result.ok) return { error: result.error };
  revalidatePath(`/leads/${leadId}`, "page");
  return { ok: true };
}
