import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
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
  '--bottom-bar-height': { base: 'calc(61px + env(safe-area-inset-bottom))', lg: '0px' },
  minH: '100dvh',
  bg: 'bg.canvas'
});

type Overlay = 'command' | 'quick-add' | 'more' | 'timer';

export function AppShell({ children }: { children: ReactNode }) {
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const [dueDay, setDueDay] = useState<string>();
  useWebSocket();
  useSpaceColor();

  const toggle = (name: Overlay) => (isOpen: boolean) =>
    setOverlay((current) => (isOpen ? name : current === name ? null : current));
  const openCommandBar = () => setOverlay('command');
  const openQuickAdd = (day?: string) => {
    setDueDay(day);
    setOverlay('quick-add');
  };
  const openTimer = () => setOverlay('timer');

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isCommandBar = (e.metaKey || e.ctrlKey) && e.key === 'k';
      const isQuickAdd = e.ctrlKey && !e.metaKey && e.key === 'n';
      if (!isCommandBar && !isQuickAdd) return;

      e.preventDefault();
      e.stopPropagation();
      if (isQuickAdd) setDueDay(undefined);
      // Quick Add may hold typed text, so the command bar does not replace it
      setOverlay((current) => (isQuickAdd || current === 'quick-add' ? 'quick-add' : 'command'));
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
            pb={{ base: 'calc(var(--bottom-bar-height) + 12px)', lg: '6' }}
          >
            {children}
          </Box>
        </Box>

        <BottomBar
          isMoreOpen={overlay === 'more'}
          onAdd={() => openQuickAdd()}
          onOpenMore={() => setOverlay('more')}
        />
        <MoreSheet
          open={overlay === 'more'}
          onOpenChange={toggle('more')}
          onOpenCommandBar={openCommandBar}
          onOpenTimer={openTimer}
        />

        <Suspense fallback={null}>
          <CommandBar open={overlay === 'command'} onOpenChange={toggle('command')} />
        </Suspense>
        <Suspense fallback={null}>
          <QuickAddDialog
            open={overlay === 'quick-add'}
            dueDay={dueDay}
            onOpenChange={toggle('quick-add')}
          />
        </Suspense>
        <TimerSheet open={overlay === 'timer'} onOpenChange={toggle('timer')} />
      </div>
    </TimerProvider>
  );
}
