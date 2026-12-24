import { render, screen, fireEvent } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, it, expect, vi, beforeEach } from 'vitest';
import { CarryOverControls } from '../CarryOverControls';

// Mock SimpleDatePicker to avoid complex Ark UI interactions in this test
vi.mock('../../ui/simple-date-picker', () => ({
  SimpleDatePicker: ({ value, onChange }: { value?: string; onChange: (v: string) => void }) => (
    <input role="textbox" value={value} onChange={(e) => onChange(e.target.value)} />
  )
}));

describe('CarryOverControls', () => {
  const mockHandlers = {
    onOpenChange: vi.fn(),
    onCarryOver: vi.fn()
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ now: new Date('2026-12-24T00:30:00+09:00'), toFake: ['Date'] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should render correct options and call onCarryOver for "Today"', async () => {
    const user = userEvent.setup();
    render(<CarryOverControls open={true} title="Carry over 2 tasks" {...mockHandlers} />);

    // Check for title
    expect(screen.getByText('Carry over 2 tasks')).toBeInTheDocument();

    const submitBtn = screen.getByRole('button', { name: 'Carry over' });
    await user.click(submitBtn);

    expect(mockHandlers.onCarryOver).toHaveBeenCalledWith('2026-12-24');
  });

  it('should call onCarryOver for "Tomorrow"', async () => {
    const user = userEvent.setup();
    render(<CarryOverControls open={true} title="Carry over 2 tasks" {...mockHandlers} />);

    // Open select (trigger has role combobox)
    const trigger = screen.getByRole('combobox');
    await user.click(trigger);

    // Select Tomorrow (item in portal)
    const option = await screen.findByRole('option', { name: 'Tomorrow' });
    await user.click(option);

    const submitBtn = screen.getByRole('button', { name: 'Carry over' });
    await user.click(submitBtn);

    expect(mockHandlers.onCarryOver).toHaveBeenCalledWith('2026-12-25');
  });

  it('should call onCarryOver for "Next Week"', async () => {
    const user = userEvent.setup();
    render(<CarryOverControls open={true} title="Carry over 2 tasks" {...mockHandlers} />);

    const trigger = screen.getByRole('combobox');
    await user.click(trigger);

    const option = await screen.findByRole('option', { name: 'Next Week' });
    await user.click(option);

    const submitBtn = screen.getByRole('button', { name: 'Carry over' });
    await user.click(submitBtn);

    expect(mockHandlers.onCarryOver).toHaveBeenCalledWith('2026-12-31');
  });

  it('should call onCarryOver for "End of Month"', async () => {
    const user = userEvent.setup();
    render(<CarryOverControls open={true} title="Carry over 2 tasks" {...mockHandlers} />);

    const trigger = screen.getByRole('combobox');
    await user.click(trigger);

    const option = await screen.findByRole('option', { name: 'End of Month' });
    await user.click(option);

    const submitBtn = screen.getByRole('button', { name: 'Carry over' });
    await user.click(submitBtn);

    expect(mockHandlers.onCarryOver).toHaveBeenCalledWith('2026-12-31');
  });

  it('should handle custom date selection', async () => {
    const user = userEvent.setup();
    render(<CarryOverControls open={true} title="Carry over 2 tasks" {...mockHandlers} />);

    const trigger = screen.getByRole('combobox');
    await user.click(trigger);

    const option = await screen.findByRole('option', { name: 'Custom Date' });
    await user.click(option);

    // Should show date picker
    const datePicker = screen.getByRole('textbox');
    fireEvent.change(datePicker, { target: { value: '2027-01-15' } });

    const submitBtn = screen.getByRole('button', { name: 'Carry over' });
    await user.click(submitBtn);

    expect(mockHandlers.onCarryOver).toHaveBeenCalledWith('2027-01-15');
    expect(screen.getByText('Fri, Jan 15, 2027')).toBeInTheDocument();
  });

  it('should name the list and open it outside the dialog', async () => {
    const user = userEvent.setup();
    render(<CarryOverControls open={true} title="Carry over 2 tasks" {...mockHandlers} />);

    await user.click(screen.getByRole('combobox', { name: 'Target Date' }));

    const option = await screen.findByRole('option', { name: 'Tomorrow' });
    expect(screen.getByRole('dialog')).not.toContainElement(option);
  });
});
