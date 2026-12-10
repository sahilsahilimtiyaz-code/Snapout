import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  THEME_PRESET_CATALOG,
  normalizeHex,
  computeContrastFg,
  resolveThemeTokens,
} from './themeEngine';
import type { ThemePresetId, ThemeSettings } from '../types';

const baseTheme: ThemeSettings = {
  preset: 'ember',
  customBase: 'dark',
  customAccent: '#8B5CF6',
  customCanvas: '#0D0A18',
};

describe('themeEngine', () => {
  it('provides all 11 built-in presets covering every requested theme', () => {
    const ids = THEME_PRESET_CATALOG.map((t) => t.id);
    const required: ThemePresetId[] = [
      'ember',
      'github',
      'white',
      'violet',
      'blue',
      'pink',
      'purple',
      'green',
      'skyblue',
      'telegram',
      'youtube',
    ];
    for (const id of required) {
      assert.ok(ids.includes(id), `Expected preset "${id}" in THEME_PRESET_CATALOG`);
    }
    assert.equal(THEME_PRESET_CATALOG.length, 11);
  });

  it('resolves White preset as a true light mode with dark text on white surfaces', () => {
    const white = resolveThemeTokens({ ...baseTheme, preset: 'white' });
    assert.equal(white.mode, 'light');
    assert.equal(white.surface, '#FFFFFF');
    assert.equal(white.text, '#0F172A');
    assert.equal(white.accentFg, '#FFFFFF');
  });

  it('resolves GitHub, Telegram, and YouTube presets with authentic brand palettes', () => {
    const gh = resolveThemeTokens({ ...baseTheme, preset: 'github' });
    assert.equal(gh.canvas, '#0D1117');
    assert.equal(gh.accent, '#2F81F7');

    const tg = resolveThemeTokens({ ...baseTheme, preset: 'telegram' });
    assert.equal(tg.canvas, '#17212B');
    assert.equal(tg.accent, '#2AABEE');

    const yt = resolveThemeTokens({ ...baseTheme, preset: 'youtube' });
    assert.equal(yt.canvas, '#0F0F0F');
    assert.equal(yt.accent, '#FF0033');
  });

  it('computes high-contrast foreground text on bright and dark accents', () => {
    assert.equal(computeContrastFg('#38BDF8'), '#081018');
    assert.equal(computeContrastFg('#22C55E'), '#081018');
    assert.equal(computeContrastFg('#2AABEE'), '#081018');
    assert.equal(computeContrastFg('#FF4D1C'), '#FFFFFF');
    assert.equal(computeContrastFg('#2F81F7'), '#FFFFFF');
    assert.equal(computeContrastFg('#FF0033'), '#FFFFFF');
    assert.equal(computeContrastFg('#8B5CF6'), '#FFFFFF');
  });

  it('normalizes 3-char and 6-char hex codes and falls back safely on invalid input', () => {
    assert.equal(normalizeHex('#0f8'), '#00FF88');
    assert.equal(normalizeHex('2aabee'), '#2AABEE');
    assert.equal(normalizeHex('not-a-hex', '#FF4D1C'), '#FF4D1C');
  });

  it('builds Custom dark and light palettes with sanitized hex values and auto contrast', () => {
    const customLight = resolveThemeTokens({
      preset: 'custom',
      customBase: 'light',
      customAccent: '#38bdf8',
      customCanvas: '#f8fafc',
    });
    assert.equal(customLight.id, 'custom');
    assert.equal(customLight.mode, 'light');
    assert.equal(customLight.canvas, '#F8FAFC');
    assert.equal(customLight.surface, '#FFFFFF');
    assert.equal(customLight.accent, '#38BDF8');
    assert.equal(customLight.accentFg, '#081018');

    const customDarkFallback = resolveThemeTokens({
      preset: 'custom',
      customBase: 'dark',
      customAccent: 'bad-color',
      customCanvas: 'also-bad',
    });
    assert.equal(customDarkFallback.mode, 'dark');
    assert.equal(customDarkFallback.accent, '#8B5CF6');
    assert.equal(customDarkFallback.canvas, '#0B0D14');
    assert.equal(customDarkFallback.accentFg, '#FFFFFF');
  });
});
