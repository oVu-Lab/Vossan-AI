import type { Form } from './juiceTypes';

export interface SolutionMeta {
  readonly id: 'echo-pf' | 'rhythm-fr' | 'rhythm-rf' | 'return-pfr';
  readonly cut: 2 | 3;
  readonly a: string;
  readonly b: string;
  readonly form: Exclude<Form, 'none'>;
  readonly toolTitle: string;
  readonly ctaLabel: string;
  readonly hint: string;
}

/**
 * Compact metadata tuples for the 4 reachable Make Room solutions (§3.3).
 * Imported exclusively by dynamic demo/ consumers, never eager Hero/WelcomePage.
 */
export const HERO_SOLUTIONS: readonly SolutionMeta[] = [
  {
    id: 'echo-pf',
    cut: 3,
    a: 'PF',
    b: 'C',
    form: 'echo',
    toolTitle: 'Recall first',
    ctaLabel: 'Try Echo',
    hint: 'Answer stays covered until you choose Reveal.',
  },
  {
    id: 'rhythm-fr',
    cut: 3,
    a: 'FR',
    b: 'C',
    form: 'rhythm',
    toolTitle: 'Pause after',
    ctaLabel: 'Try rest',
    hint: 'Skippable rest prompt appears after the focus block.',
  },
  {
    id: 'rhythm-rf',
    cut: 3,
    a: 'RF',
    b: 'C',
    form: 'rhythm',
    toolTitle: 'Pause first',
    ctaLabel: 'Try rest',
    hint: 'Skippable reset prompt appears before the focus block.',
  },
  {
    id: 'return-pfr',
    cut: 2,
    a: 'P',
    b: 'FR',
    form: 'return',
    toolTitle: 'Resume with cue',
    ctaLabel: 'Use cue',
    hint: 'Edit a next-step cue before handing off to Focus.',
  },
] as const;
