import type { RefObject } from 'react';
import { Menu, Plus } from 'lucide-react';
import { usePageContext } from 'vike-react/usePageContext';
import { css } from 'styled-system/css';
import { Center, Grid } from 'styled-system/jsx';
import { BOTTOM_BAR_ITEMS, isActiveRoute, MORE_ITEMS, type NavItem } from './navigation';
import { useBadgeCounts } from './useBadgeCounts';

const tab = css({
  display: 'flex',
  position: 'relative',
  gap: '0.5',
  flexDirection: 'column',
  justifyContent: 'center',
  alignItems: 'center',
  minW: '0',
  h: '60px',
  color: 'fg.muted',
  fontSize: 'xs',
  fontWeight: 'medium',
  cursor: 'pointer',
  '&[data-current=true]': { color: 'colorPalette.text' },
  '& svg': { w: '5', h: '5' }
});

const inboxCount = css({
  position: 'absolute',
  top: '1.5',
  left: 'calc(50% + 8px)',
  borderRadius: 'full',
  minW: '4',
  px: '1',
  color: 'fg.default',
  fontSize: '2xs',
  fontWeight: 'semibold',
  fontVariantNumeric: 'tabular-nums',
  textAlign: 'center',
  bg: 'bg.emphasized'
});

interface BottomBarProps {
  isMoreOpen: boolean;
  moreButtonRef?: RefObject<HTMLButtonElement | null>;
  onAdd: () => void;
  onOpenMore: () => void;
}

export function BottomBar({ isMoreOpen, moreButtonRef, onAdd, onOpenMore }: BottomBarProps) {
  const { urlPathname = '/' } = usePageContext();
  const counts = useBadgeCounts();

  const renderTab = (item: NavItem) => {
    const { label, href, icon: Icon, badgeKey } = item;
    const isCurrent = isActiveRoute(item, urlPathname);

    return (
      <a
        key={href}
        className={tab}
        href={href}
        data-current={isCurrent}
        aria-current={isCurrent ? 'page' : undefined}
      >
        <Icon aria-hidden />
        {label}
        {badgeKey === 'inbox' && counts.inbox > 0 && (
          <span className={inboxCount}>{counts.inbox > 99 ? '99+' : counts.inbox}</span>
        )}
      </a>
    );
  };

  return (
    <Grid
      as="nav"
      aria-label="Main"
      display={{ base: 'grid', lg: 'none' }}
      zIndex="40"
      position="fixed"
      right="0"
      bottom="0"
      left="0"
      gap="0"
      gridTemplateColumns="repeat(5, minmax(0, 1fr))"
      borderColor="border.subtle"
      borderTopWidth="1px"
      pb="env(safe-area-inset-bottom)"
      bg="bg.default"
    >
      {BOTTOM_BAR_ITEMS.left.map(renderTab)}
      <button type="button" className={tab} aria-label="Add task" onClick={onAdd}>
        <Center borderRadius="l3" w="11" h="9" color="colorPalette.fg" bg="colorPalette.default">
          <Plus aria-hidden />
        </Center>
      </button>
      {BOTTOM_BAR_ITEMS.right.map(renderTab)}
      <button
        ref={moreButtonRef}
        type="button"
        className={tab}
        data-current={isMoreOpen || MORE_ITEMS.some((item) => isActiveRoute(item, urlPathname))}
        aria-haspopup="dialog"
        aria-expanded={isMoreOpen}
        onClick={onOpenMore}
      >
        <Menu aria-hidden />
        More
      </button>
    </Grid>
  );
}
