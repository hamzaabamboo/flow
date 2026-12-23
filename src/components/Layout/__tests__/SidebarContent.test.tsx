import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SpaceContext } from '../../../contexts/SpaceContext';
import { onOpenTimer } from '../../Pomodoro/openTimer';
import { SidebarContent } from '../SidebarContent';

vi.mock('vike-react/usePageContext', () => ({
  usePageContext: () => ({ urlPathname: '/habits' })
}));

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { email: 'owner@example.com' }, logout: vi.fn() })
}));

const spaceContext = {
  currentSpace: 'work' as const,
  setCurrentSpace: vi.fn(),
  toggleSpace: vi.fn()
};

describe('SidebarContent', () => {
  const onNavigate = vi.fn();
  const onOpenCommandBar = vi.fn();

  beforeEach(() => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SpaceContext.Provider value={spaceContext}>
          <SidebarContent onNavigate={onNavigate} onOpenCommandBar={onOpenCommandBar} />
        </SpaceContext.Provider>
      </QueryClientProvider>
    );
  });

  it('should open the command bar and close the drawer', () => {
    fireEvent.click(screen.getByRole('button', { name: /^Command/ }));

    expect(onOpenCommandBar).toHaveBeenCalledTimes(1);
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });

  it('should link to the chat page', () => {
    const link = screen.getByRole('link', { name: 'Chat' });
    fireEvent.click(link);

    expect(link).toHaveAttribute('href', '/chat');
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });

  it('should bring back the focus timer', () => {
    const listener = vi.fn();
    const unsubscribe = onOpenTimer(listener);

    fireEvent.click(screen.getByRole('button', { name: 'Timer' }));
    unsubscribe();

    expect(listener).toHaveBeenCalledTimes(1);
  });
});
