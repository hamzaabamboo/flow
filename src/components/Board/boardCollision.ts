import {
  closestCenter,
  type ClientRect,
  type CollisionDetection,
  type DroppableContainer
} from '@dnd-kit/core';
import type { BoardLayout } from './boardLayout';

const centerX = (rect: ClientRect) => rect.left + rect.width / 2;

const sharedWidth = (a: ClientRect, b: ClientRect) =>
  Math.min(a.right, b.right) - Math.max(a.left, b.left);

export function createBoardCollision(layout: BoardLayout): CollisionDetection {
  return (args) => {
    const { active, collisionRect, droppableRects, droppableContainers } = args;

    const visible = droppableContainers.filter(({ id }) => droppableRects.get(id)?.width);
    const lanes = visible.filter(({ id }) => id in layout);
    const best = (score: (rect: ClientRect) => number) =>
      lanes
        .map((lane) => ({ lane, score: score(droppableRects.get(lane.id)!) }))
        .toSorted((a, b) => b.score - a.score)
        .at(0);

    if (active.id in layout) {
      const nearest = best((rect) => -Math.abs(centerX(rect) - centerX(collisionRect)));
      return nearest ? [{ id: nearest.lane.id }] : [];
    }

    const under = best((rect) => sharedWidth(rect, collisionRect));
    if (!under || under.score <= 0) return [];

    const isInLane = ({ id }: DroppableContainer) => layout[under.lane.id].includes(String(id));
    const [card] = closestCenter({ ...args, droppableContainers: visible.filter(isInLane) });
    return [card ?? { id: under.lane.id }];
  };
}
