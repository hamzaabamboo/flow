import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Dialog } from '../dialog';

const tap = (element: HTMLElement) => {
  fireEvent.pointerDown(element, { pointerType: 'touch' });
  fireEvent.click(element);
};

describe('Dialog', () => {
  it('should stay open for a tap on a list that is just closing, and close for a tap beside it', async () => {
    const onOpenChange = vi.fn();
    render(
      <>
        <div data-scope="select">
          <span>List entry</span>
        </div>
        <p>Page</p>
        <Dialog.Root open onOpenChange={onOpenChange}>
          <Dialog.Positioner>
            <Dialog.Content>
              <Dialog.Title>Move Task</Dialog.Title>
            </Dialog.Content>
          </Dialog.Positioner>
        </Dialog.Root>
      </>
    );
    await screen.findByText('Move Task');
    await new Promise((resolve) => setTimeout(resolve, 100));

    tap(screen.getByText('List entry'));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(onOpenChange).not.toHaveBeenCalled();

    tap(screen.getByText('Page'));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith({ open: false }));
  });
});
