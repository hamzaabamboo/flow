import type { ReactNode } from 'react';
import { Command, LogOut, Settings } from 'lucide-react';
import { usePageContext } from 'vike-react/usePageContext';
import { HStack, VStack } from 'styled-system/jsx';
import { useAuth } from '../../contexts/AuthContext';
import { Avatar } from '../ui/avatar';
import { IconButton } from '../ui/icon-button';
import { Text } from '../ui/text';
import { isActiveRoute, type NavItem } from './navigation';
import { navRow, RowNote } from './NavRow';
import { useBadgeCounts } from './useBadgeCounts';

const SETTINGS: NavItem = { label: 'Settings', href: '/settings', icon: Settings };

interface NavLinkRowProps {
  item: NavItem;
  count?: number;
  onNavigate?: () => void;
}

function NavLinkRow({ item, count = 0, onNavigate }: NavLinkRowProps) {
  const { urlPathname = '/' } = usePageContext();
  const { label, href, icon: Icon } = item;

  return (
    <a
      className={navRow}
      href={href}
      aria-current={isActiveRoute(item, urlPathname) ? 'page' : undefined}
      onClick={onNavigate}
    >
      <Icon aria-hidden />
      {label}
      {count > 0 && <RowNote>{count}</RowNote>}
    </a>
  );
}

interface NavLinksProps {
  items: NavItem[];
  onNavigate?: () => void;
}

export function NavLinks({ items, onNavigate }: NavLinksProps) {
  const counts = useBadgeCounts();

  return (
    <VStack gap="0.5" alignItems="stretch" w="full">
      {items.map((item) => (
        <NavLinkRow
          key={item.href}
          item={item}
          count={item.badgeKey && counts[item.badgeKey]}
          onNavigate={onNavigate}
        />
      ))}
    </VStack>
  );
}

interface ToolRowsProps {
  onOpenCommandBar: () => void;
  timer: ReactNode;
  onNavigate?: () => void;
}

export function ToolRows({ onOpenCommandBar, timer, onNavigate }: ToolRowsProps) {
  return (
    <VStack gap="0.5" alignItems="stretch" w="full">
      <button
        type="button"
        className={navRow}
        onClick={() => {
          onNavigate?.();
          onOpenCommandBar();
        }}
      >
        <Command aria-hidden />
        Command
        <RowNote>⌘K</RowNote>
      </button>
      {timer}
      <NavLinkRow item={SETTINGS} onNavigate={onNavigate} />
    </VStack>
  );
}

export function AccountRow() {
  const { user, logout } = useAuth();

  return (
    <HStack gap="2" w="full" px="2">
      <Avatar name={user?.email || 'User'} size="xs" />
      <Text flex="1" minW="0" color="fg.muted" fontSize="sm" truncate title={user?.email}>
        {user?.email}
      </Text>
      <IconButton
        variant="ghost"
        size="sm"
        onClick={() => void logout()}
        aria-label="Log out"
        title="Log out"
        w={{ base: '11', lg: '8' }}
        h={{ base: '11', lg: '8' }}
      >
        <LogOut />
      </IconButton>
    </HStack>
  );
}
