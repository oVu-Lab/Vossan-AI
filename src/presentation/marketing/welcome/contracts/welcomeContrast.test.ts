import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

const WELCOME_CSS_PATH = path.resolve(process.cwd(), 'src/presentation/marketing/welcome/welcome.css');

function parseScopeTokens(css: string, scopePattern: RegExp): Record<string, string> {
  const match = css.match(scopePattern);
  assert.ok(match, `Could not find scope block matching ${scopePattern} in welcome.css`);
  const tokens: Record<string, string> = {};
  const rx = /(--wx-[\w-]+)\s*:\s*(#[0-9a-fA-F]{6})\b/g;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(match[1])) !== null) {
    tokens[m[1]] = m[2];
  }
  return tokens;
}

function channelToLinear(byte: number): number {
  const s = byte / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function relativeLuminance(hex: string): number {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return 0.2126 * channelToLinear(r) + 0.7152 * channelToLinear(g) + 0.0722 * channelToLinear(b);
}

function contrastRatio(fg: string, bg: string): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe('Welcome --wx-* WCAG 2.2 AA contrast matrix (§1.3.1)', () => {
  const css = fs.readFileSync(WELCOME_CSS_PATH, 'utf8');
  const light = parseScopeTokens(css, /(?:^|\n)\s*\.wx-root\s*\{([\s\S]*?)\n\s*\}/);
  const dark = parseScopeTokens(css, /\.dark\s+\.wx-root\s*\{([\s\S]*?)\n\s*\}/);

  it('passes all allowed dark-mode foreground/background pairs', () => {
    const allowed: Array<[string, string, number]> = [
      ['--wx-ink', '--wx-canvas', 4.5],
      ['--wx-ink', '--wx-plate-1', 4.5],
      ['--wx-ink', '--wx-plate-2', 4.5],
      ['--wx-ink', '--wx-graphite', 4.5],
      ['--wx-ink-muted', '--wx-canvas', 4.5],
      ['--wx-ink-muted', '--wx-plate-1', 4.5],
      ['--wx-ink-muted', '--wx-plate-2', 4.5],
      ['--wx-ink-muted', '--wx-graphite', 4.5],
      ['--wx-cobalt', '--wx-canvas', 4.5],
      ['--wx-cobalt', '--wx-plate-1', 4.5],
      ['--wx-cobalt', '--wx-plate-2', 4.5],
      ['--wx-ice', '--wx-canvas', 4.5],
      ['--wx-ice', '--wx-plate-1', 4.5],
      ['--wx-ice', '--wx-plate-2', 4.5],
      ['--wx-ice', '--wx-graphite', 4.5],
      ['--wx-ignite-text', '--wx-canvas', 4.5],
      ['--wx-ignite-text', '--wx-plate-1', 4.5],
      ['--wx-ignite-text', '--wx-plate-2', 4.5],
    ];
    for (const [fg, bg, min] of allowed) {
      const ratio = contrastRatio(dark[fg], dark[bg]);
      assert.ok(ratio >= min, `dark ${fg} (${dark[fg]}) on ${bg} (${dark[bg]}) = ${ratio.toFixed(2)}:1 < ${min}:1`);
    }
    assert.ok(contrastRatio(dark['--wx-cobalt'], dark['--wx-graphite']) < 4.5);
  });

  it('passes all allowed light-mode foreground/background pairs', () => {
    const allowed: Array<[string, string, number]> = [
      ['--wx-ink', '--wx-canvas', 4.5],
      ['--wx-ink', '--wx-plate-1', 4.5],
      ['--wx-ink', '--wx-plate-2', 4.5],
      ['--wx-ink', '--wx-graphite', 4.5],
      ['--wx-ink-muted', '--wx-canvas', 4.5],
      ['--wx-ink-muted', '--wx-plate-1', 4.5],
      ['--wx-ink-muted', '--wx-plate-2', 4.5],
      ['--wx-ink-muted', '--wx-graphite', 4.5],
      ['--wx-cobalt', '--wx-canvas', 4.5],
      ['--wx-cobalt', '--wx-plate-1', 4.5],
      ['--wx-cobalt', '--wx-plate-2', 4.5],
      ['--wx-ice', '--wx-canvas', 4.5],
      ['--wx-ice', '--wx-plate-1', 4.5],
      ['--wx-ice', '--wx-plate-2', 4.5],
      ['--wx-ignite-text', '--wx-canvas', 4.5],
      ['--wx-ignite-text', '--wx-plate-1', 4.5],
      ['--wx-ignite-text', '--wx-plate-2', 4.5],
      // Non-text ignite accent >= 3.0:1
      ['--wx-ignite', '--wx-canvas', 3.0],
      ['--wx-ignite', '--wx-plate-1', 3.0],
      ['--wx-ignite', '--wx-plate-2', 3.0],
      ['--wx-ignite', '--wx-graphite', 3.0],
    ];
    for (const [fg, bg, min] of allowed) {
      const ratio = contrastRatio(light[fg], light[bg]);
      assert.ok(ratio >= min, `light ${fg} (${light[fg]}) on ${bg} (${light[bg]}) = ${ratio.toFixed(2)}:1 < ${min}:1`);
    }
    assert.ok(contrastRatio(light['--wx-cobalt'], light['--wx-graphite']) < 4.5);
    assert.ok(contrastRatio(light['--wx-ice'], light['--wx-graphite']) < 4.5);
  });
});
