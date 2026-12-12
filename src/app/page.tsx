import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/server/auth";
import { Logo, LogoMark } from "@/components/logo";
import { Icon, type IconName } from "@/components/icons";
import { DemoVideo } from "@/components/demo-video";
import { DashboardMock, InboxMock, PasteMock, TeamMock } from "@/components/landing-mocks";
import { BoardViz, BrochureViz, CommissionViz, FairPriceViz, LiveLeadFeed, NovaViz, RotationViz, ScoreViz, VoiceCallViz } from "@/components/landing-live";
import { Reveal } from "@/components/landing-motion";
import { SITE, siteUrl } from "@/lib/site";

export const metadata: Metadata = {
  title: { absolute: SITE.title },
  alternates: { canonical: "/" },
  openGraph: { url: "/" },
  description: SITE.description,
};

const SOURCES = ["Property Finder", "Bayut", "Dubizzle", "Meta Lead Ads", "Google Ads", "WhatsApp", "Instagram", "TikTok", "LinkedIn", "Your website", "Referrals", "Walk-ins", "QR codes", "Spreadsheets"];

type Feature = { icon: IconName; title: string; body: string };

/** The path a lead takes through Orqad; each step links to its section below. */
const JOURNEY: { id: string; icon: IconName; title: string; body: string }[] = [
  { id: "capture", icon: "inbox", title: "Capture", body: "Every portal, ad and chat in one list" },
  { id: "routing", icon: "zap", title: "Assign", body: "Next agent in turn, call within 15 minutes" },
  { id: "pipeline", icon: "funnel", title: "Follow up", body: "Board, tasks, timeline and AI briefs" },
  { id: "listings", icon: "building", title: "Present", body: "Listings, off-plan and the fair price" },
  { id: "brochures", icon: "file", title: "Share", body: "Branded brochures with open alerts" },
  { id: "deals", icon: "wallet", title: "Get paid", body: "Deals, splits and collected commission" },
];

const ENGAGE: Feature[] = [
  { icon: "sparkles", title: "An AI agent on WhatsApp", body: "Trained on your projects and FAQs, with its own name, your business hours and an out-of-hours reply. It hands over to a person when the customer asks or gets frustrated." },
  { icon: "chat", title: "One shared inbox", body: "WhatsApp and Instagram messages together, with assignment, internal notes and @mentions, a pipeline board and search across every conversation." },
  { icon: "target", title: "Every chat scored", body: "AI scores each conversation from 0 to 100 against criteria you write, with priority, urgency, sentiment, language, the next step and suggested replies." },
  { icon: "leads", title: "Chats shared out fairly", body: "Round-robin or least-busy, for all chats or only qualified or hot ones, with a limit per agent and only agents who are available." },
  { icon: "smartphone", title: "Comment to DM on Instagram", body: "Someone comments a keyword on your post. They get a DM straight away and their comment gets a public reply." },
  { icon: "phone", title: "AI voice calls", body: "Call one lead now, or a whole list from a spreadsheet. Recordings, transcripts and summaries are saved for every call." },
];

const AI: Feature[] = [
  { icon: "calendar", title: "Morning brief and Plan my day", body: "Managers get who needs help and what is overdue. Agents get the calls to make first." },
  { icon: "file", title: "Lead brief before every call", body: "Where the lead stands, which homes fit and what to say next." },
  { icon: "layers", title: "Reads your documents", body: "Upload a RERA Form A, title deed, Oqood or permit, and AI fills in the listing. Owner details are left out." },
  { icon: "chart", title: "Reports and team reviews", body: "AI explains which sources and agents win, and prepares a review before each one-to-one." },
];

const MODELS = ["Claude", "ChatGPT", "Gemini", "Meta Llama", "DeepSeek", "Mistral", "Grok", "Qwen", "Kimi", "OpenRouter"];

const DUBAI: [string, string][] = [
  ["Portal leads", "Forward Property Finder, Bayut and Dubizzle enquiries to your lead address and each one becomes a lead."],
  ["UAE phone numbers", "050, +971 and 00971 are matched as one person, so the same buyer is never two leads."],
  ["Land Department prices", "Asking prices and rents compared with DLD registrations for the same community and bedrooms."],
  ["Dirhams and Dubai time", "Budgets, commission, working hours, reminders and reports all follow the UAE."],
  ["RERA and Trakheesi", "Each agent's RERA card is on their profile and brochures. Listings show when a permit is missing."],
  ["Off-plan ready", "UAE off-plan projects with payment plans, unit prices, documents and a map, next to your own projects."],
];

const INTEGRATIONS: [string, string][] = [
  ["Lead email address", "Portal enquiry emails become leads"],
  ["Meta Lead Ads", "Facebook and Instagram forms"],
  ["Google Ads", "Lead form extensions"],
  ["WhatsApp Business", "Official Cloud API or Twilio"],
  ["Webhooks", "Zapier, Make and n8n"],
  ["REST API", "Send in leads from any tool"],
  ["MCP connector", "Use Orqad from Claude or Cursor"],
  ["CSV import and export", "Columns matched for you"],
];

const SAFE = [
  "Every company's data is kept separate, with row-level security in the database",
  "Agents see their own leads; heads and managers see only their own team",
  "Nova asks before it changes anything, unless the owner says otherwise",
  "AI keys are stored encrypted, and you can use your own",
];

const SOON: [string, string][] = [
  ["Mobile app", "iOS and Android, with alerts for new leads. Orqad already works in your phone's browser."],
  ["Portal publishing", "Send your listings to Property Finder, Bayut and Dubizzle."],
  ["Direct portal connections", "Leads straight from the portals, in addition to the lead email address."],
  ["KYC and AML", "A checklist and documents for every deal."],
];

const STEPS: [string, string][] = [
  ["Create your workspace", "It takes under a minute. We call you to confirm your plan, usually within one working day."],
  ["Bring your leads and team", "Import a spreadsheet, connect your portals and ads, and add your agents and who they report to."],
  ["Switch on Engage", "Connect WhatsApp and Instagram, tell the AI about your business, and it starts answering."],
];

const FAQ = [
  { q: "What is the difference between the CRM and Engage?", a: "The CRM is where your team works leads, follow-ups, listings, deals and commission. Engage talks to customers: it answers WhatsApp and Instagram with an AI agent and makes AI voice calls. New people who contact you through Engage become leads in the CRM." },
  { q: "Do I need both?", a: "No. Most teams start with the CRM and switch on Engage when they want AI to answer customers. Both use the same sign-in." },
  { q: "Who is Orqad AI CRM for?", a: "Real estate brokerages, developers' sales teams and independent agents in Dubai and the wider UAE." },
  { q: "Can I bring in leads from Property Finder, Bayut and Dubizzle?", a: "Yes. Forward portal enquiries to your company's lead address and each one becomes a lead. Meta and Google lead forms connect directly, and your website or any other tool can send leads through webhooks or the API." },
  { q: "What happens if an agent doesn't call a new lead?", a: "Every new lead comes with a call task due in 15 minutes. With lead rotation on, a lead nobody contacts in the time you set moves to the next agent, goes to a manager, or drops into a shared pool where any agent can take it. You choose, and you can count only working hours." },
  { q: "How does the fair price check work?", a: "Orqad compares the asking price or rent with the median of Dubai Land Department registrations for the same community and number of bedrooms over the last 12 months. It only gives a view when there are enough deals to be fair: at least 20 sales or 30 rentals." },
  { q: "Will the AI message customers without asking me?", a: "In the CRM, AI drafts and you send, and Nova asks before it changes anything. In Engage, the AI agent replies to customers for you once you switch it on, and you can take over any chat." },
  { q: "Which AI does Orqad use?", a: "Use your company's own key for Claude, ChatGPT, Gemini or any compatible service, such as DeepSeek, Mistral or OpenRouter. Individual agents can add their own key too." },
  { q: "Can my agents see each other's leads?", a: "No. Agents see only their own. Heads and managers see the people who report to them, and owners see the whole company." },
  { q: "Where is my data stored?", a: "In a managed PostgreSQL database that only the Orqad server can read or write. Every company's data is kept separate." },
];

export default async function LandingPage() {
  const session = await getCurrentUser();
  const start = session ? { href: "/dashboard", label: "Go to your dashboard" } : { href: "/signup", label: "Create your workspace" };

  const url = siteUrl();
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Organization", "@id": `${url}/#organization`, name: "Orqad AI", url, logo: `${url}/icon.svg`, slogan: SITE.tagline, areaServed: ["AE", "Dubai"] },
      { "@type": "WebSite", "@id": `${url}/#website`, name: SITE.name, url, inLanguage: "en-AE", publisher: { "@id": `${url}/#organization` } },
      {
        "@type": "SoftwareApplication",
        name: SITE.name,
        url,
        description: SITE.description,
        applicationCategory: "BusinessApplication",
        applicationSubCategory: "Real estate CRM",
        operatingSystem: "Web",
        areaServed: "AE",
        featureList: [...JOURNEY.map((j) => `${j.title}: ${j.body}`), ...ENGAGE.map((f) => f.title), ...AI.map((f) => f.title)],
        publisher: { "@id": `${url}/#organization` },
      },
      {
        "@type": "VideoObject",
        name: "Orqad AI product demo",
        description: "A walk through the Orqad AI real estate CRM: leads from every portal, the dashboard, lead timelines, WhatsApp brochures and closed deals.",
        thumbnailUrl: `${url}/video/orqad-demo-poster.jpg`,
        contentUrl: `${url}/video/orqad-demo.mp4`,
        uploadDate: "2026-12-12",
        duration: "PT1M44S",
        publisher: { "@id": `${url}/#organization` },
      },
      { "@type": "FAQPage", mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) },
    ],
  };

  const wrap = "mx-auto max-w-6xl px-4 md:px-6";
  const cta = "btn h-12 rounded-full bg-ink px-6 text-base text-white hover:bg-ink-soft";
  const h2 = "text-3xl font-extrabold leading-[1.08] text-balance md:text-5xl";

  return (
    <div className="overflow-x-clip bg-cream text-ink">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />

      <header className="sticky top-0 z-30 border-b border-line/70 bg-cream/90 backdrop-blur">
        <div className={`${wrap} flex items-center justify-between gap-4 py-3`}>
          <Link href="/" aria-label="Orqad AI CRM home"><Logo /></Link>
          <nav className="hidden items-center gap-6 text-sm font-medium text-slate md:flex" aria-label="Sections">
            <a href="#demo" className="hover:text-ink">Demo</a>
            <a href="#crm" className="hover:text-ink">CRM</a>
            <a href="#engage" className="hover:text-ink">Engage</a>
            <a href="#ai" className="hover:text-ink">AI</a>
            <a href="#team" className="hover:text-ink">Teams</a>
            <a href="#faq" className="hover:text-ink">FAQ</a>
          </nav>
          <div className="flex items-center gap-2">
            {session ? (
              <Link href="/dashboard" className="btn h-10 rounded-full bg-ink px-5 text-white hover:bg-ink-soft">Dashboard <Icon name="arrowRight" /></Link>
            ) : (
              <>
                <Link href="/login" className="px-2 text-sm font-medium text-slate hover:text-ink sm:px-3">Sign in</Link>
                <Link href="/signup" className="btn h-10 rounded-full bg-ink px-5 text-white hover:bg-ink-soft">Get started</Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        {/* Hero: leads arrive live, scored and handed out */}
        <section className={`${wrap} grid grid-cols-1 items-center gap-12 pb-16 pt-10 lg:grid-cols-[1.05fr_1fr] lg:gap-14 lg:pb-24 lg:pt-16`}>
          <div>
            <p className="w-fit rounded-full border border-line bg-white px-3.5 py-1 text-sm font-semibold text-slate">The AI real estate CRM for Dubai and the UAE</p>
            <h1 className="mt-5 text-5xl font-extrabold leading-[1.02] tracking-[-0.04em] lg:text-7xl">
              Where Business Meets Intelligence<span className="text-coral">.</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg text-slate">
              Every lead from every portal lands in one list, scored and given to the next agent with a call due in 15 minutes.{" "}
              <strong className="text-violet">Engage</strong> answers WhatsApp, Instagram and the phone. The{" "}
              <strong className="text-coral-dark">CRM</strong> takes it to commission.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href={start.href} className={cta}>{start.label} <Icon name="arrowRight" /></Link>
              <a href="#demo" className="btn h-12 rounded-full border border-ink/20 px-6 text-base hover:bg-white">Watch the demo</a>
            </div>
            <dl className="mt-10 grid max-w-lg grid-cols-3 gap-4 border-t border-line pt-6">
              {[["17", "lead sources tracked"], ["15 min", "call task on every new lead"], ["12 mo", "of DLD sales behind each price check"]].map(([n, l]) => (
                <div key={l}><dt className="text-2xl font-extrabold md:text-3xl">{n}</dt><dd className="mt-1 text-sm leading-snug text-slate">{l}</dd></div>
              ))}
            </dl>
          </div>
          <LiveLeadFeed />
        </section>

        {/* Sources, moving */}
        <section className="border-y border-line bg-white py-5" aria-label="Where leads come from">
          <div className="flex items-center gap-6">
            <p className="hidden shrink-0 pl-6 text-sm font-bold md:block">Bring in leads from</p>
            <div className="relative min-w-0 flex-1 overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_8%,#000_92%,transparent)]">
              <ul className="marquee flex w-max gap-2">
                {[...SOURCES, ...SOURCES].map((s, i) => (
                  <li key={i} aria-hidden={i >= SOURCES.length} className="whitespace-nowrap rounded-full border border-line bg-cream px-3.5 py-1 text-sm font-medium text-ink/80">{s}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* Product demo video */}
        <section id="demo" className="scroll-mt-16 py-16 lg:py-24" aria-labelledby="demo-title">
          <div className={wrap}>
            <Reveal className="mx-auto max-w-2xl text-center">
              <p className="text-sm font-bold uppercase tracking-[0.14em] text-coral-dark">See it in action</p>
              <h2 id="demo-title" className={`mt-3 ${h2}`}>Orqad AI in under two minutes</h2>
              <p className="mt-4 text-lg text-slate">
                A walk through the real app: leads arriving from every portal, the dashboard, a lead&apos;s timeline, brochures sent on WhatsApp and deals closed.
              </p>
            </Reveal>
            <Reveal className="mx-auto mt-10 max-w-5xl">
              <DemoVideo src="/video/orqad-demo.mp4" poster="/video/orqad-demo-poster.jpg" label="Orqad AI product demo" />
            </Reveal>
          </div>
        </section>

        {/* CRM: the path a lead takes */}
        <section id="crm" className="scroll-mt-16 bg-white py-16 lg:py-24">
          <div className={wrap}>
            <Reveal className="max-w-3xl">
              <ProductPill name="CRM" className="bg-coral text-ink" />
              <h2 className={`mt-4 ${h2}`}>From first enquiry to collected commission</h2>
              <p className="mt-4 text-lg text-slate">One place for the whole sale. Follow a lead through Orqad, step by step.</p>
            </Reveal>
            <ol className="mt-10 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
              {JOURNEY.map((j, i) => (
                <Reveal as="li" key={j.id} delay={i * 70}>
                  <a href={`#${j.id}`} className="group flex h-full flex-col rounded-2xl border border-line bg-cream p-4 transition hover:-translate-y-0.5 hover:border-coral hover:bg-white">
                    <span className="flex items-center justify-between">
                      <span className="grid h-9 w-9 place-items-center rounded-xl bg-peach text-coral-dark transition group-hover:bg-coral group-hover:text-ink"><Icon name={j.icon} className="h-4 w-4" /></span>
                      <span className="font-mono text-xs text-slate">0{i + 1}</span>
                    </span>
                    <span className="mt-3 font-bold">{j.title}</span>
                    <span className="mt-0.5 text-sm leading-snug text-slate">{j.body}</span>
                  </a>
                </Reveal>
              ))}
            </ol>
          </div>
        </section>

        <Dive
          id="capture" step="01" eyebrow="Capture" title="Every lead in one list, never counted twice"
          body="Portal emails, ad forms, chats, your website and spreadsheets all land in the same place. Each lead gets a score from what it tells you, so the best ones are called first."
          points={[
            "Portal enquiries arrive through your company's own lead email address",
            "UAE numbers in any format are matched, so a repeat enquiry joins the existing lead",
            "Find and merge duplicates that share a phone or email",
            "Import a spreadsheet: columns, budgets like “1.8M” and community nicknames are understood",
          ]}
          visual={<ScoreViz />}
        />
        <Dive
          id="routing" step="02" eyebrow="Assign" title="No lead waits. No lead gets lost." tone="cream" flip
          body="Each new lead goes to the agent who has waited longest for one, with a call task due in 15 minutes. If nobody calls in time, Orqad acts for you."
          points={[
            "Pass it to the next agent, up to a limit you set",
            "Or send it to a manager, or to a shared pool where the first agent to take it wins",
            "Count only your working hours, in Dubai time",
            "Old leads with no activity get a reminder, so nobody goes cold",
          ]}
          visual={<RotationViz />}
        />
        <Dive
          id="pipeline" step="03" eyebrow="Follow up" title="Every client on one page, every lead on one board"
          body="Drag leads from New to Won, or work the table. Calls, WhatsApps, emails and viewings sit on one timeline, with the next task always set."
          points={[
            "Quick views: not called yet, hot, no activity in 3 days, close to closing, unassigned",
            "Save your own views or share them with the team; edit and export in bulk",
            "Say or type what happened after a call, and AI logs it and sets the next task",
            "Tasks, call-backs, site visits and a calendar, for you or your team",
          ]}
          visual={<BoardViz />}
        />
        <Dive
          id="listings" step="04" eyebrow="Present" title="Price it right, with Land Department proof" tone="cream" flip
          body="Every listing and brochure shows how the price compares with what really sold nearby. Orqad compares it with the median of DLD sales for the same community and bedrooms over the last 12 months."
          points={[
            "A view is given only when there are at least 20 sales or 30 rentals",
            "Listings with leads that match, and ready-made text to share on WhatsApp",
            "Explore UAE off-plan projects on a map, with payment plans, unit prices and documents",
            "Your own projects, with units marked available, reserved or sold",
          ]}
          visual={<FairPriceViz />}
        />
        <Dive
          id="brochures" step="05" eyebrow="Share" title="Know the moment they open your brochure"
          body="Build a brochure with your logo, your photo and your RERA card for any off-plan project, then send the link on WhatsApp. When the client opens it, you get an alert. That's when you call."
          points={[
            "Choose from 12 sections: prices, payment plan, floor plans, location, the developer and more",
            "AED or USD, your brand colours and a personal letter to the client",
            "AI writes the “why this project” part, and you check it before sharing",
            "Each open is added to the lead's timeline",
          ]}
          visual={<BrochureViz />}
        />
        <Dive
          id="deals" step="06" eyebrow="Get paid" title="Commission worked out, not argued over" tone="cream" flip
          body="Record a sale, off-plan booking or rental once. The co-broker's share comes off first, then the rest splits between the agent and the company, and you follow it from booked to collected."
          points={[
            "Paste a booking form and AI fills in the deal",
            "See what is booked, invoiced and collected at a glance",
            "Top closers ranked by commission booked",
          ]}
          visual={<CommissionViz />}
        />

        {/* Engage */}
        <section id="engage" className="checker scroll-mt-16 bg-ink py-16 text-white lg:py-24">
          <div className={wrap}>
            <Reveal className="max-w-3xl">
              <ProductPill name="Engage" className="bg-violet text-white" />
              <h2 className={`mt-4 ${h2}`}>Answer every customer in seconds, day or night</h2>
              <p className="mt-4 text-lg text-white/70">
                Your AI agent replies on WhatsApp and Instagram, and calls leads by phone. Everyone new who gets in touch becomes a lead in the CRM, scored and assigned.
              </p>
            </Reveal>
            <div className="mt-10 grid grid-cols-1 gap-5 lg:grid-cols-2">
              <Reveal><InboxMock /></Reveal>
              <Reveal delay={120}><VoiceCallViz /></Reveal>
            </div>
            <ul className="mt-12 grid gap-px overflow-hidden rounded-3xl border border-white/10 bg-white/10 sm:grid-cols-2 lg:grid-cols-3">
              {ENGAGE.map((f) => (
                <li key={f.title} className="bg-ink p-6">
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-violet text-white"><Icon name={f.icon} className="h-5 w-5" /></span>
                  <h3 className="mt-4 font-bold">{f.title}</h3>
                  <p className="mt-1 text-white/70">{f.body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* AI */}
        <section id="ai" className="scroll-mt-16 py-16 lg:py-24">
          <div className={wrap}>
            <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-2 lg:gap-14">
              <Reveal>
                <p className="text-sm font-bold uppercase tracking-[0.14em] text-violet">Nova, your assistant</p>
                <h2 className={`mt-3 ${h2}`}>Tell Nova. It does the work.</h2>
                <p className="mt-4 text-lg text-slate">
                  Ask about your pipeline, or tell Nova to find leads, reassign them, set tasks and targets, or search off-plan projects, in plain words. It works with your permissions and asks before it changes anything.
                </p>
                <p className="mt-6 text-sm font-bold">Works with the AI you choose</p>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {MODELS.map((m) => <li key={m} className="rounded-full border border-line bg-white px-3 py-1 text-sm font-medium">{m}</li>)}
                </ul>
              </Reveal>
              <Reveal delay={120}><NovaViz /></Reveal>
            </div>
            <Reveal className="mt-14">
              <h3 className="text-2xl font-extrabold">Let AI do the typing</h3>
              <p className="mt-2 max-w-2xl text-slate">Paste a chat, an email or a booking form, or say what happened after a call. AI fills in the form and you check it.</p>
              <div className="mt-6"><PasteMock /></div>
            </Reveal>
            <ul className="mt-12 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
              {AI.map((f) => <Item key={f.title} f={f} icon="bg-violet-soft text-violet" text="text-slate" />)}
            </ul>
          </div>
        </section>

        {/* Team */}
        <section id="team" className="scroll-mt-16 bg-white py-16 lg:py-24">
          <div className={wrap}>
            <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[1fr_1.15fr] lg:gap-14">
              <Reveal>
                <p className="text-sm font-bold uppercase tracking-[0.14em] text-coral-dark">Teams and reports</p>
                <h2 className={`mt-3 ${h2}`}>See how every team is doing</h2>
                <p className="mt-4 max-w-lg text-lg text-slate">
                  The dashboard opens on the one call that matters most. Owners see what brings in revenue; heads and managers see their own team.
                </p>
                <ul className="mt-6 space-y-3">
                  {[
                    "How many leads were called within 15 minutes",
                    "Monthly targets for calls, site visits and deals",
                    "Daily check-in and check-out, and the work each person logged",
                    "Reports by agent and by source, with lost reasons, to see which portals and ads bring deals",
                  ].map((p) => <li key={p} className="flex items-start gap-3"><Icon name="check" className="mt-1 h-4 w-4 shrink-0 text-coral-dark" /> {p}</li>)}
                </ul>
              </Reveal>
              <Reveal delay={120}><DashboardMock /></Reveal>
            </div>
            <div className="mt-14 grid grid-cols-1 items-center gap-10 lg:grid-cols-2 lg:gap-14">
              <Reveal className="lg:order-2">
                <h3 className="text-2xl font-extrabold">Everyone sees what they should, and nothing more</h3>
                <p className="mt-3 text-slate">
                  Set who reports to whom across Sales, Off-plan, Leasing, Telesales and Marketing. Support staff can help without taking leads.
                </p>
              </Reveal>
              <Reveal><TeamMock /></Reveal>
            </div>
          </div>
        </section>

        {/* Dubai */}
        <section id="dubai" className="scroll-mt-16 bg-coral py-16 lg:py-20">
          <div className={wrap}>
            <h2 className={`${h2} max-w-3xl`}>Built for how Dubai sells property</h2>
            <dl className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
              {DUBAI.map(([t, d], i) => (
                <Reveal key={t} delay={i * 60} className="border-t-2 border-ink pt-4">
                  <dt className="text-lg font-bold">{t}</dt>
                  <dd className="mt-1 text-ink/85">{d}</dd>
                </Reveal>
              ))}
            </dl>
          </div>
        </section>

        {/* Integrations */}
        <section className="py-16 lg:py-24">
          <div className={wrap}>
            <Reveal className="max-w-2xl">
              <h2 className={h2}>Connects to the tools you already use</h2>
              <p className="mt-4 text-lg text-slate">Leads come in on their own, and your data goes where you need it.</p>
            </Reveal>
            <ul className="mt-10 grid grid-cols-2 gap-3 md:grid-cols-4">
              {INTEGRATIONS.map(([t, d], i) => (
                <Reveal as="li" key={t} delay={i * 50} className="rounded-2xl border border-line bg-white p-5">
                  <p className="font-bold">{t}</p>
                  <p className="mt-1 text-sm text-slate">{d}</p>
                </Reveal>
              ))}
            </ul>
          </div>
        </section>

        {/* Start, safety and what's next */}
        <section className="bg-white py-16 lg:py-24">
          <div className={wrap}>
            <h2 className={h2}>Getting started</h2>
            <ol className="mt-8 grid gap-4 md:grid-cols-3">
              {STEPS.map(([t, d], i) => (
                <Reveal as="li" key={t} delay={i * 80} className="rounded-3xl bg-cream p-6">
                  <span className="grid h-9 w-9 place-items-center rounded-full bg-ink font-bold text-white">{i + 1}</span>
                  <h3 className="mt-4 text-lg font-bold">{t}</h3>
                  <p className="mt-1 text-slate">{d}</p>
                </Reveal>
              ))}
            </ol>
            <div className="mt-14 grid gap-10 lg:grid-cols-2 lg:gap-14">
              <div>
                <h3 className="flex items-center gap-2 text-2xl font-extrabold"><Icon name="shield" className="h-6 w-6 text-coral-dark" /> Your data stays yours</h3>
                <ul className="mt-4 space-y-3">
                  {SAFE.map((p) => (
                    <li key={p} className="flex items-start gap-3"><Icon name="check" className="mt-1 h-4 w-4 shrink-0 text-coral-dark" /> {p}</li>
                  ))}
                </ul>
              </div>
              <div id="roadmap" className="scroll-mt-20">
                <h3 className="text-2xl font-extrabold">Coming next</h3>
                <dl className="mt-4 space-y-3">
                  {SOON.map(([t, d]) => (
                    <div key={t}><dt className="inline font-bold">{t}.</dt> <dd className="inline text-slate">{d}</dd></div>
                  ))}
                </dl>
              </div>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="scroll-mt-16 py-16 lg:py-24">
          <div className={`${wrap} grid grid-cols-1 gap-8 lg:grid-cols-[1fr_2fr] lg:gap-14`}>
            <h2 className={h2}>Questions, answered</h2>
            <div className="divide-y divide-line rounded-3xl border border-line bg-white">
              {FAQ.map((f) => (
                <details key={f.q} className="group px-5 py-4 sm:px-6">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold [&::-webkit-details-marker]:hidden">
                    {f.q}
                    <Icon name="plus" className="h-4 w-4 shrink-0 text-slate transition group-open:rotate-45" />
                  </summary>
                  <p className="mt-3 text-slate">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className={`${wrap} pb-16`}>
          <div className="checker rounded-[2rem] bg-ink px-6 py-14 text-center text-white md:px-12">
            <span className="inline-block float-y"><LogoMark size={56} /></span>
            <h2 className={`mx-auto mt-5 max-w-3xl ${h2}`}>Answer faster. Close more.</h2>
            <p className="mx-auto mt-4 max-w-xl text-white/70">Every lead called on time, every price backed by real sales, every commission accounted for.</p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Link href={start.href} className="btn h-12 rounded-full bg-coral px-6 text-base text-ink hover:bg-white">{start.label} <Icon name="arrowRight" /></Link>
              {!session && <Link href="/login" className="btn h-12 rounded-full border border-white/30 px-6 text-base hover:bg-white/10">Sign in</Link>}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-white">
        <div className={`${wrap} flex flex-wrap items-center justify-between gap-x-6 gap-y-4 py-8 text-sm text-slate`}>
          <Logo />
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            <a href="#crm" className="hover:text-ink">CRM</a>
            <a href="#engage" className="hover:text-ink">Engage</a>
            <Link href="/market-data" className="hover:text-ink">Market data</Link>
            <Link href="/privacy" className="hover:text-ink">Privacy Policy</Link>
            <Link href="/terms" className="hover:text-ink">Terms of Service</Link>
            <Link href="/data-deletion" className="hover:text-ink">Data Deletion</Link>
            <Link href="/login" className="hover:text-ink">Sign in</Link>
            <Link href="/signup" className="hover:text-ink">Create workspace</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

/** One step of the CRM journey: words on one side, a live picture on the other. */
function Dive({ id, step, eyebrow, title, body, points, visual, flip = false, tone = "white" }: { id: string; step: string; eyebrow: string; title: string; body: string; points: string[]; visual: React.ReactNode; flip?: boolean; tone?: "white" | "cream" }) {
  return (
    <section id={id} className={`scroll-mt-16 py-14 lg:py-20 ${tone === "white" ? "bg-white" : "bg-cream"}`}>
      <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-10 px-4 md:px-6 lg:grid-cols-2 lg:gap-16">
        <Reveal className={flip ? "lg:order-2" : ""}>
          <p className="flex items-center gap-3 text-sm font-bold uppercase tracking-[0.14em] text-coral-dark">
            <span className="font-mono tracking-normal text-slate">{step}</span><span className="h-px w-8 bg-coral" />{eyebrow}
          </p>
          <h2 className="mt-3 text-3xl font-extrabold leading-[1.1] text-balance md:text-4xl">{title}</h2>
          <p className="mt-4 text-lg text-slate">{body}</p>
          <ul className="mt-6 space-y-3">
            {points.map((p) => <li key={p} className="flex items-start gap-3"><Icon name="check" className="mt-1 h-4 w-4 shrink-0 text-coral-dark" /> {p}</li>)}
          </ul>
        </Reveal>
        <Reveal delay={120}>{visual}</Reveal>
      </div>
    </section>
  );
}

function ProductPill({ name, className }: { name: string; className: string }) {
  return <p className={`w-fit rounded-full px-4 py-1.5 text-sm font-extrabold ${className}`}>Orqad AI {name}</p>;
}

function Item({ f, icon, text }: { f: Feature; icon: string; text: string }) {
  return (
    <li className="flex gap-4">
      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${icon}`}><Icon name={f.icon} className="h-5 w-5" /></span>
      <div>
        <h3 className="font-bold">{f.title}</h3>
        <p className={`mt-1 ${text}`}>{f.body}</p>
      </div>
    </li>
  );
}
