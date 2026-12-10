import { motion } from 'motion/react';
import { Check, Palette, SlidersHorizontal, Sparkles } from 'lucide-react';
import type { ThemePresetId, ThemeSettings } from '../types';
import {
  CUSTOM_ACCENT_SWATCHES,
  THEME_PRESET_CATALOG,
  normalizeHex,
  resolveThemeTokens,
} from '../utils/themeEngine';

interface ThemeStudioSectionProps {
  theme: ThemeSettings;
  onUpdateTheme: (next: ThemeSettings) => void;
}

const CUSTOM_DARK_CANVAS_PRESETS = [
  { label: 'Obsidian', hex: '#0A0B0E' },
  { label: 'GitHub', hex: '#0D1117' },
  { label: 'Midnight', hex: '#0D0A18' },
  { label: 'Telegram', hex: '#17212B' },
  { label: 'Studio', hex: '#0F0F0F' },
];

const CUSTOM_LIGHT_CANVAS_PRESETS = [
  { label: 'Pure Paper', hex: '#F5F7FA' },
  { label: 'Warm Alabaster', hex: '#F7F5F0' },
  { label: 'Ice Sky', hex: '#F0F7FF' },
  { label: 'Soft Rose', hex: '#FDF4F8' },
  { label: 'Mint Mist', hex: '#F2FBF6' },
];

export function ThemeStudioSection({
  theme,
  onUpdateTheme,
}: ThemeStudioSectionProps) {
  const activeTokens = resolveThemeTokens(theme);

  const handleSelectPreset = (presetId: ThemePresetId) => {
    onUpdateTheme({
      ...theme,
      preset: presetId,
    });
  };

  const handleCustomBase = (customBase: 'dark' | 'light') => {
    const defaultCanvas = customBase === 'light' ? '#F5F7FA' : '#0D0A18';
    onUpdateTheme({
      ...theme,
      preset: 'custom',
      customBase,
      customCanvas: defaultCanvas,
    });
  };

  const handleCustomAccent = (hex: string) => {
    onUpdateTheme({
      ...theme,
      preset: 'custom',
      customAccent: hex,
    });
  };

  const handleCustomCanvas = (hex: string) => {
    onUpdateTheme({
      ...theme,
      preset: 'custom',
      customCanvas: hex,
    });
  };

  const customPreviewTokens = resolveThemeTokens({ ...theme, preset: 'custom' });

  return (
    <section
      data-testid="theme-studio-section"
      aria-label="Theme Studio"
      className="titanium-card rounded-3xl p-5 sm:p-7 space-y-6"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-2xl border flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'var(--snap-accent-soft)',
              borderColor: 'var(--snap-accent-border)',
            }}
          >
            <Palette className="w-5 h-5 text-[var(--snap-accent)]" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-[var(--snap-text)]">
              Theme Studio
            </h2>
            <p className="text-xs text-[var(--snap-text-muted)] mt-0.5">
              Personalize SnapOut’s interface, Android bars, and full-screen lock overlay across 12 studio palettes.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--snap-text-secondary)]">
          <span
            className="w-3 h-3 rounded-full border border-[var(--snap-border-strong)]"
            style={{ backgroundColor: activeTokens.accent }}
            aria-hidden="true"
          />
          <span data-testid="active-theme-label">{activeTokens.label}</span>
          <span className="text-[var(--snap-text-muted)] font-normal">
            · {activeTokens.mode === 'light' ? 'Light' : 'Dark'}
          </span>
        </div>
      </div>

      {/* 12-Theme Visual Preset Grid (11 Built-in + Custom) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        {THEME_PRESET_CATALOG.map((preset) => {
          const isSelected = theme.preset === preset.id;
          return (
            <motion.button
              key={preset.id}
              type="button"
              whileTap={{ scale: 0.975 }}
              data-testid={`theme-card-${preset.id}`}
              aria-pressed={isSelected}
              onClick={() => handleSelectPreset(preset.id)}
              className={`group text-left p-3 rounded-2xl border transition-all min-h-[104px] flex flex-col justify-between gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--snap-accent)] ${
                isSelected
                  ? 'border-[var(--snap-accent)] bg-[var(--snap-surface-alt)] shadow-[0_0_0_1px_var(--snap-accent)]'
                  : 'border-[var(--snap-border)] bg-[var(--snap-canvas)] hover:border-[var(--snap-border-strong)]'
              }`}
            >
              {/* Mini Palette Preview Window */}
              <div
                className="w-full h-11 rounded-xl p-2 flex items-center justify-between gap-1.5 border overflow-hidden"
                style={{
                  backgroundColor: preset.canvas,
                  borderColor: preset.borderStrong,
                }}
              >
                <div
                  className="flex-1 h-full rounded-md px-2 flex items-center gap-1.5"
                  style={{
                    backgroundColor: preset.surface,
                    border: `1px solid ${preset.border}`,
                  }}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: preset.accent }}
                  />
                  <span
                    className="h-1.5 flex-1 rounded-full opacity-75"
                    style={{ backgroundColor: preset.text }}
                  />
                </div>
                <span
                  className="w-4 h-full rounded-md shrink-0"
                  style={{ backgroundColor: preset.accent }}
                />
              </div>

              {/* Theme Name & Mode */}
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-display text-xs sm:text-sm font-bold text-[var(--snap-text)] truncate">
                    {preset.label}
                  </p>
                  <p className="text-[11px] text-[var(--snap-text-muted)] truncate">
                    {preset.mode === 'light' ? 'Light mode' : preset.tagline.split('&')[1]?.trim() || 'Dark mode'}
                  </p>
                </div>
                {isSelected && (
                  <span className="w-5 h-5 rounded-full bg-[var(--snap-accent)] text-[var(--snap-accent-fg)] flex items-center justify-center shrink-0">
                    <Check className="w-3 h-3" strokeWidth={3} aria-hidden="true" />
                  </span>
                )}
              </div>
            </motion.button>
          );
        })}

        {/* 12th Card: Custom Theme Builder */}
        <motion.button
          type="button"
          whileTap={{ scale: 0.975 }}
          data-testid="theme-card-custom"
          aria-pressed={theme.preset === 'custom'}
          onClick={() => handleSelectPreset('custom')}
          className={`group text-left p-3 rounded-2xl border transition-all min-h-[104px] flex flex-col justify-between gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--snap-accent)] ${
            theme.preset === 'custom'
              ? 'border-[var(--snap-accent)] bg-[var(--snap-surface-alt)] shadow-[0_0_0_1px_var(--snap-accent)]'
              : 'border-[var(--snap-border)] bg-[var(--snap-canvas)] hover:border-[var(--snap-border-strong)]'
          }`}
        >
          <div
            className="w-full h-11 rounded-xl p-2 flex items-center justify-between gap-1.5 border overflow-hidden"
            style={{
              backgroundColor: customPreviewTokens.canvas,
              borderColor: customPreviewTokens.borderStrong,
            }}
          >
            <div
              className="flex-1 h-full rounded-md px-2 flex items-center gap-1.5"
              style={{
                backgroundColor: customPreviewTokens.surface,
                border: `1px solid ${customPreviewTokens.border}`,
              }}
            >
              <SlidersHorizontal
                className="w-3.5 h-3.5 shrink-0"
                style={{ color: customPreviewTokens.accent }}
                aria-hidden="true"
              />
              <span
                className="h-1.5 flex-1 rounded-full opacity-75"
                style={{ backgroundColor: customPreviewTokens.text }}
              />
            </div>
            <span
              className="w-4 h-full rounded-md shrink-0"
              style={{ backgroundColor: customPreviewTokens.accent }}
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="font-display text-xs sm:text-sm font-bold text-[var(--snap-text)] truncate">
                Custom
              </p>
              <p className="text-[11px] text-[var(--snap-text-muted)] truncate">
                Build your own
              </p>
            </div>
            {theme.preset === 'custom' && (
              <span className="w-5 h-5 rounded-full bg-[var(--snap-accent)] text-[var(--snap-accent-fg)] flex items-center justify-center shrink-0">
                <Check className="w-3 h-3" strokeWidth={3} aria-hidden="true" />
              </span>
            )}
          </div>
        </motion.button>
      </div>

      {/* Custom Theme Builder Drawer (visible when Custom is active) */}
      {theme.preset === 'custom' && (
        <div
          data-testid="custom-theme-builder"
          className="bg-[var(--snap-canvas)] border border-[var(--snap-border-strong)] rounded-2xl p-4 sm:p-5 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[var(--snap-accent)]" aria-hidden="true" />
              <h3 className="font-display text-sm font-bold text-[var(--snap-text)]">
                Custom Theme Builder
              </h3>
            </div>

            {/* Base Mode Segmented Toggle */}
            <div className="grid grid-cols-2 gap-1 p-1 bg-[var(--snap-surface)] border border-[var(--snap-border)] rounded-xl">
              {(['dark', 'light'] as const).map((mode) => {
                const active = theme.customBase === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    data-testid={`custom-base-${mode}`}
                    aria-pressed={active}
                    onClick={() => handleCustomBase(mode)}
                    className={`min-h-[34px] px-3.5 rounded-lg text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-[var(--snap-accent)] text-[var(--snap-accent-fg)]'
                        : 'text-[var(--snap-text-muted)] hover:text-[var(--snap-text)]'
                    }`}
                  >
                    {mode === 'dark' ? 'Dark Base' : 'Light Base'}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Accent Color Picker */}
            <div className="space-y-2.5">
              <label
                htmlFor="custom-accent-hex"
                className="text-xs font-semibold text-[var(--snap-text-secondary)] block"
              >
                Accent Color
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label="Pick custom accent color"
                  value={normalizeHex(theme.customAccent, '#8B5CF6')}
                  onChange={(e) => handleCustomAccent(e.target.value.toUpperCase())}
                  className="w-11 h-11 rounded-xl border border-[var(--snap-border-strong)] bg-transparent cursor-pointer shrink-0 p-0.5"
                />
                <input
                  id="custom-accent-hex"
                  type="text"
                  value={theme.customAccent}
                  onChange={(e) => handleCustomAccent(e.target.value)}
                  placeholder="#8B5CF6"
                  maxLength={7}
                  className="flex-1 min-w-0 min-h-[44px] bg-[var(--snap-surface)] border border-[var(--snap-border-strong)] focus:border-[var(--snap-accent)] rounded-xl px-3.5 py-2 text-sm font-mono text-[var(--snap-text)] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {CUSTOM_ACCENT_SWATCHES.map((swatch) => {
                  const active =
                    normalizeHex(theme.customAccent, '') === swatch.toUpperCase();
                  return (
                    <button
                      key={swatch}
                      type="button"
                      aria-label={`Set accent color ${swatch}`}
                      onClick={() => handleCustomAccent(swatch)}
                      className={`w-7 h-7 rounded-lg transition-transform hover:scale-110 ${
                        active ? 'ring-2 ring-[var(--snap-text)] ring-offset-2 ring-offset-[var(--snap-canvas)]' : ''
                      }`}
                      style={{ backgroundColor: swatch }}
                    />
                  );
                })}
              </div>
            </div>

            {/* Canvas Background Picker */}
            <div className="space-y-2.5">
              <label
                htmlFor="custom-canvas-hex"
                className="text-xs font-semibold text-[var(--snap-text-secondary)] block"
              >
                Canvas Background
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label="Pick custom canvas color"
                  value={normalizeHex(
                    theme.customCanvas,
                    theme.customBase === 'light' ? '#F5F7FA' : '#0D0A18'
                  )}
                  onChange={(e) => handleCustomCanvas(e.target.value.toUpperCase())}
                  className="w-11 h-11 rounded-xl border border-[var(--snap-border-strong)] bg-transparent cursor-pointer shrink-0 p-0.5"
                />
                <input
                  id="custom-canvas-hex"
                  type="text"
                  value={theme.customCanvas}
                  onChange={(e) => handleCustomCanvas(e.target.value)}
                  placeholder={theme.customBase === 'light' ? '#F5F7FA' : '#0D0A18'}
                  maxLength={7}
                  className="flex-1 min-w-0 min-h-[44px] bg-[var(--snap-surface)] border border-[var(--snap-border-strong)] focus:border-[var(--snap-accent)] rounded-xl px-3.5 py-2 text-sm font-mono text-[var(--snap-text)] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {(theme.customBase === 'light'
                  ? CUSTOM_LIGHT_CANVAS_PRESETS
                  : CUSTOM_DARK_CANVAS_PRESETS
                ).map((item) => (
                  <button
                    key={item.hex}
                    type="button"
                    onClick={() => handleCustomCanvas(item.hex)}
                    className="min-h-[30px] px-2.5 py-1 rounded-lg bg-[var(--snap-surface)] border border-[var(--snap-border)] hover:border-[var(--snap-border-strong)] text-[11px] font-medium text-[var(--snap-text-secondary)] flex items-center gap-1.5"
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full border border-[var(--snap-border-strong)]"
                      style={{ backgroundColor: item.hex }}
                    />
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Live Contrast Preview Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--snap-border)]">
            <p className="text-xs text-[var(--snap-text-muted)]">
              Auto-contrast text ensures crisp readability across buttons & lock screens.
            </p>
            <div className="flex items-center gap-2">
              <span
                className="px-3.5 py-1.5 rounded-xl text-xs font-bold"
                style={{
                  backgroundColor: activeTokens.accent,
                  color: activeTokens.accentFg,
                }}
              >
                Sample Primary CTA
              </span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
