const DECLINED_LABEL = 'status:not_going';
const SECURED_LABEL = 'status:secured';
const EVENT_LABEL = 'event';

type Labelled = { labels?: string[] | null };

const hasLabel = ({ labels }: Labelled, wanted: string) =>
  Boolean(labels?.some((label) => label.toLowerCase() === wanted));

export const isDeclined = (task: Labelled) => hasLabel(task, DECLINED_LABEL);

export const isEventTask = (task: Labelled) => hasLabel(task, EVENT_LABEL);

export const isTicketSecured = (task: Labelled) => hasLabel(task, SECURED_LABEL);

const PROVISIONAL_PREFIX = /^\s*\[provisional\]\s*/i;
const MACHINE_LABEL = /^(event|status:.*|eventernote:.*)$/i;

export const isProvisional = (title: string) => PROVISIONAL_PREFIX.test(title);

export const readableTitle = (title: string) => title.replace(PROVISIONAL_PREFIX, '') || title;

export const readableLabels = ({ labels }: Labelled) =>
  (labels ?? []).filter((label) => !MACHINE_LABEL.test(label));
