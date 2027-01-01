export function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function channelToLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0;
  return (
    0.2126 * channelToLinear(rgb.r) +
    0.7152 * channelToLinear(rgb.g) +
    0.0722 * channelToLinear(rgb.b)
  );
}

export function contrastRatio(foregroundHex: string, backgroundHex: string): number {
  const l1 = relativeLuminance(foregroundHex);
  const l2 = relativeLuminance(backgroundHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

export function pickReadableInverse(backgroundHex: string): string {
  const dark = '#0B1514';
  const light = '#F2F8F6';
  return contrastRatio(dark, backgroundHex) >= contrastRatio(light, backgroundHex) ? dark : light;
}

export function evaluateContrast(ratio: number): { level: 'AAA' | 'AA' | 'AA Large' | 'Low'; label: string } {
  if (ratio >= 7) return { level: 'AAA', label: 'Excellent contrast (AAA)' };
  if (ratio >= 4.5) return { level: 'AA', label: 'Strong readable contrast (AA)' };
  if (ratio >= 3) return { level: 'AA Large', label: 'Borderline for small text (AA Large)' };
  return { level: 'Low', label: 'Low contrast — adjust hue or brightness' };
}
