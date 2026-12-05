export type ThemeMode = 'light' | 'dark';

export interface ThemePalette {
  bgCanvas: string;
  bgCanvasNum: number;
  surface: string;
  surfaceRaised: string;
  surfaceInput: string;
  hairline: string;
  hairlineStrong: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentInk: string;
  accentSoft: string;
  accentBorder: string;
  positive: string;
  positiveSoft: string;
  positiveBorder: string;
  negative: string;
  negativeSoft: string;
  negativeBorder: string;
  warning: string;
  warningSoft: string;
  warningBorder: string;
  shadowSmall: string;
  shadowFloating: string;
  gridMinorNum: number;
  gridMajorNum: number;
  gridOriginNum: number;
  frameFillNum: number;
  frameStrokeNum: number;
  frameLabelNum: number;
  selectionNum: number;
  selectionFillAlpha: number;
  handleFillNum: number;
  snapGuideNum: number;
}

export const LIGHT_THEME: ThemePalette = {
  bgCanvas: '#FAFAFA',
  bgCanvasNum: 0xfafafa,
  surface: '#FFFFFF',
  surfaceRaised: '#F4F4F5',
  surfaceInput: '#FFFFFF',
  hairline: 'rgba(23, 23, 23, 0.08)',
  hairlineStrong: 'rgba(23, 23, 23, 0.14)',
  textPrimary: '#171717',
  textSecondary: '#525252',
  textMuted: '#737373',
  accent: '#2563EB',
  accentInk: '#FFFFFF',
  accentSoft: 'rgba(37, 99, 235, 0.1)',
  accentBorder: 'rgba(37, 99, 235, 0.3)',
  positive: '#16A34A',
  positiveSoft: 'rgba(22, 163, 74, 0.1)',
  positiveBorder: 'rgba(22, 163, 74, 0.28)',
  negative: '#DC2626',
  negativeSoft: 'rgba(220, 38, 38, 0.1)',
  negativeBorder: 'rgba(220, 38, 38, 0.28)',
  warning: '#B45309',
  warningSoft: 'rgba(180, 83, 9, 0.1)',
  warningBorder: 'rgba(180, 83, 9, 0.28)',
  shadowSmall: '0 1px 2px rgba(0, 0, 0, 0.05)',
  shadowFloating: '0 8px 24px rgba(0, 0, 0, 0.08)',
  gridMinorNum: 0xeaeaea,
  gridMajorNum: 0xdcdcdc,
  gridOriginNum: 0xb8b8b8,
  frameFillNum: 0xffffff,
  frameStrokeNum: 0xd4d4d8,
  frameLabelNum: 0x525252,
  selectionNum: 0x2563eb,
  selectionFillAlpha: 0.08,
  handleFillNum: 0xffffff,
  snapGuideNum: 0x2563eb,
};

export const DARK_THEME: ThemePalette = {
  bgCanvas: '#141415',
  bgCanvasNum: 0x141415,
  surface: '#19191B',
  surfaceRaised: '#232325',
  surfaceInput: '#141415',
  hairline: 'rgba(237, 237, 237, 0.08)',
  hairlineStrong: 'rgba(237, 237, 237, 0.16)',
  textPrimary: '#EDEDED',
  textSecondary: '#A1A1A6',
  textMuted: '#85858B',
  accent: '#3B82F6',
  accentInk: '#FFFFFF',
  accentSoft: 'rgba(59, 130, 246, 0.14)',
  accentBorder: 'rgba(59, 130, 246, 0.36)',
  positive: '#4CC38A',
  positiveSoft: 'rgba(76, 195, 138, 0.14)',
  positiveBorder: 'rgba(76, 195, 138, 0.34)',
  negative: '#E5484D',
  negativeSoft: 'rgba(229, 72, 77, 0.14)',
  negativeBorder: 'rgba(229, 72, 77, 0.34)',
  warning: '#F59E0B',
  warningSoft: 'rgba(245, 158, 11, 0.14)',
  warningBorder: 'rgba(245, 158, 11, 0.34)',
  shadowSmall: '0 1px 2px rgba(0, 0, 0, 0.25)',
  shadowFloating: '0 8px 24px rgba(0, 0, 0, 0.45)',
  gridMinorNum: 0x1f1f22,
  gridMajorNum: 0x2a2a2e,
  gridOriginNum: 0x52525b,
  frameFillNum: 0x19191b,
  frameStrokeNum: 0x323236,
  frameLabelNum: 0xa1a1a6,
  selectionNum: 0x3b82f6,
  selectionFillAlpha: 0.12,
  handleFillNum: 0x19191b,
  snapGuideNum: 0x3b82f6,
};

export const NOTE_PALETTE_SWATCHES = [
  { hex: '#FEF3C7', name: 'Butter' },
  { hex: '#DBEAFE', name: 'Sky' },
  { hex: '#DCFCE7', name: 'Sage' },
  { hex: '#FCE7F3', name: 'Rose' },
  { hex: '#EDE9FE', name: 'Lilac' },
  { hex: '#FFFFFF', name: 'Paper' },
] as const;

export const COLLABORATOR_PALETTE = [
  '#2563EB',
  '#0D9488',
  '#D97706',
  '#DC2626',
  '#7C3AED',
  '#0284C7',
] as const;

export const UI_FONT_FAMILY =
  '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

export const MONO_FONT_FAMILY =
  'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

export const MOTION_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';

let activeTheme: ThemeMode = 'light';

export function getActiveThemeMode(): ThemeMode {
  return activeTheme;
}

export function getThemeTokens(mode: ThemeMode = activeTheme): ThemePalette {
  return mode === 'dark' ? DARK_THEME : LIGHT_THEME;
}

export function setActiveThemeMode(mode: ThemeMode): void {
  activeTheme = mode;
}
