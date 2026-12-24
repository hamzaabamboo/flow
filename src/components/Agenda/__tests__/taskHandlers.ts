import { vi } from 'vitest';

export const createHandlers = () => ({
  onToggleComplete: vi.fn(),
  onTaskClick: vi.fn(),
  onDuplicate: vi.fn(),
  onDelete: vi.fn(),
  onMove: vi.fn(),
  onSkip: vi.fn(),
  onCarryOver: vi.fn(),
  onCreateCopy: vi.fn(),
  extraActions: []
});
