/**
 * Eager-safe SSR seed constants for the Welcome Make Room board & Demo XP bar.
 * Zero imports from demo/, stage/, fx/, blueprints/, React, or OGL.
 */

import type { Form, LinkMask } from './juiceTypes';

export type Piece = 'P' | 'F' | 'C' | 'R';
export type WindowId = 'a' | 'b';

export type HeroBoardCommand =
  | { type: 'piece'; piece: Piece; epoch: number; seq: number }
  | { type: 'window'; windowId: WindowId; epoch: number; seq: number }
  | { type: 'snap'; epoch: number; seq: number }
  | { type: 'swap'; epoch: number; seq: number }
  | { type: 'undo'; epoch: number; seq: number }
  | { type: 'run'; epoch: number; seq: number }
  | { type: 'reset'; epoch: number; seq: number };

export interface HeroBoardSnapshot {
  readonly epoch: number;
  readonly revision: number;
  readonly mode: 'snap' | 'manual';
  readonly cut: 2 | 3;
  readonly active: WindowId;
  readonly a: readonly Piece[];
  readonly b: readonly Piece[];
  readonly mask: LinkMask;
  readonly left: number;
  readonly form: Form;
  readonly runKind: 'run' | 'practice' | 'check';
  readonly status: 'idle' | 'running' | 'paused' | 'done';
  readonly canUndo: boolean;
  readonly level: number;
  readonly inLevel: number;
  readonly xpPct: number;
  readonly rank: string;
  readonly headline: string;
  readonly subline: string;
  readonly keptLabel: string | null;
  readonly keptToolTitle: string | null;
  readonly runningKind: 'timer' | 'sprint';
  readonly remainingMs: number;
  readonly piecePreviewMasks: Readonly<Record<Piece, number>>;
}

export const XP_PER_LEVEL = 500;
export const BASE_TOTAL_XP = 6400;
export const INITIAL_LEVEL = 12;
export const INITIAL_IN_LEVEL = 400;
export const INITIAL_PCT = 80;
export const INITIAL_RANK = 'WAYFINDER';

export const DEFAULT_HEADLINE = 'Make room · 25m study plan';
export const DEFAULT_SUBLINE = '0/2 links · Keep 5m free';

export const DEFAULT_DEMO_CTA = 'Try live demo';
export const DEFAULT_DEMO_CTA_MOBILE = 'Try demo';

export interface HeroChipSeed {
  readonly piece: Piece;
  readonly suffix: 'focus' | 'level' | 'rest' | 'habits';
  readonly mins: string;
}

export const HERO_CHIP_SEEDS: readonly HeroChipSeed[] = [
  { piece: 'F', suffix: 'focus', mins: '10m' },
  { piece: 'P', suffix: 'level', mins: '5m' },
  { piece: 'R', suffix: 'rest', mins: '5m' },
  { piece: 'C', suffix: 'habits', mins: '5m' },
] as const;

export const PIECE_LABEL: Readonly<Record<Piece, string>> = {
  P: 'Plan',
  F: 'Focus',
  R: 'Rest',
  C: 'Recall',
};
