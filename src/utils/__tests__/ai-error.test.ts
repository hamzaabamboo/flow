import { describe, expect, it } from 'vitest';
import { describeAiError } from '../ai-error';

describe('describeAiError', () => {
  it('should pass on why the assistant stopped answering', () => {
    const value = { error: 'The assistant answers 30 requests per minute.' };
    expect(describeAiError({ status: 429, value }, 'Failed')).toBe(value.error);
  });

  it('should keep the page text for every other failure', () => {
    expect(describeAiError({ status: 500, value: { error: 'stack trace' } }, 'Failed')).toBe(
      'Failed'
    );
    expect(describeAiError({ status: 429, value: null }, 'Failed')).toBe('Failed');
    expect(describeAiError(null, 'Failed')).toBe('Failed');
  });
});
