import { t } from 'elysia';

export const subtasksSchema = t.Array(
  t.Object({
    title: t.String(),
    completed: t.Optional(t.Boolean()),
    order: t.Optional(t.Number())
  })
);

const nullableString = t.Optional(t.Union([t.String(), t.Null()]));
const nullableNumber = t.Optional(t.Union([t.Number(), t.Null()]));

export const newTaskBody = t.Object({
  id: t.Optional(t.String({ format: 'uuid' })),
  allowDuplicate: t.Optional(t.Boolean()),
  columnId: t.Optional(t.String()),
  space: t.Optional(t.Union([t.Literal('work'), t.Literal('personal')])),
  title: t.String(),
  description: t.Optional(t.String()),
  dueDate: nullableString,
  priority: nullableString,
  completed: t.Optional(t.Boolean()),
  labels: t.Optional(t.Array(t.String())),
  subtasks: t.Optional(subtasksSchema),
  recurringPattern: nullableString,
  recurringEndDate: nullableString,
  parentTaskId: t.Optional(t.String()),
  reminderMinutesBefore: nullableNumber,
  link: nullableString
});

export const taskChangesBody = t.Object({
  ifUpdatedAt: t.Optional(t.String({ format: 'date-time' })),
  columnId: t.Optional(t.String()),
  title: t.Optional(t.String()),
  description: t.Optional(t.String()),
  dueDate: nullableString,
  priority: nullableString,
  completed: t.Optional(t.Boolean()),
  labels: t.Optional(t.Array(t.String())),
  subtasks: t.Optional(subtasksSchema),
  recurringPattern: nullableString,
  recurringEndDate: nullableString,
  reminderMinutesBefore: nullableNumber,
  instanceDate: t.Optional(t.String()),
  link: nullableString
});

export const instanceChangeBody = t.Object({
  action: t.Union([
    t.Literal('skip'),
    t.Literal('move'),
    t.Literal('override'),
    t.Literal('restore'),
    t.Literal('complete')
  ]),
  movedTo: t.Optional(t.String()),
  titleOverride: t.Optional(t.Union([t.String(), t.Null()])),
  descriptionOverride: t.Optional(t.Union([t.String(), t.Null()])),
  linkOverride: t.Optional(t.Union([t.String(), t.Null()])),
  note: t.Optional(t.Union([t.String(), t.Null()])),
  completed: t.Optional(t.Boolean())
});
