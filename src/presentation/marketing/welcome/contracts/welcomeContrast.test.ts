import { MATRIX_COLORS } from '../demo/modes/habitsLegacyCanvas';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

const WELCOME_CSS_PATH = path.resolve(process.cwd(), 'src/presentation/marketing/welcome/welcome.css');

const EXPECTED_DARK: Readonly<Record<string, string>> = {
  '--wx-canvas': '#05070B',
  '--wx-plate-1': '#0A0E15',
  '--wx-plate-2': '#111720',
  '--wx-graphite': '#181F2A',
  '--wx-seam': '#3A475A',
  '--wx-ink': '#F6FBFF',
  '--wx-ink-muted': '#C3D4E6',
  '--wx-cobalt': '#71A5FF',
  '--wx-ice': '#64EDFF',
  '--wx-ignite-text': '#FF8B50',
  '--wx-emerald-text': '#6CE4B0',
  '--wx-gold-text': '#FFD47E',
  '--wx-berry-text': '#F8A6B6',
  '--wx-ignite': '#FF7438',
  '--wx-on-ignite': '#070B14',
  '--wx-sun': '#FFDA55',
  '--wx-punch': '#FF7438',
  '--wx-mint': '#58DEAE',
  '--wx-volt': '#0046CE',
  '--wx-on-warm': '#070B14',
  '--wx-on-volt': '#FFFFFF',
  '--wx-emerald': '#6CE4B0',
  '--wx-gold': '#FFD47E',
  '--wx-focus': '#64EDFF',
  '--wx-guard': '#0A0E15',
  '--wx-edge': '#05070B',
};

const EXPECTED_LIGHT: Readonly<Record<string, string>> = {
  '--wx-canvas': '#F6FBFF',
  '--wx-plate-1': '#FFFFFF',
  '--wx-plate-2': '#F2F8FF',
  '--wx-graphite': '#ECF5FF',
  '--wx-seam': '#BDCCE0',
  '--wx-ink': '#070B14',
  '--wx-ink-muted': '#42526A',
  '--wx-cobalt': '#0046CE',
  '--wx-ice': '#0046CE',
  '--wx-ignite-text': '#B22C00',
  '--wx-emerald-text': '#006342',
  '--wx-gold-text': '#7D4600',
  '--wx-berry-text': '#A00A51',
  '--wx-ignite': '#F34718',
  '--wx-on-ignite': '#070B14',
  '--wx-sun': '#FFDA55',
  '--wx-punch': '#FF7438',
  '--wx-mint': '#58DEAE',
  '--wx-volt': '#0046CE',
  '--wx-on-warm': '#070B14',
  '--wx-on-volt': '#FFFFFF',
  '--wx-emerald': '#006342',
  '--wx-gold': '#7D4600',
  '--wx-focus': '#0046CE',
  '--wx-guard': '#FFFFFF',
  '--wx-edge': '#F6FBFF',
};

const SURFACES = ['--wx-canvas', '--wx-plate-1', '--wx-plate-2', '--wx-graphite'] as const;
const TEXT_ROLES = [
  '--wx-ink', '--wx-ink-muted', '--wx-cobalt', '--wx-ice',
  '--wx-ignite-text', '--wx-emerald-text', '--wx-gold-text', '--wx-berry-text',
] as const;
const GRAPHIC_ROLES = ['--wx-emerald', '--wx-gold', '--wx-focus'] as const;
const SOLID_TEXT_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['--wx-on-ignite', '--wx-ignite'],
  ['--wx-on-warm', '--wx-sun'],
  ['--wx-on-warm', '--wx-punch'],
  ['--wx-on-warm', '--wx-mint'],
  ['--wx-on-volt', '--wx-volt'],
];
const SOLID_FILLS = ['--wx-ignite', '--wx-sun', '--wx-punch', '--wx-mint', '--wx-volt'] as const;

function parseScopeTokens(css: string, scopePattern: RegExp): Record<string, string> {
  const match = css.match(scopePattern);
  assert.ok(match, `Could not find scope block matching ${scopePattern} in welcome.css`);
  const tokens: Record<string, string> = {};
  const rx = /(--wx-[\w-]+)\s*:\s*(#[0-9a-fA-F]{6})\b/g;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(match[1])) !== null) {
    assert.equal(Object.hasOwn(tokens, m[1]), false, `Duplicate token ${m[1]}`);
    tokens[m[1]] = m[2].toUpperCase();
  }
  return tokens;
}

function channelToLinear(byte: number): number {
  const s = byte / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function relativeLuminance(hex: string): number {
  return (
    0.2126 * channelToLinear(parseInt(hex.slice(1, 3), 16)) +
    0.7152 * channelToLinear(parseInt(hex.slice(3, 5), 16)) +
    0.0722 * channelToLinear(parseInt(hex.slice(5, 7), 16))
  );
}

function contrastRatio(fg: string, bg: string): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

describe('Welcome --wx-* WCAG 2.2 AA contrast matrix (v12.0)', () => {
  const css = fs.readFileSync(WELCOME_CSS_PATH, 'utf8');
  const light = parseScopeTokens(css, /(?:^|\n)\s*\.wx-root\s*\{([\s\S]*?)\n\s*\}/);
  const dark = parseScopeTokens(css, /\.dark\s+\.wx-root\s*\{([\s\S]*?)\n\s*\}/);

  it('defines exact 25 semantic tokens plus --wx-edge in both first theme blocks', () => {
    assert.deepEqual(light, EXPECTED_LIGHT);
    assert.deepEqual(dark, EXPECTED_DARK);
    assert.equal(Object.keys(light).filter((k) => k !== '--wx-edge').length, 25);
    assert.equal(Object.keys(dark).filter((k) => k !== '--wx-edge').length, 25);
  });

  it('keeps CTA, receipt, progress and habit signals legible on both finishes', () => {
    for (const [theme, t] of [['dark', dark], ['light', light]] as const) {
      for (const face of [t['--wx-punch'], '#ff985a']) {
        assert.ok(contrastRatio(t['--wx-on-warm'], face) >= 4.5);
      }
      for (const face of [t['--wx-ink'], t['--wx-ice']]) {
        assert.ok(contrastRatio(t['--wx-canvas'], face) >= 4.5);
      }
      for (const surface of SURFACES) {
        for (const color of MATRIX_COLORS[theme]) assert.ok(contrastRatio(color, t[surface]) >= 3, color);
        for (const ink of ['--wx-ice', '--wx-gold-text', '--wx-ink-muted']) {
          assert.ok(contrastRatio(t[ink], t[surface]) >= 4.5);
        }
      }
    }
  });

  it('passes 98 positive pairs, 40 outer-edge diagnostics, seam edges, and 4 negative guards', () => {
    const posKeys = new Set<string>();
    const edgeKeys = new Set<string>();
    const themes = [['dark', dark], ['light', light]] as const;

    for (const [name, t] of themes) {
      for (const fg of TEXT_ROLES) {
        for (const bg of SURFACES) {
          posKeys.add(`${name}|${fg}|${bg}|text`);
          const r = contrastRatio(t[fg], t[bg]);
          assert.ok(r >= 4.5, `${name} ${fg} on ${bg} = ${r.toFixed(2)} < 4.5`);
        }
      }
      for (const fg of GRAPHIC_ROLES) {
        for (const bg of SURFACES) {
          posKeys.add(`${name}|${fg}|${bg}|graphic`);
          const r = contrastRatio(t[fg], t[bg]);
          assert.ok(r >= 3.0, `${name} ${fg} on ${bg} = ${r.toFixed(2)} < 3.0`);
        }
      }
      for (const [fg, bg] of SOLID_TEXT_PAIRS) {
        posKeys.add(`${name}|${fg}|${bg}|solid-text`);
        const r = contrastRatio(t[fg], t[bg]);
        assert.ok(r >= 4.5, `${name} ${fg} on ${bg} = ${r.toFixed(2)} < 4.5`);
      }
      assert.ok(contrastRatio(t['--wx-ink'], t['--wx-edge']) >= 4.5);
      assert.ok(contrastRatio(t['--wx-ink-muted'], t['--wx-edge']) >= 4.5);

      for (const fill of SOLID_FILLS) {
        const needsBorder =
          (name === 'dark' && fill === '--wx-volt') ||
          (name === 'light' && (fill === '--wx-sun' || fill === '--wx-punch' || fill === '--wx-mint'));
        for (const bg of SURFACES) {
          edgeKeys.add(`${name}|${fill}|${bg}|edge`);
          const r = contrastRatio(t[fill], t[bg]);
          if (needsBorder) {
            assert.ok(r < 3.0, `${name} bordered fill ${fill} on ${bg} = ${r.toFixed(2)}`);
            assert.ok(contrastRatio(t['--wx-ink'], t[bg]) >= (name === 'dark' ? 12.5 : 14.37));
          } else {
            assert.ok(r >= 3.0, `${name} direct fill ${fill} on ${bg} = ${r.toFixed(2)} < 3.0`);
          }
        }
      }
    }
    assert.equal(posKeys.size, 98);
    assert.equal(edgeKeys.size, 40);

    // 4 explicit negative guards
    assert.ok(contrastRatio(dark['--wx-volt'], dark['--wx-graphite']) < 3.0);
    assert.ok(contrastRatio(light['--wx-sun'], light['--wx-canvas']) < 3.0);
    assert.ok(contrastRatio(light['--wx-seam'], light['--wx-graphite']) < 3.0);
    assert.ok(contrastRatio(dark['--wx-on-volt'], dark['--wx-ignite']) < 4.5);
  });
});
