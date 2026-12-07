/// <reference types="node" />
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { STRATA } from './strata';

describe('tokens.css ore colours', () => {
  it('match STRATA so CSS and canvas paint the same ore', () => {
    const css = fs.readFileSync(path.join(import.meta.dirname, 'tokens.css'), 'utf8');
    STRATA.forEach((s, i) => {
      expect(css).toContain(`--ore-${i}: ${s.ore};`);
    });
  });
});
