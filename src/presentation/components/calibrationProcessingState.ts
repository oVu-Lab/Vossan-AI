import type { CanonicalCalibrationTopicId } from '../../domain/calibrationPrompt';

/**
 * Pure lifecycle & contextual status resolution for the Meridian Calibration
 * AI Coach processing experience.
 *
 * Guarantees:
 * - Zero artificial delays: visibility ends immediately once streamed text begins,
 *   or when the request completes, pauses, cancels, or errors.
 * - Deterministic, stage-accurate copy with zero random unrelated phrases.
 * - Strictly human-facing copy — never exposes internal technical terminology.
 */

export type CalibrationProcessingIntent =
  | 'opening'
  | 'reply'
  | 'skip'
  | 'revision'
  | 'synthesis';

export type CalibrationProcessingStage =
  | 'opening'
  | 'initial_answer'
  | 'follow_up_answer'
  | 'skip_topic'
  | 'revision'
  | 'synthesis'
  | 'switching_model';

export interface ProcessingStatusStep {
  readonly id: string;
  readonly label: string;
  readonly detail: string;
  /** Elapsed real-request ms threshold at which this step becomes active */
  readonly minElapsedMs: number;
}

export interface CalibrationProcessingVisibilityInput {
  isStreaming: boolean;
  streamingText: string;
  isSynthesizing: boolean;
  hasError?: boolean;
}

/**
 * Determines whether the animated AI processing core should be visible.
 * Stops immediately as soon as the first visible streamed characters arrive,
 * and never stays visible after completion, cancellation, pause, or error.
 */
export function shouldShowCalibrationProcessing(
  input: CalibrationProcessingVisibilityInput,
): boolean {
  if (!input.isStreaming && !input.isSynthesizing) {
    return false;
  }
  if (input.isSynthesizing) {
    return true;
  }
  return input.isStreaming && input.streamingText.trim().length === 0;
}

export interface ResolveCalibrationStageInput {
  intent: CalibrationProcessingIntent | null;
  isSynthesizing: boolean;
  isSwitchingModel?: boolean;
  userMessageCount: number;
  totalMessageCount: number;
}

/**
 * Maps the live calibration request intent + conversation state into a
 * truthful, lifecycle-accurate processing stage.
 */
export function resolveCalibrationProcessingStage(
  input: ResolveCalibrationStageInput,
): CalibrationProcessingStage {
  if (input.isSwitchingModel) {
    return 'switching_model';
  }
  if (input.isSynthesizing || input.intent === 'synthesis') {
    return 'synthesis';
  }
  if (input.intent === 'skip') {
    return 'skip_topic';
  }
  if (input.intent === 'revision') {
    return 'revision';
  }
  if (input.intent === 'opening' || (input.userMessageCount === 0 && input.totalMessageCount === 0)) {
    return 'opening';
  }
  if (input.userMessageCount <= 1) {
    return 'initial_answer';
  }
  return 'follow_up_answer';
}

export interface ProcessingStepsInput {
  stage: CalibrationProcessingStage;
  currentTopicId?: CanonicalCalibrationTopicId;
  coreSufficientCount?: number;
  coreTotalCount?: number;
  needsFollowUp?: boolean;
}

/**
 * Returns the ordered contextual status steps for the active calibration stage.
 * Copy is intentionally grounded in what is actually occurring during each stage.
 */
export function getProcessingStatusSteps(
  input: ProcessingStepsInput,
): readonly ProcessingStatusStep[] {
  const {
    stage,
    currentTopicId = 'goals',
    coreSufficientCount = 0,
    coreTotalCount = 5,
    needsFollowUp = false,
  } = input;

  switch (stage) {
    case 'opening':
      return [
        {
          id: 'opening-priorities',
          label: 'Understanding your priorities',
          detail: 'Tailoring the opening question to your chosen coaching style',
          minElapsedMs: 0,
        },
        {
          id: 'opening-details',
          label: 'Identifying key details',
          detail: 'Preparing a focused personal calibration flow',
          minElapsedMs: 1400,
        },
        {
          id: 'opening-question',
          label: 'Setting up your next question',
          detail: 'Opening your personal calibration conversation',
          minElapsedMs: 2800,
        },
      ];

    case 'initial_answer':
      return [
        {
          id: 'initial-analyze',
          label: 'Analyzing your response',
          detail: 'Reading what matters most to you right now',
          minElapsedMs: 0,
        },
        {
          id: 'initial-priorities',
          label: 'Understanding your priorities',
          detail: 'Capturing the core direction from your answer',
          minElapsedMs: 1100,
        },
        {
          id: 'initial-details',
          label: 'Identifying key details',
          detail: 'Noting specifics to personalize your workspace',
          minElapsedMs: 2200,
        },
        {
          id: 'initial-context',
          label: 'Updating your Core Context',
          detail: 'Recording your first anchor across calibration areas',
          minElapsedMs: 3400,
        },
        {
          id: 'initial-next',
          label: 'Setting up your next question',
          detail: 'Selecting the clearest next question for you',
          minElapsedMs: 4700,
        },
      ];

    case 'follow_up_answer': {
      const isPreferenceOrScheduleTopic =
        currentTopicId === 'preferences' ||
        currentTopicId === 'schedule_availability' ||
        currentTopicId === 'constraints';
      const isNearCompletion = coreTotalCount > 0 && coreSufficientCount >= coreTotalCount - 1;

      return [
        {
          id: 'followup-analyze',
          label: 'Analyzing your response',
          detail: 'Reviewing what you shared in context',
          minElapsedMs: 0,
        },
        {
          id: 'followup-connect',
          label: 'Connecting the dots',
          detail: 'Linking this answer with your earlier calibration notes',
          minElapsedMs: 1050,
        },
        {
          id: 'followup-context',
          label: 'Updating your Core Context',
          detail: 'Refining your personal setup profile',
          minElapsedMs: 2150,
        },
        isPreferenceOrScheduleTopic
          ? {
              id: 'followup-preferences',
              label: 'Mapping your preferences',
              detail: 'Aligning pace, schedule, and structure to your routine',
              minElapsedMs: 3300,
            }
          : needsFollowUp
            ? {
                id: 'followup-details',
                label: 'Identifying key details',
                detail: 'Checking where a brief follow-up will sharpen your plan',
                minElapsedMs: 3300,
              }
            : {
                id: 'followup-preferences',
                label: 'Mapping your preferences',
                detail: 'Shaping recommendations around your goals and habits',
                minElapsedMs: 3300,
              },
        isNearCompletion
          ? {
              id: 'followup-prepare-next',
              label: 'Preparing your next step',
              detail: 'Bringing your calibration context together for review',
              minElapsedMs: 4500,
            }
          : {
              id: 'followup-next-question',
              label: 'Setting up your next question',
              detail: 'Focusing on the next helpful calibration area',
              minElapsedMs: 4500,
            },
      ];
    }

    case 'skip_topic':
      return [
        {
          id: 'skip-context',
          label: 'Updating your Core Context',
          detail: 'Noting your preference to skip this area for now',
          minElapsedMs: 0,
        },
        {
          id: 'skip-connect',
          label: 'Connecting the dots',
          detail: 'Keeping calibration focused on what matters most to you',
          minElapsedMs: 1200,
        },
        {
          id: 'skip-next',
          label: 'Setting up your next question',
          detail: 'Moving smoothly to the next calibration area',
          minElapsedMs: 2500,
        },
      ];

    case 'revision':
      return [
        {
          id: 'revision-analyze',
          label: 'Analyzing your response',
          detail: 'Reviewing your updated answer',
          minElapsedMs: 0,
        },
        {
          id: 'revision-context',
          label: 'Updating your Core Context',
          detail: 'Refreshing your calibration profile with your revision',
          minElapsedMs: 1150,
        },
        {
          id: 'revision-connect',
          label: 'Connecting the dots',
          detail: 'Re-aligning your priorities around your updated detail',
          minElapsedMs: 2400,
        },
        {
          id: 'revision-next',
          label: 'Setting up your next question',
          detail: 'Preparing the updated follow-up question',
          minElapsedMs: 3700,
        },
      ];

    case 'synthesis':
      return [
        {
          id: 'synth-goals',
          label: 'Structuring your goals',
          detail: 'Shaping clear priorities and practical milestones from your answers',
          minElapsedMs: 0,
        },
        {
          id: 'synth-habits',
          label: 'Organizing your initial habits',
          detail: 'Matching sustainable routines to your real availability',
          minElapsedMs: 1550,
        },
        {
          id: 'synth-framework',
          label: 'Building your personal framework',
          detail: 'Balancing daily focus blocks and coaching preferences',
          minElapsedMs: 3200,
        },
        {
          id: 'synth-workspace',
          label: 'Preparing your workspace',
          detail: 'Assembling your personalized plan for review',
          minElapsedMs: 5000,
        },
      ];

    case 'switching_model':
      return [
        {
          id: 'switch-model-recover',
          label: 'Switching to an available model',
          detail: 'Primary model is temporarily busy—retrying automatically with a compatible model.',
          minElapsedMs: 0,
        },
        {
          id: 'switch-model-continue',
          label: 'Continuing your calibration',
          detail: 'Preserving your answers and completing this request cleanly.',
          minElapsedMs: 2000,
        },
      ];
  }
}

/**
 * Selects the active step index strictly from real elapsed request time.
 * Clamps cleanly on the final step without awkward backward looping.
 */
export function resolveActiveProcessingStepIndex(
  steps: readonly ProcessingStatusStep[],
  elapsedMs: number,
): number {
  if (steps.length === 0) return 0;
  const safeElapsed = Math.max(0, Number.isFinite(elapsedMs) ? elapsedMs : 0);
  let activeIndex = 0;
  for (let i = 0; i < steps.length; i += 1) {
    if (safeElapsed >= steps[i].minElapsedMs) {
      activeIndex = i;
    } else {
      break;
    }
  }
  return activeIndex;
}

export function getStageHeaderLabel(stage: CalibrationProcessingStage): string {
  if (stage === 'switching_model') return 'Model Recovery';
  return stage === 'synthesis' ? 'Workspace Synthesis' : 'Personal Calibration';
}
