import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { css } from 'styled-system/css';
import { Box } from 'styled-system/jsx';
import { useWebSocket } from '../../hooks/useWebSocket';
import { TimerProvider } from '../Pomodoro';
import { onOpenQuickAdd } from '../QuickAdd/openQuickAdd';
import { BottomBar } from './BottomBar';
import { MoreSheet } from './MoreSheet';
import { Sidebar } from './Sidebar';
import { useSpaceColor } from './SpaceColor';
import { TimerSheet } from './TimerEntry';
import { TopBar } from './TopBar';

const CommandBar = lazy(() =>
  import('../CommandBar/CommandBar').then((m) => ({ default: m.CommandBar }))
);
const QuickAddDialog = lazy(() =>
  import('../QuickAdd/QuickAddDialog').then((m) => ({ default: m.QuickAddDialog }))
);

const shell = css({
  '--top-bar-height': { base: '48px', lg: '52px' },
  // Lets the last rows of a page scroll free of a message
  '--message-room': { base: '72px', lg: '0px' },
  '--bottom-bar-height': { base: 'calc(61px + env(safe-area-inset-bottom))', lg: '0px' },
  minH: '100dvh',
  bg: 'bg.canvas'
});

type Overlay = 'command' | 'quick-add' | 'more' | 'timer';

interface Shown {
  overlay: Overlay | null;
  isFromMore: boolean;
}

const showOverlay = (current: Shown, overlay: Overlay): Shown =>
  current.overlay === overlay
    ? current
    : {
        overlay,
        isFromMore: current.overlay === 'more' || (current.overlay !== null && current.isFromMore)
      };

export function AppShell({ children }: { children: ReactNode }) {
  const [{ overlay, isFromMore }, setShown] = useState<Shown>({
    overlay: null,
    isFromMore: false
  });
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const [dueDay, setDueDay] = useState<string>();
  useWebSocket();
  useSpaceColor();

  const toggle = (name: Overlay) => (isOpen: boolean) =>
    setShown((current) => {
      if (isOpen) return showOverlay(current, name);
      return current.overlay === name ? { ...current, overlay: null } : current;
    });
  const openCommandBar = () => toggle('command')(true);
  const openQuickAdd = (day?: string) => {
    setDueDay(day);
    toggle('quick-add')(true);
  };
  const openTimer = () => toggle('timer')(true);
  // The row of More that opened an overlay is gone when that overlay closes
  const finalFocusEl = () => (isFromMore ? moreButtonRef.current : null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isCommandBar = (e.metaKey || e.ctrlKey) && e.key === 'k';
      const isQuickAdd = e.ctrlKey && !e.metaKey && e.key === 'n';
      if (!isCommandBar && !isQuickAdd) return;

      e.preventDefault();
      e.stopPropagation();
      if (isQuickAdd) setDueDay(undefined);
      // Quick Add may hold typed text, so the command bar does not replace it
      setShown((current) =>
        showOverlay(
          current,
          isQuickAdd || current.overlay === 'quick-add' ? 'quick-add' : 'command'
        )
      );
    };

    window.addEventListener('keydown', handleKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', handleKeyDown, { capture: true });
  }, []);

  useEffect(() => onOpenQuickAdd(openQuickAdd), []);

  return (
    <TimerProvider>
      <div className={shell}>
        <Sidebar onOpenCommandBar={openCommandBar} />

        <Box ml={{ base: '0', lg: '232px' }}>
          <TopBar
            onAdd={() => openQuickAdd()}
            onOpenCommandBar={openCommandBar}
            onOpenTimer={openTimer}
          />
          <Box
            as="main"
            maxW="1600px"
            mx="auto"
            p={{ base: '3', lg: '6' }}
            pb={{
              base: 'calc(var(--bottom-bar-height) + 12px + var(--message-room))',
              lg: '6'
            }}
          >
            {children}
          </Box>
        </Box>

        <BottomBar
          isMoreOpen={overlay === 'more'}
          moreButtonRef={moreButtonRef}
          onAdd={() => openQuickAdd()}
          onOpenMore={() => toggle('more')(true)}
        />
        <MoreSheet
          open={overlay === 'more'}
          onOpenChange={toggle('more')}
          onOpenCommandBar={openCommandBar}
          onOpenTimer={openTimer}
        />

        <Suspense fallback={null}>
          <CommandBar
            open={overlay === 'command'}
            onOpenChange={toggle('command')}
            finalFocusEl={finalFocusEl}
          />
        </Suspense>
        <Suspense fallback={null}>
          <QuickAddDialog
            open={overlay === 'quick-add'}
            dueDay={dueDay}
            onOpenChange={toggle('quick-add')}
            finalFocusEl={finalFocusEl}
          />
        </Suspense>
        <TimerSheet
          open={overlay === 'timer'}
          onOpenChange={toggle('timer')}
          finalFocusEl={finalFocusEl}
        />
      </div>
    </TimerProvider>
  );
}
