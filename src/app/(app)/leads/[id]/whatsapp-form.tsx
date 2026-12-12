"use client";

import { useActionState } from "react";
import { sendWhatsAppAction } from "./whatsapp-actions";
import { AiFill } from "@/components/ai-fill";

export function WhatsAppForm({ leadId }: { leadId: string }) {
  const [state, action, pending] = useActionState(sendWhatsAppAction.bind(null, leadId), undefined);
  return (
    <form action={action} className="space-y-2 border-t border-line pt-4">
      <textarea name="message" required rows={2} maxLength={4000} placeholder="Message on WhatsApp…" className="input" />
      {state?.error && <p className="text-sm text-coral-dark">{state.error}</p>}
      {state?.ok && <p className="text-sm text-brand-dark">Sent.</p>}
      <div className="flex items-center justify-between gap-3">
        <AiFill kind="lead_whatsapp" target="message" leadId={leadId} />
        <button disabled={pending} className="btn-primary">{pending ? "Sending…" : "Send on WhatsApp"}</button>
      </div>
      <p className="text-xs text-slate-500">Text messages only work within 24 hours of the lead&apos;s last message, unless you use a template.</p>
    </form>
  );
}
