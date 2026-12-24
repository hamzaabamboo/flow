import { describe, expect, it } from 'vitest';
import type { CollisionDetection } from '@dnd-kit/core';
import { createBoardCollision } from '../boardCollision';

type Args = Parameters<CollisionDetection>[0];

const rect = (left: number, top: number, width: number, height: number) => ({
  left,
  top,
  width,
  height,
  right: left + width,
  bottom: top + height
});

const layout = { todo: ['a', 'b'], going: ['x'], done: [] };
const wide = {
  todo: rect(0, 0, 260, 900),
  going: rect(274, 0, 260, 200),
  done: rect(548, 0, 260, 80),
  a: rect(8, 40, 244, 100),
  b: rect(8, 148, 244, 60),
  x: rect(282, 40, 244, 100)
};
const hidden = rect(0, 0, 0, 0);
const phone = {
  todo: rect(12, 200, 366, 300),
  going: hidden,
  done: hidden,
  a: rect(12, 250, 366, 100),
  b: rect(12, 360, 366, 60),
  x: hidden
};

const over = (activeId: string, rects: typeof wide, dragged: ReturnType<typeof rect>) => {
  const args = {
    active: { id: activeId },
    collisionRect: dragged,
    droppableRects: new Map(Object.entries(rects)),
    droppableContainers: Object.keys(rects).map((id) => ({ id })),
    pointerCoordinates: null
  };
  return createBoardCollision(layout)(args as unknown as Args)[0]?.id;
};

describe('createBoardCollision', () => {
  it('should pick the nearest card of the column under the dragged card', () => {
    expect(over('a', wide, rect(290, 60, 244, 100))).toBe('x');
    expect(over('a', wide, rect(20, 150, 244, 100))).toBe('b');
  });

  it('should accept a drop above or below a column', () => {
    expect(over('b', wide, rect(8, -80, 244, 60))).toBe('a');
    expect(over('a', wide, rect(282, 800, 244, 100))).toBe('x');
    expect(over('a', wide, rect(560, 700, 244, 100))).toBe('done');
  });

  it('should cancel a drop beside the board', () => {
    expect(over('a', wide, rect(-400, 60, 244, 100))).toBeUndefined();
  });

  it('should never lose a drop on the phone, where one column shows', () => {
    expect(over('a', phone, rect(200, 20, 366, 100))).toBe('a');
    expect(over('a', phone, rect(150, 380, 366, 100))).toBe('b');
  });

  it('should move a column to the place it covers, whatever its height', () => {
    expect(over('todo', wide, rect(200, 0, 260, 60))).toBe('going');
    expect(over('todo', wide, rect(100, 0, 260, 60))).toBe('todo');
    expect(over('todo', wide, rect(300, 500, 260, 60))).toBe('going');
    expect(over('done', wide, rect(400, 0, 260, 60))).toBe('going');
  });
});
