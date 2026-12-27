#!/usr/bin/env bun

// Writes real tasks, so it only runs against a local copy:
//   API_TOKEN=<token of the local copy> bun run scripts/test-agent-safety.ts
import { deepStrictEqual } from 'node:assert';

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';
const { API_TOKEN } = process.env;

if (!['localhost', '127.0.0.1'].includes(new URL(BASE_URL).hostname)) {
  throw new Error('This test writes tasks. Use a local copy.');
}
if (!API_TOKEN) throw new Error('API_TOKEN is missing');

interface Task {
  id: string;
  title: string;
  description: string | null;
  priority: string | null;
  updatedAt: string;
  completed: boolean;
  boardId: string;
  subtasks: Array<{ id: string; title: string; completed: boolean }>;
}

const run = crypto.randomUUID().slice(0, 8);
const created = new Set<string>();
let failed = 0;

async function call<T>(method: string, path: string, body?: unknown) {
  const response = await fetch(`${BASE_URL}/api${path}`, {
    method,
    headers: { Authorization: `Bearer ${API_TOKEN}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  return { status: response.status, data: (await response.json()) as T };
}

async function add(body: Record<string, unknown>) {
  const { data } = await call<Task & { repeated?: boolean }>('POST', '/tasks', {
    space: 'work',
    ...body
  });
  created.add(data.id);
  return data;
}

const read = async (id: string) => (await call<Task>('GET', `/tasks/${id}`)).data;
const search = async (text: string) =>
  (await call<Task[]>('GET', `/tasks?search=${encodeURIComponent(text)}`)).data;

async function check(name: string, test: () => Promise<[unknown, unknown]>) {
  try {
    deepStrictEqual(...(await test()));
    console.log(`  ✓ ${name}`);
  } catch (error) {
    failed++;
    console.log(`  ✗ ${name}\n${(error as Error).message}`);
  }
}

const jstDay = (offset: number) =>
  new Date(Date.now() + 9 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10);

try {
  await check('the same add sent four times makes one task', async () => {
    const title = `Agent retry ${run}`;
    const sent = { title, description: 'From an agent', dueDate: jstDay(3), labels: ['agent'] };
    await Promise.all([add(sent), add(sent), add(sent)]);
    const last = await add({ ...sent, title: `  agent  RETRY ${run} ` });
    return [
      [(await search(`retry ${run}`)).length, last.repeated],
      [1, true]
    ];
  });

  await check('an add that says something new is never swallowed', async () => {
    const title = `Agent call ${run}`;
    await add({ title, dueDate: jstDay(1) });
    await add({ title, dueDate: jstDay(2) });
    await add({ title, dueDate: jstDay(2), description: 'Ask about the price' });
    return [(await search(`call ${run}`)).length, 3];
  });

  await check(
    'zero, subtask state, equal subtasks and a Done column are new information',
    async () => {
      const title = `Agent detail ${run}`;
      const first = await add({ title, reminderMinutesBefore: 60, subtasks: [{ title: 'step' }] });
      const { data: board } = await call<{ columns: Array<{ id: string; name: string }> }>(
        'GET',
        `/boards/${(await read(first.id)).boardId}`
      );
      const done = board.columns.find(({ name }) => name === 'Done')!;
      const changes = [
        { reminderMinutesBefore: 0 },
        { subtasks: [{ title: 'step', completed: true }] },
        { subtasks: [{ title: 'step' }, { title: 'step' }] },
        { columnId: done.id }
      ];
      const answers = [];
      for (const change of changes)
        answers.push((await add({ title, ...change })).repeated ?? false);
      return [answers, [false, false, false, false]];
    }
  );

  await check('a title that ends in a line break is still the same title', async () => {
    const title = `Agent break ${run}\n`;
    await add({ title });
    return [(await add({ title })).repeated, true];
  });

  await check('allowDuplicate still makes a second task', async () => {
    const title = `Agent twin ${run}`;
    await add({ title });
    await add({ title, allowDuplicate: true });
    return [(await search(`twin ${run}`)).length, 2];
  });

  await check('a finished task does not block adding it again', async () => {
    const title = `Agent again ${run}`;
    const first = await add({ title });
    await call('POST', `/tasks/${first.id}/completion`, { completed: true });
    const second = await add({ title });
    return [second.id === first.id, false];
  });

  await check('words in another order find the task, with its state', async () => {
    const { id } = await add({ title: `Agent invoice ${run} for the printer` });
    const { data } = await call<{ results: Task[] }>(
      'GET',
      `/search?type=tasks&q=${encodeURIComponent(`printer ${run} invoice`)}`
    );
    return [data.results.map((task) => [task.id, task.completed]), [[id, false]]];
  });

  await check('a percent sign or underscore is only text', async () => [
    (await search(`%_${run}`)).length,
    0
  ]);

  await check('one changed field leaves the changes of the owner alone', async () => {
    const { id } = await add({ title: `Agent field ${run}`, priority: 'low' });
    await call('PATCH', `/tasks/${id}`, { title: `Owner title ${run}`, priority: 'high' });
    await call('PATCH', `/tasks/${id}`, { description: 'Agent note' });
    const { title, priority, description } = await read(id);
    return [
      [title, priority, description],
      [`Owner title ${run}`, 'high', 'Agent note']
    ];
  });

  await check('an old copy is refused after the owner changed the task', async () => {
    const { id } = await add({
      title: `Agent stale ${run}`,
      subtasks: [{ title: 'one' }, { title: 'two' }]
    });
    const copy = await read(id);
    await call('PATCH', `/tasks/${id}`, { title: `Owner stale ${run}` });
    await call('PATCH', `/subtasks/${copy.subtasks[0].id}`, { completed: true });
    const { status } = await call('PATCH', `/tasks/${id}`, {
      ifUpdatedAt: copy.updatedAt,
      title: copy.title,
      subtasks: copy.subtasks.map(({ title, completed }) => ({ title, completed }))
    });
    const { title, subtasks } = await read(id);
    return [
      [status, title, subtasks.map(({ completed }) => completed)],
      [409, `Owner stale ${run}`, [true, false]]
    ];
  });

  await check('a fresh copy is accepted', async () => {
    const { id } = await add({ title: `Agent fresh ${run}` });
    const { updatedAt } = await read(id);
    const changes = { ifUpdatedAt: updatedAt, priority: 'high' };
    const { status } = await call('PATCH', `/tasks/${id}`, changes);
    return [
      [status, (await read(id)).priority],
      [200, 'high']
    ];
  });

  await check('of two writers with the same copy only one wins', async () => {
    const { id } = await add({ title: `Agent race ${run}` });
    const { updatedAt } = await read(id);
    const results = await Promise.all(
      ['a', 'b'].map((description) =>
        call('PATCH', `/tasks/${id}`, { ifUpdatedAt: updatedAt, description })
      )
    );
    return [results.map(({ status }) => status).toSorted(), [200, 409]];
  });

  await check('of two writers only the winner finishes a repeating date', async () => {
    const { id } = await add({
      title: `Agent claim ${run}`,
      recurringPattern: 'daily',
      dueDate: `${jstDay(-3)}T00:30:00`
    });
    const { updatedAt } = await read(id);
    const results = await Promise.all(
      [jstDay(-1), jstDay(-2)].map((instanceDate) =>
        call('PATCH', `/tasks/${id}`, { ifUpdatedAt: updatedAt, completed: true, instanceDate })
      )
    );
    const start = Math.floor(Date.now() / 1000) - 5 * 86_400;
    const { data: events } = await call<Array<Task & { instanceDate: string }>>(
      'GET',
      `/calendar/events?start=${start}&end=${start + 6 * 86_400}&space=work`
    );
    const finished = events.filter((event) => event.id === id && event.completed).length;
    return [
      [results.map(({ status }) => status).toSorted(), finished],
      [[200, 409], 1]
    ];
  });

  await check('a repeating task dropped on Done makes an old copy stale', async () => {
    const { id } = await add({
      title: `Agent drop ${run}`,
      recurringPattern: 'daily',
      dueDate: `${jstDay(0)}T00:30:00`
    });
    const { updatedAt, boardId } = await read(id);
    const { data: board } = await call<{ columns: Array<{ id: string; name: string }> }>(
      'GET',
      `/boards/${boardId}`
    );
    const done = board.columns.find(({ name }) => name === 'Done')!;
    await call('POST', '/tasks/reorder', { columnId: done.id, taskIds: [id] });
    const { status } = await call('PATCH', `/tasks/${id}`, {
      ifUpdatedAt: updatedAt,
      description: 'late'
    });
    return [status, 409];
  });

  await check('a refused change leaves the copy usable', async () => {
    const { id } = await add({ title: `Agent retry change ${run}` });
    const { updatedAt } = await read(id);
    const send = (changes: Record<string, unknown>) =>
      call('PATCH', `/tasks/${id}`, { ifUpdatedAt: updatedAt, ...changes });
    const statuses = [
      (await send({ columnId: crypto.randomUUID() })).status,
      (await send({ dueDate: 'someday' })).status,
      (await send({ priority: 'high' })).status
    ];
    return [statuses, [404, 400, 200]];
  });

  await check('adding finished work saves it as finished', async () => {
    const title = `Agent finished ${run}`;
    const open = await add({ title });
    const finished = await add({ title, completed: true });
    return [
      [
        finished.id === open.id,
        (await read(finished.id)).completed,
        (await read(open.id)).completed
      ],
      [false, true, false]
    ];
  });

  await check('a repeating task that has ended does not swallow a new one', async () => {
    const title = `Agent ended ${run}`;
    const recurringEndDate = jstDay(-2);
    await add({ title, recurringPattern: 'daily', dueDate: jstDay(-5), recurringEndDate });
    return [(await add({ title })).repeated ?? false, false];
  });

  await check('a repeating task without a date yet cannot be finished', async () => {
    const { id } = await add({
      title: `Agent future ${run}`,
      recurringPattern: 'weekly',
      dueDate: jstDay(1)
    });
    return [(await call('POST', `/tasks/${id}/completion`, { completed: true })).status, 409];
  });

  await check('finishing twice marks one date of a daily task', async () => {
    const { id } = await add({
      title: `Agent daily ${run}`,
      recurringPattern: 'daily',
      dueDate: `${jstDay(-3)}T00:30:00`
    });
    const finish = () =>
      call<{ instanceDate: string }>('POST', `/tasks/${id}/completion`, { completed: true });
    const dates = [(await finish()).data.instanceDate, (await finish()).data.instanceDate];
    return [dates, [jstDay(0), jstDay(0)]];
  });

  await check('finishing a one-off task twice keeps it finished', async () => {
    const { id } = await add({ title: `Agent finish ${run}` });
    await call('POST', `/tasks/${id}/completion`, { completed: true });
    await call('POST', `/tasks/${id}/completion`, { completed: true });
    return [(await read(id)).completed, true];
  });
} finally {
  await Promise.all([...created].filter(Boolean).map((id) => call('DELETE', `/tasks/${id}`)));
}

console.log(failed ? `${failed} failed` : 'All agent checks passed');
process.exit(failed ? 1 : 0);
