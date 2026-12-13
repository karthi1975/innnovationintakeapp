import { describe, expect, it } from 'vitest';
import { createLocalControls } from './state.ts';

describe('LocalControls', () => {
  it('starts with every switch off and counts what is on', () => {
    const c = createLocalControls();
    expect(c.snapshot().onCount).toBe(0);
    expect(c.get('virusCheck')).toBe('normal');
  });
  it('sets, rejects bad values, and resets', () => {
    const c = createLocalControls();
    c.set('scoring', 'off');
    c.set('ai', 'slow');
    expect(c.snapshot().onCount).toBe(2);
    expect(() => c.set('scoring', 'slow' as never)).toThrow();
    c.reset();
    expect(c.snapshot().switches.scoring).toBe('allowed');
  });
  it('two instances do not share state', () => {
    const a = createLocalControls();
    a.set('directory', 'down');
    expect(createLocalControls().get('directory')).toBe('up');
  });
  it('the sponsor picker starts on the approved list, counts when on directory, and turns off on reset', () => {
    const c = createLocalControls();
    expect(c.get('sponsorPicker')).toBe('approvedList');
    c.set('sponsorPicker', 'directory');
    expect(c.snapshot().onCount).toBe(1);
    expect(() => c.set('sponsorPicker', 'other' as never)).toThrow();
    c.reset();
    expect(c.get('sponsorPicker')).toBe('approvedList');
    expect(c.snapshot().onCount).toBe(0);
  });
});
