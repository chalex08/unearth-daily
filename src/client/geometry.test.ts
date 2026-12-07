import { describe, expect, it } from 'vitest';
import { fit, mix } from './geometry';

describe('mix', () => {
  it('blends colours channel by channel', () => {
    expect(mix(0x000000, 0xffffff, 0)).toBe(0x000000);
    expect(mix(0x000000, 0xffffff, 1)).toBe(0xffffff);
    expect(mix(0x102030, 0x304050, 0.5)).toBe(0x203040);
  });
});

describe('fit', () => {
  it('gives the phone value at 390, the desktop value at 864, and holds past both', () => {
    expect(fit(10, 20, 390)).toBe(10);
    expect(fit(10, 20, 864)).toBe(20);
    expect(fit(10, 20, 627)).toBe(15);
    expect(fit(10, 20, 320)).toBe(10);
    expect(fit(10, 20, 1600)).toBe(20);
  });
});
