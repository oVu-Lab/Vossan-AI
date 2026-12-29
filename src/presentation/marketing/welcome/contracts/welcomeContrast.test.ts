import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

const WELCOME_CSS_PATH = path.resolve(process.cwd(), 'src/presentation/marketing/welcome/welcome.css');

const EXPECTED_DARK: Readonly<Record<string, string>> = {
  '--wx-canvas': '#070A21',
  '--wx-plate-1': '#0F1739',
  '--wx-plate-2': '#14234D',
  '--wx-graphite': '#202E5A',
  '--wx-seam': '#394579',
  '--wx-ink': '#FFF9EB',
  '--wx-ink-muted': '#C0CFFF',
  '--wx-cobalt': '#8FAFFF',
  '--wx-ice': '#58ECFF',
  '--wx-ignite-text': '#FF965B',
  '--wx-emerald-text': '#50F4B6',
  '--wx-gold-text': '#FFDB4B',
  '--wx-berry-text': '#FF99CC',
  '--wx-ignite': '#FF6A1A',
  '--wx-on-ignite': '#05070B',
  '--wx-sun': '#FFDB38',
  '--wx-punch': '#FF7246',
  '--wx-mint': '#36EDB4',
  '--wx-volt': '#3045E5',
  '--wx-on-warm': '#070A21',
  '--wx-on-volt': '#FFFFFF',
  '--wx-emerald': '#36EDB4',
  '--wx-gold': '#FFDB38',
  '--wx-focus': '#8FAFFF',
  '--wx-guard': '#0F1739',
  '--wx-edge': '#030407',
};

const EXPECTED_LIGHT: Readonly<Record<string, string>> = {
  '--wx-canvas': '#FFFAE8',
  '--wx-plate-1': '#FFFFFF',
  '--wx-plate-2': '#DEF5FF',
  '--wx-graphite': '#E1E9F8',
  '--wx-seam': '#D6B862',
  '--wx-ink': '#12143F',
  '--wx-ink-muted': '#394367',
  '--wx-cobalt': '#2339C2',
  '--wx-ice': '#00587C',
  '--wx-ignite-text': '#A62B0A',
  '--wx-emerald-text': '#006146',
  '--wx-gold-text': '#784700',
  '--wx-berry-text': '#991056',
  '--wx-ignite': '#C84306',
  '--wx-on-ignite': '#FFFFFF',
  '--wx-sun': '#FFDA15',
  '--wx-punch': '#FF683D',
  '--wx-mint': '#12E7AE',
  '--wx-volt': '#263BDD',
  '--wx-on-warm': '#12143F',
  '--wx-on-volt': '#FFFFFF',
  '--wx-emerald': '#006146',
  '--wx-gold': '#784700',
  '--wx-focus': '#2339C2',
  '--wx-guard': '#FFFFFF',
  '--wx-edge': '#EEF0EC',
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

describe('Welcome --wx-* WCAG 2.2 AA contrast matrix (v5.0 R3 §1.2-1.3.2)', () => {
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
