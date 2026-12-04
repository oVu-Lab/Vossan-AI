import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';

const CSS_PATH = path.resolve(process.cwd(), 'src/index.css');
const MIN_TEXT_CONTRAST = 4.5;
const MIN_NON_TEXT_CONTRAST = 3;

function parseHex(value: string): [number, number, number] {
  const hex = value.trim().replace('#', '');
  const normalized = hex.length === 3 ? [...hex].map((digit) => digit + digit).join('') : hex;
  assert.match(normalized, /^[0-9a-f]{6}$/i, `Expected hex color, got ${value}`);
  return [0, 2, 4].map((index) => parseInt(normalized.slice(index, index + 2), 16)) as [number, number, number];
}

function relativeLuminance(value: string): number {
  const channels = parseHex(value).map((channel) => {
    const channelRatio = channel / 255;
    return channelRatio <= 0.03928 ? channelRatio / 12.92 : ((channelRatio + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrastRatio(foreground: string, background: string): number {
  const foregroundLuminance = relativeLuminance(foreground);
  const backgroundLuminance = relativeLuminance(background);
  const lighter = Math.max(foregroundLuminance, backgroundLuminance);
  const darker = Math.min(foregroundLuminance, backgroundLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

function tokenValues(scope: string): Record<string, string> {
  const css = fs.readFileSync(CSS_PATH, 'utf8');
  const sectionMatch = css.match(new RegExp(`${scope}\\s*\\{([\\s\\S]*?)\\n\\}`));
  assert.ok(sectionMatch, `Missing CSS scope ${scope}`);
  const values: Record<string, string> = {};
  for (const match of sectionMatch![1].matchAll(/(--[\w-]+)\s*:\s*(#[0-9a-fA-F]{6})/g)) {
    values[match[1]] = match[2];
  }
  return values;
}

const LIGHT_BACKGROUNDS = ['--surface-canvas', '--surface-elevated', '--surface-subtle', '--surface-hover'];
const TEXT_TOKENS = [
  '--ink-primary',
  '--ink-secondary',
  '--ink-muted',
  '--accent-primary',
  '--state-success',
  '--state-warning',
  '--state-danger',
];

test('light theme text tokens meet WCAG 2.2 AA 4.5:1 on every solid surface', () => {
  const tokens = tokenValues(':root');
  for (const foregroundToken of TEXT_TOKENS) {
    for (const backgroundToken of LIGHT_BACKGROUNDS) {
      const ratio = contrastRatio(tokens[foregroundToken], tokens[backgroundToken]);
      assert.ok(
        ratio >= MIN_TEXT_CONTRAST,
        `${foregroundToken} on ${backgroundToken} is ${ratio.toFixed(2)}:1, below ${MIN_TEXT_CONTRAST}:1`,
      );
    }
  }
});

test('dark theme adjusted muted text meets WCAG 2.2 AA 4.5:1', () => {
  const tokens = tokenValues('.dark');
  for (const backgroundToken of LIGHT_BACKGROUNDS) {
    const ratio = contrastRatio(tokens['--ink-muted'], tokens[backgroundToken]);
    assert.ok(
      ratio >= MIN_TEXT_CONTRAST,
      `--ink-muted on ${backgroundToken} is ${ratio.toFixed(2)}:1, below ${MIN_TEXT_CONTRAST}:1`,
    );
  }
});

test('primary control accent tokens meet WCAG 2.2 AA non-text 3:1', () => {
  const light = tokenValues(':root');
  const dark = tokenValues('.dark');
  assert.ok(contrastRatio(light['--accent-primary'], light['--surface-canvas']) >= MIN_NON_TEXT_CONTRAST);
  const darkRatio = contrastRatio(dark['--accent-primary'], dark['--surface-canvas']);
  assert.ok(darkRatio >= MIN_NON_TEXT_CONTRAST, `dark accent border contrast is ${darkRatio.toFixed(2)}:1`);
});
