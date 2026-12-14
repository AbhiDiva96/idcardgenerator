import { describe, expect, it } from 'vitest';
import { cardTemplateConfigSchema, createDefaultTemplateConfig } from './card-template.schema.js';

describe('cardTemplateConfigSchema', () => {
  it('accepts the default config for both orientations', () => {
    for (const o of ['PORTRAIT', 'LANDSCAPE'] as const) {
      expect(cardTemplateConfigSchema.safeParse(createDefaultTemplateConfig(o)).success).toBe(true);
    }
  });
  it('rejects unknown top-level and nested properties', () => {
    const cfg = createDefaultTemplateConfig();
    expect(cardTemplateConfigSchema.safeParse({ ...cfg, script: '<script>' }).success).toBe(false);
    expect(
      cardTemplateConfigSchema.safeParse({ ...cfg, photo: { ...cfg.photo, onload: 'x' } }).success
    ).toBe(false);
  });
  it('rejects invalid colors, unknown field keys and wrong schema version', () => {
    const cfg = createDefaultTemplateConfig();
    expect(cardTemplateConfigSchema.safeParse({ ...cfg, frontBgColor: 'url(javascript:1)' }).success).toBe(false);
    expect(
      cardTemplateConfigSchema.safeParse({
        ...cfg,
        frontFields: [{ ...cfg.frontFields[0], key: 'password' }],
      }).success
    ).toBe(false);
    expect(cardTemplateConfigSchema.safeParse({ ...cfg, schemaVersion: 2 }).success).toBe(false);
  });
  it('rejects out-of-range photo size', () => {
    const cfg = createDefaultTemplateConfig();
    expect(
      cardTemplateConfigSchema.safeParse({ ...cfg, photo: { ...cfg.photo, widthMm: 500 } }).success
    ).toBe(false);
  });
});
