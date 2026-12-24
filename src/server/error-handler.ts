import { logger } from './logger';
import { HTTPError } from './utils/errors';

interface RequestFailure {
  code: string | number;
  error: unknown;
  request: Request;
  set: { status?: number | string };
}

const DATABASE_INPUT_ERRORS = new Map([
  ['22001', { status: 400, message: 'Value is too long' }],
  ['22007', { status: 400, message: 'Invalid date' }],
  ['22008', { status: 400, message: 'Invalid date' }],
  ['22P02', { status: 400, message: 'Invalid identifier or value' }],
  ['23502', { status: 400, message: 'A required value is missing' }],
  ['23503', { status: 409, message: 'A referenced record is missing or still in use' }],
  ['23505', { status: 409, message: 'This record already exists' }]
]);

function databaseErrorCode(error: unknown): string | undefined {
  const source = error instanceof Error && error.cause ? error.cause : error;
  const code = (source as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : undefined;
}

function validationIssues(error: unknown) {
  const issues = (error as { all?: { path?: string; message?: string }[] }).all ?? [];
  return issues.map(({ path, message }) => ({ path, message }));
}

export function describeFailure({ code, error, set }: Omit<RequestFailure, 'request'>) {
  if (code === 'VALIDATION') {
    return { status: 422, body: { error: 'Invalid request', issues: validationIssues(error) } };
  }
  if (code === 'NOT_FOUND') return { status: 404, body: { error: 'Not found' } };
  if (code === 'PARSE') return { status: 400, body: { error: 'Malformed request body' } };

  if (error instanceof HTTPError) {
    return { status: error.statusCode, body: { error: error.message } };
  }

  const inputError = DATABASE_INPUT_ERRORS.get(databaseErrorCode(error) ?? '');
  if (inputError) return { status: inputError.status, body: { error: inputError.message } };

  if (error instanceof RangeError && /invalid (time value|date)/i.test(error.message)) {
    return { status: 400, body: { error: 'Invalid date' } };
  }

  const status = Number(set.status);
  if (status >= 400 && status < 500 && error instanceof Error) {
    return { status, body: { error: error.message } };
  }

  return { status: 500, body: { error: 'Internal server error' } };
}

export function handleRequestError({ code, error, request, set }: RequestFailure) {
  if (typeof code === 'number') return undefined;

  const { status, body } = describeFailure({ code, error, set });
  const details = { status, method: request.method, path: new URL(request.url).pathname };

  if (status >= 500) logger.error({ ...details, err: error }, 'Request failed');
  else logger.warn(details, body.error);

  set.status = status;
  return body;
}
