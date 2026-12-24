import { describe, expect, it } from 'vitest';
import { isProvisional, isTicketSecured, readableLabels, readableTitle } from '../ownerAnswer';

describe('owner answers in words', () => {
  it('leaves out the labels that only the assistant needs', () => {
    const labels = ['event', 'status:secured', 'eventernote:412345', 'lottery', 'eventful'];
    expect(readableLabels({ labels })).toEqual(['lottery', 'eventful']);
    expect(isTicketSecured({ labels })).toBe(true);
    expect(readableLabels({ labels: null })).toEqual([]);
  });

  it('turns the provisional prefix into a flag', () => {
    expect(isProvisional('[Provisional] Spring Tour')).toBe(true);
    expect(readableTitle('[Provisional] Spring Tour')).toBe('Spring Tour');
    expect(readableTitle('Spring Tour')).toBe('Spring Tour');
    expect(readableTitle('[Provisional]')).toBe('[Provisional]');
  });
});
