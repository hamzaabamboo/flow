import type { ElementType } from 'react';
import {
  BarChart3,
  Calendar,
  CheckSquare,
  Inbox,
  LayoutGrid,
  MessageCircle,
  Target
} from 'lucide-react';

export interface BadgeCounts {
  inbox: number;
  agenda: number;
  tasks: number;
}

export interface NavItem {
  label: string;
  href: string;
  icon: ElementType;
  badgeKey?: keyof BadgeCounts;
  aliases?: string[];
}

const agenda: NavItem = {
  label: 'Agenda',
  href: '/',
  icon: Calendar,
  badgeKey: 'agenda',
  aliases: ['/agenda']
};
const boards: NavItem = {
  label: 'Boards',
  href: '/boards',
  icon: LayoutGrid,
  aliases: ['/board']
};
const tasks: NavItem = { label: 'Tasks', href: '/tasks', icon: CheckSquare, badgeKey: 'tasks' };
const inbox: NavItem = { label: 'Inbox', href: '/inbox', icon: Inbox, badgeKey: 'inbox' };
const chat: NavItem = { label: 'Chat', href: '/chat', icon: MessageCircle };
const habits: NavItem = { label: 'Habits', href: '/habits', icon: Target };
const analytics: NavItem = { label: 'Analytics', href: '/analytics', icon: BarChart3 };

export const SIDEBAR_ITEMS = [agenda, boards, tasks, inbox, chat, habits, analytics];
export const BOTTOM_BAR_ITEMS = { left: [agenda, boards], right: [inbox] };
export const MORE_ITEMS = [tasks, chat, habits, analytics];

const isWithin = (path: string, href: string) => path === href || path.startsWith(`${href}/`);

export const isActiveRoute = ({ href, aliases = [] }: NavItem, path: string) =>
  (href === '/' ? path === '/' : isWithin(path, href)) ||
  aliases.some((alias) => isWithin(path, alias));
