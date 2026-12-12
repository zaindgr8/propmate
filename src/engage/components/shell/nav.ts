import {
  BarChart3, Bot, Building2, FilePlus2, History, Home as HomeIcon, PlugZap, Kanban, LayoutDashboard, LayoutGrid, ListChecks, Megaphone, MessageCircle, PhoneCall,
  PhoneOutgoing, ShieldCheck, UserCog, Users, type LucideIcon, type LucideProps,
} from 'lucide-react';
import type { ReactElement } from 'react';
import type { ModuleKey, SessionUser } from '@/engage/lib/auth/modules';
import { Instagram } from '@/engage/components/shell/instagram-icon';

/** A lucide icon, or one drawn to match (e.g. Instagram). */
export type NavIcon = LucideIcon | ((props: LucideProps) => ReactElement);
export interface NavItem { href: string; label: string; icon: NavIcon; hint?: string }
export interface NavSection { module?: ModuleKey; title?: string; icon?: LucideIcon; items: NavItem[]; /** Shown as a dropdown that opens and closes. */ collapsible?: boolean }

export const NAV: NavSection[] = [
  { items: [{ href: '/engage', label: 'Dashboard', icon: LayoutDashboard, hint: 'Both channels at a glance' }] },
  {
    module: 'whatsapp', title: 'WhatsApp & Instagram', icon: MessageCircle,
    items: [
      { href: '/whatsapp', label: 'WhatsApp', icon: MessageCircle, hint: 'Your WhatsApp chats' },
      { href: '/whatsapp?channel=instagram', label: 'Instagram', icon: Instagram, hint: 'Your Instagram messages' },
      { href: '/whatsapp/leads', label: 'Leads', icon: Users, hint: 'Lead profiles from your WhatsApp agent' },
      { href: '/whatsapp/pipeline', label: 'Pipeline', icon: Kanban, hint: 'Drag chats between stages' },
      { href: '/whatsapp/history', label: 'History', icon: History, hint: 'Search every message' },
      { href: '/whatsapp/team', label: 'Chat assignment', icon: UserCog, hint: 'Who gets which chats, and AI scoring' },
      { href: '/whatsapp/agent', label: 'AI agent', icon: Bot, hint: 'Who replies, persona and handoff' },
      { href: '/whatsapp/analytics', label: 'Analytics', icon: BarChart3, hint: 'Funnel and response times' },
    ],
  },
  {
    module: 'calls', title: 'Voice calls', icon: PhoneCall,
    items: [
      { href: '/calls', label: 'Overview', icon: LayoutGrid, hint: 'How your voice agents are performing' },
      { href: '/calls/leads', label: 'Leads', icon: Users, hint: 'Who to call and what to do next' },
      { href: '/calls/new', label: 'New call', icon: PhoneOutgoing, hint: 'An AI agent calls one person now' },
      { href: '/calls/bulk', label: 'Bulk campaign', icon: Megaphone, hint: 'Upload a list and call everyone' },
      { href: '/calls/campaigns', label: 'Campaigns', icon: ListChecks, hint: 'Progress of bulk campaigns' },
      { href: '/calls/history', label: 'Call history', icon: History, hint: 'Recordings, transcripts and outcomes' },
    ],
  },
];

const ROOTS = new Set(['/engage', '/whatsapp', '/calls', '/proptech']);
export const isActive = (href: string, path: string) => {
  // Listing Detail pages belong to "Auto Listing".
  if (href === '/proptech') return path === '/proptech' || path.startsWith('/proptech/listings/');
  return ROOTS.has(href) ? path === href : path === href || path.startsWith(`${href}/`);
};

/** PropTech (Dubai real estate): shown only to agencies with the proptech_auto_listing feature flag. */
export function proptechSection(user: SessionUser): NavSection {
  const items: NavItem[] = [
    { href: '/proptech', label: 'Auto Listing', icon: HomeIcon, hint: 'Every listing, its status and portals' },
    { href: '/proptech/new', label: 'New Listing', icon: FilePlus2, hint: 'Upload Form A and photos, the AI does the rest' },
    { href: '/proptech/compliance', label: 'Compliance', icon: ShieldCheck, hint: 'Form A, Trakheesi permits and expiry alerts' },
  ];
  if (user.role === 'owner' || user.role === 'admin' || user.platformAdmin) items.push({ href: '/proptech/settings', label: 'Portal Settings', icon: PlugZap, hint: 'Property Finder, Bayut and agent numbers' });
  return { title: 'PropTech', icon: Building2, items, collapsible: true };
}

/** The Engage nav sections this user can see. Get started, settings and billing live in the shared Admin section (components/product-nav.tsx). */
export function navFor(user: SessionUser, features: string[] = []): NavSection[] {
  // Listings live in Orqad AI CRM; the PropTech pages stay reachable by link only while they move across.
  void features;
  return NAV.filter((s) => !s.module || user.modules.includes(s.module));
}

/** Engage owners and admins may change its settings and billing. */
export const canManageEngage = (user: SessionUser) => user.role === 'owner' || user.role === 'admin' || !!user.platformAdmin;
