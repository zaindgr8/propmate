/** Labels for the AI agent's contact profiles (chat profiles and analytics). */
// Freya's stages (set by the n8n Profile Updater).
export const STAGES: Record<string, { label: string; chip: string }> = {
  new: { label: "New", chip: "bg-panel-2 text-ink-2" },
  engaged: { label: "Engaged", chip: "bg-info-soft text-info" },
  qualified: { label: "Qualified", chip: "bg-brand-soft text-brand" },
  booking_link_sent: { label: "Booking link sent", chip: "bg-ai-soft text-ai" },
  member: { label: "Member", chip: "bg-ok-soft text-ok" },
  handoff: { label: "Handoff", chip: "bg-warn-soft text-warn" },
  opted_out: { label: "Opted out", chip: "bg-danger-soft text-danger" },
};

export const LABELS: Record<string, string> = {
  new: "New", free_class: "Free class", website_signup: "Website signup", course_or_resources: "Course / resources",
  aaa_member: "AAA member", event_attendee: "Event attendee", founder_call: "Founder call",
  general_info: "General info", aaa: "AAA", event: "Event", founder_meeting: "Founder meeting", business_ai: "Business AI", other: "Other",
};
