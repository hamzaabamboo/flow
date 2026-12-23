const DECLINED_LABEL = 'status:not_going';
const EVENT_LABEL = 'event';

type Labelled = { labels?: string[] | null };

const hasLabel = ({ labels }: Labelled, wanted: string) =>
  Boolean(labels?.some((label) => label.toLowerCase() === wanted));

export const isDeclined = (task: Labelled) => hasLabel(task, DECLINED_LABEL);

export const isEventTask = (task: Labelled) => hasLabel(task, EVENT_LABEL);
