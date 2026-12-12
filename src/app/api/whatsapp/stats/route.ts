import { NextResponse } from "next/server";
import { allMessages, listAgentEvents, listConversations } from "@/engage/lib/whatsapp/store";

export const dynamic = "force-dynamic";

const RANGES = new Set([1, 7, 30, 90, 365, 0]);

/** Chat stats for a date range: ?days=1|7|30|90|365, or 0 for all time (default 30). */
export async function GET(req: Request) {
  const asked = Number(new URL(req.url).searchParams.get("days") ?? 30);
  const range = RANGES.has(asked) ? asked : 30;
  const [allMsgs, allConvs, allEvents] = await Promise.all([allMessages(), listConversations(), listAgentEvents(1000)]);
  const HOUR = 3_600_000, DAY = 86_400_000;
  const now = Date.now();
  const earliest = allMsgs.reduce((m, x) => Math.min(m, new Date(x.createdAt).getTime()), now);
  const from = range ? now - range * DAY : earliest;
  const inRange = (iso: string | null | undefined) => !!iso && new Date(iso).getTime() >= from;
  const messages = allMsgs.filter((m) => inRange(m.createdAt));
  // Chats with any message in the range.
  const convs = range ? allConvs.filter((c) => inRange(c.lastMessageAt)) : allConvs;
  const events = allEvents.filter((e) => inRange(e.at));

  // Hourly for a day, daily up to 90 days, weekly beyond.
  const span = now - from;
  const size = range === 1 ? HOUR : span <= 90 * DAY ? DAY : 7 * DAY;
  const first = Math.floor(from / size) * size;
  const days: { date: string; inbound: number; ai: number; agent: number }[] = [];
  for (let t = first; t <= now; t += size) days.push({ date: new Date(t).toISOString(), inbound: 0, ai: 0, agent: 0 });
  const bucketOf = (iso: string) => days[Math.floor((new Date(iso).getTime() - first) / size)];

  let inbound = 0, ai = 0, agent = 0, failed = 0;
  for (const m of messages) {
    if (m.direction === "inbound") inbound++;
    if (m.author === "ai") ai++;
    if (m.author === "agent") agent++;
    if (m.status === "failed" || m.status === "undelivered") failed++;
    const d = bucketOf(m.createdAt);
    if (d) {
      if (m.direction === "inbound") d.inbound++;
      else if (m.author === "ai") d.ai++;
      else if (m.author === "agent") d.agent++;
    }
  }

  // First-response time: customer message → next outbound reply in the same chat.
  const sorted = [...messages].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const waiting = new Map<string, number>();
  const responseTimes: number[] = [];
  for (const m of sorted) {
    const t = new Date(m.createdAt).getTime();
    if (m.direction === "inbound") { if (!waiting.has(m.conversationId)) waiting.set(m.conversationId, t); }
    else if (waiting.has(m.conversationId)) { responseTimes.push(t - waiting.get(m.conversationId)!); waiting.delete(m.conversationId); }
  }
  responseTimes.sort((a, b) => a - b);

  const replies = events.filter((e) => e.type === "reply");
  const latency = replies.filter((e) => e.latencyMs).map((e) => e.latencyMs!);

  // Lead funnel
  const stages = { new: 0, qualified: 0, hot: 0, won: 0, lost: 0 };
  let scored = 0, scoreSum = 0;
  for (const c of convs) {
    if (!c.lead) continue;
    stages[c.lead.stage]++;
    scored++;
    scoreSum += c.lead.score;
  }
  const closed = stages.won + stages.lost;

  // What the AI learned from each chat: priority, urgency, mood, language, kind of enquiry, tags and intent.
  const tally = () => new Map<string, number>();
  const bump = (m: Map<string, number>, k: string | undefined | null) => { const v = (k ?? "").trim(); if (v) m.set(v, (m.get(v) ?? 0) + 1); };
  const top = (m: Map<string, number>, n = 8) => [...m.entries()].sort((x, y) => y[1] - x[1]).slice(0, n).map(([label, count]) => ({ label, count }));
  const priority = tally(), urgency = tally(), sentiment = tally(), category = tally(), language = tally(), tags = tally(), intents = tally(), channels = tally();
  for (const c of convs) {
    bump(channels, c.id.startsWith("instagram:") ? "Instagram" : "WhatsApp");
    const l = c.lead;
    if (!l) continue;
    bump(priority, l.priority); bump(urgency, l.urgency); bump(sentiment, l.sentiment); bump(category, l.category); bump(language, l.language);
    for (const g of l.aiTags ?? []) bump(tags, g.toLowerCase());
    if (l.intent) bump(intents, l.intent.length > 60 ? `${l.intent.slice(0, 57)}…` : l.intent);
  }

  return NextResponse.json({
    leads: {
      stages,
      avgScore: scored ? Math.round(scoreSum / scored) : null,
      winRate: closed ? Math.round((stages.won / closed) * 100) : null,
      pipeline: stages.new + stages.qualified + stages.hot,
    },
    totals: {
      conversations: convs.length,
      open: convs.filter((c) => c.status === "open").length,
      needsHuman: convs.filter((c) => c.needsHuman).length,
      aiActive: convs.filter((c) => c.aiEnabled).length,
      inbound, ai, agent, failed,
      automationRate: ai + agent ? Math.round((ai / (ai + agent)) * 100) : 0,
      medianResponseMs: responseTimes.length ? responseTimes[Math.floor(responseTimes.length / 2)] : null,
      avgAiLatencyMs: latency.length ? Math.round(latency.reduce((a, b) => a + b, 0) / latency.length) : null,
      handoffs: events.filter((e) => e.type === "handoff").length,
      errors: events.filter((e) => e.type === "error").length,
      tokens: replies.reduce((s, e) => s + (e.inputTokens ?? 0) + (e.outputTokens ?? 0), 0),
    },
    days,
    range: { days: range, bucket: size === HOUR ? "hour" : size === DAY ? "day" : "week" },
    insights: {
      channels: top(channels), priority: top(priority), urgency: top(urgency), sentiment: top(sentiment),
      category: top(category), language: top(language, 6), tags: top(tags, 12), intents: top(intents, 8),
    },
  });
}
