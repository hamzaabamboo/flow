import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SpaceContext } from '../../../contexts/SpaceContext';
import { SidebarContent } from '../SidebarContent';

const page = vi.hoisted(() => ({ urlPathname: '/board/b1' }));
vi.mock('vike-react/usePageContext', () => ({ usePageContext: () => page }));

const logout = vi.fn();
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { email: 'owner@example.com' }, logout })
}));

vi.mock('../../Pomodoro', () => ({
  useTimer: () => ({ display: '24:10', isRunning: true }),
  TimerPanel: () => <p>Timer controls</p>
}));

const setCurrentSpace = vi.fn();
const spaceContext = { currentSpace: 'work' as const, setCurrentSpace, toggleSpace: vi.fn() };

describe('SidebarContent', () => {
  const onOpenCommandBar = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ agenda: 30, tasks: 115, inbox: 0 })
    } as Response);
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SpaceContext.Provider value={spaceContext}>
          <SidebarContent onOpenCommandBar={onOpenCommandBar} />
        </SpaceContext.Provider>
      </QueryClientProvider>
    );
  });

  it('should link to every page and mark the current one', async () => {
    const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href'));

    expect(hrefs).toEqual([
      '/',
      '/boards',
      '/tasks',
      '/inbox',
      '/chat',
      '/habits',
      '/analytics',
      '/settings'
    ]);
    expect(screen.getByRole('link', { current: 'page' })).toHaveAttribute('href', '/boards');
    expect(await screen.findByRole('link', { name: 'Agenda 30' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Tasks 115' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Inbox' })).toBeInTheDocument();
  });

  it('should switch to the chosen space', () => {
    expect(screen.getByRole('button', { name: 'Work' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Personal' }));

    expect(setCurrentSpace).toHaveBeenCalledWith('personal');
  });

  it('should open the command bar and log out', () => {
    fireEvent.click(screen.getByRole('button', { name: /^Command/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Log out' }));

    expect(onOpenCommandBar).toHaveBeenCalledTimes(1);
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it('should show the remaining time and open the timer beside the sidebar', async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Timer 24:10' }));

    expect(await screen.findByText('Timer controls')).toBeInTheDocument();
  });
});
