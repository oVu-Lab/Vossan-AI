import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

const WELCOME_CSS_PATH = path.resolve(process.cwd(), 'src/presentation/marketing/welcome/welcome.css');

const EXPECTED_DARK: Readonly<Record<string, string>> = {
  '--wx-canvas': '#090909',
  '--wx-plate-1': '#101010',
  '--wx-plate-2': '#191919',
  '--wx-graphite': '#232323',
  '--wx-seam': '#484848',
  '--wx-ink': '#F8F9FA',
  '--wx-ink-muted': '#BEBEBE',
  '--wx-cobalt': '#DDDDDD',
  '--wx-ice': '#F1F4F6',
  '--wx-ignite-text': '#FF8763',
  '--wx-emerald-text': '#6CE4B0',
  '--wx-gold-text': '#FFD47E',
  '--wx-berry-text': '#F8A6B6',
  '--wx-ignite': '#FF5928',
  '--wx-on-ignite': '#101010',
  '--wx-sun': '#FFDA55',
  '--wx-punch': '#FF5928',
  '--wx-mint': '#58DEAE',
  '--wx-volt': '#414141',
  '--wx-on-warm': '#101010',
  '--wx-on-volt': '#FFFFFF',
  '--wx-emerald': '#6CE4B0',
  '--wx-gold': '#FFD47E',
  '--wx-focus': '#FF8763',
  '--wx-guard': '#101010',
  '--wx-edge': '#090909',
};

const EXPECTED_LIGHT: Readonly<Record<string, string>> = {
  '--wx-canvas': '#FAF9F6',
  '--wx-plate-1': '#FFFFFF',
  '--wx-plate-2': '#FAF9F8',
  '--wx-graphite': '#F8F7F4',
  '--wx-seam': '#D4D3CF',
  '--wx-ink': '#101010',
  '--wx-ink-muted': '#525252',
  '--wx-cobalt': '#292929',
  '--wx-ice': '#323536',
  '--wx-ignite-text': '#AA2A00',
  '--wx-emerald-text': '#185A3F',
  '--wx-gold-text': '#764009',
  '--wx-berry-text': '#8F253F',
  '--wx-ignite': '#FB5525',
  '--wx-on-ignite': '#101010',
  '--wx-sun': '#FFDA55',
  '--wx-punch': '#FF7148',
  '--wx-mint': '#58DEAE',
  '--wx-volt': '#262626',
  '--wx-on-warm': '#101010',
  '--wx-on-volt': '#FFFFFF',
  '--wx-emerald': '#185A3F',
  '--wx-gold': '#764009',
  '--wx-focus': '#AA2A00',
  '--wx-guard': '#FFFFFF',
  '--wx-edge': '#FAF9F6',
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

describe('Welcome --wx-* WCAG 2.2 AA contrast matrix (v6.0)', () => {
  const css = fs.readFileSync(WELCOME_CSS_PATH, 'utf8');
  const light = parseScopeTokens(css, /(?:^|\n)\s*\.wx-root\s*\{([\s\S]*?)\n\s*\}/);
  const dark = parseScopeTokens(css, /\.dark\s+\.wx-root\s*\{([\s\S]*?)\n\s*\}/);

  it('defines exact 25 semantic tokens plus --wx-edge in both first theme blocks', () => {
    assert.deepEqual(light, EXPECTED_LIGHT);
    assert.deepEqual(dark, EXPECTED_DARK);
    assert.equal(Object.keys(light).filter((k) => k !== '--wx-edge').length, 25);
    assert.equal(Object.keys(dark).filter((k) => k !== '--wx-edge').length, 25);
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
