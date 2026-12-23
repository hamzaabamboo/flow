import type { ReactNode } from 'react';
import { Command, LogOut, Settings, Timer } from 'lucide-react';
import { usePageContext } from 'vike-react/usePageContext';
import { css } from 'styled-system/css';
import { Box, HStack, VStack } from 'styled-system/jsx';
import { useAuth } from '../../contexts/AuthContext';
import { Avatar } from '../ui/avatar';
import { IconButton } from '../ui/icon-button';
import { Text } from '../ui/text';
import { isActiveRoute, type NavItem } from './navigation';
import { useBadgeCounts } from './useBadgeCounts';

const row = css({
  display: 'flex',
  position: 'relative',
  gap: '2.5',
  alignItems: 'center',
  borderRadius: 'l2',
  w: 'full',
  minH: { base: '11', lg: '34px' },
  px: '2',
  color: 'fg.muted',
  fontSize: { base: 'md', lg: 'sm' },
  fontWeight: 'medium',
  textAlign: 'left',
  cursor: 'pointer',
  _hover: { color: 'fg.default', bg: 'bg.subtle' },
  '&[aria-current=page]': {
    color: 'fg.default',
    bg: 'bg.muted',
    _before: {
      content: '""',
      position: 'absolute',
      left: '0',
      insetBlock: '1.5',
      borderRadius: 'full',
      w: '2px',
      bg: 'colorPalette.default'
    }
  },
  '& svg': { flexShrink: '0', w: '4', h: '4' }
});

function RowNote({ children }: { children: ReactNode }) {
  return (
    <Box as="span" ml="auto" color="fg.muted" fontSize="xs" fontVariantNumeric="tabular-nums">
      {children}
    </Box>
  );
}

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
      className={row}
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
  onOpenTimer: () => void;
  onNavigate?: () => void;
}

export function ToolRows({ onOpenCommandBar, onOpenTimer, onNavigate }: ToolRowsProps) {
  const leaveFor = (open: () => void) => () => {
    onNavigate?.();
    open();
  };

  return (
    <VStack gap="0.5" alignItems="stretch" w="full">
      <button type="button" className={row} onClick={leaveFor(onOpenCommandBar)}>
        <Command aria-hidden />
        Command
        <RowNote>⌘K</RowNote>
      </button>
      <button type="button" className={row} onClick={leaveFor(onOpenTimer)}>
        <Timer aria-hidden />
        Timer
      </button>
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
