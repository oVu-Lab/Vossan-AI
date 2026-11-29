import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getProcessingStatusSteps,
  getStageHeaderLabel,
  resolveActiveProcessingStepIndex,
  resolveCalibrationProcessingStage,
  shouldShowCalibrationProcessing,
  type CalibrationProcessingStage,
} from './calibrationProcessingState';

const TECHNICAL_JARGON_PATTERN = /\b(llm|json|zod|sse|api|token|tokens|prompt|schema|http|gemini|model|backend|database|indexeddb)\b/i;

describe('Calibration Processing Visibility & Lifecycle Rules', () => {
  it('shows processing while streaming before first text arrives, and stops immediately when first text streams', () => {
    assert.equal(
      shouldShowCalibrationProcessing({
        isStreaming: true,
        streamingText: '',
        isSynthesizing: false,
      }),
      true,
    );

    assert.equal(
      shouldShowCalibrationProcessing({
        isStreaming: true,
        streamingText: '   ',
        isSynthesizing: false,
      }),
      true,
    );

    // First streamed token arrives -> stop processing state immediately
    assert.equal(
      shouldShowCalibrationProcessing({
        isStreaming: true,
        streamingText: 'Great',
        isSynthesizing: false,
      }),
      false,
    );
  });

  it('shows processing throughout workspace synthesis and hides immediately when idle, cancelled, or errored', () => {
    assert.equal(
      shouldShowCalibrationProcessing({
        isStreaming: false,
        streamingText: '',
        isSynthesizing: true,
      }),
      true,
    );

    assert.equal(
      shouldShowCalibrationProcessing({
        isStreaming: false,
        streamingText: '',
        isSynthesizing: false,
      }),
      false,
    );

    assert.equal(
      shouldShowCalibrationProcessing({
        isStreaming: false,
        streamingText: '',
        isSynthesizing: false,
        hasError: true,
      }),
      false,
    );
  });

  it('maps real calibration lifecycle intents and turn counts to accurate stages', () => {
    assert.equal(
      resolveCalibrationProcessingStage({
        intent: 'opening',
        isSynthesizing: false,
        userMessageCount: 0,
        totalMessageCount: 0,
      }),
      'opening',
    );

    assert.equal(
      resolveCalibrationProcessingStage({
        intent: 'reply',
        isSynthesizing: false,
        userMessageCount: 1,
        totalMessageCount: 2,
      }),
      'initial_answer',
    );

    assert.equal(
      resolveCalibrationProcessingStage({
        intent: 'reply',
        isSynthesizing: false,
        userMessageCount: 3,
        totalMessageCount: 6,
      }),
      'follow_up_answer',
    );

    assert.equal(
      resolveCalibrationProcessingStage({
        intent: 'skip',
        isSynthesizing: false,
        userMessageCount: 2,
        totalMessageCount: 4,
      }),
      'skip_topic',
    );

    assert.equal(
      resolveCalibrationProcessingStage({
        intent: 'revision',
        isSynthesizing: false,
        userMessageCount: 2,
        totalMessageCount: 4,
      }),
      'revision',
    );

    assert.equal(
      resolveCalibrationProcessingStage({
        intent: 'synthesis',
        isSynthesizing: true,
        userMessageCount: 5,
        totalMessageCount: 10,
      }),
      'synthesis',
    );
  });
});

describe('Contextual Copy Progression & Non-Technical Cleanliness', () => {
  it('progresses deterministically through answer-aware steps without awkward looping', () => {
    const steps = getProcessingStatusSteps({
      stage: 'follow_up_answer',
      currentTopicId: 'preferences',
      coreSufficientCount: 3,
      coreTotalCount: 5,
    });

    assert.equal(steps[0].label, 'Analyzing your response');
    assert.ok(steps.some((s) => s.label === 'Connecting the dots'));
    assert.ok(steps.some((s) => s.label === 'Updating your Core Context'));
    assert.ok(steps.some((s) => s.label === 'Mapping your preferences'));
    assert.equal(steps[steps.length - 1].label, 'Setting up your next question');

    assert.equal(resolveActiveProcessingStepIndex(steps, 0), 0);
    assert.equal(resolveActiveProcessingStepIndex(steps, 1100), 1);
    assert.equal(resolveActiveProcessingStepIndex(steps, 2200), 2);
    assert.equal(resolveActiveProcessingStepIndex(steps, 3400), 3);
    assert.equal(resolveActiveProcessingStepIndex(steps, 5000), 4);
    // Clamps cleanly on final step even on long requests
    assert.equal(resolveActiveProcessingStepIndex(steps, 60_000), 4);
  });

  it('uses Preparing your next step when core context is nearly complete', () => {
    const steps = getProcessingStatusSteps({
      stage: 'follow_up_answer',
      currentTopicId: 'preferences',
      coreSufficientCount: 4,
      coreTotalCount: 5,
    });
    assert.equal(steps[steps.length - 1].label, 'Preparing your next step');
  });

  it('uses dedicated workspace synthesis steps during final synthesis', () => {
    const steps = getProcessingStatusSteps({ stage: 'synthesis' });
    assert.deepEqual(
      steps.map((s) => s.label),
      [
        'Structuring your goals',
        'Organizing your initial habits',
        'Building your personal framework',
        'Preparing your workspace',
      ],
    );
    assert.equal(getStageHeaderLabel('synthesis'), 'Workspace Synthesis');
    assert.equal(getStageHeaderLabel('opening'), 'Personal Calibration');
  });

  it('never exposes internal technical terminology or implies analyzing a response before one exists', () => {
    const allStages: CalibrationProcessingStage[] = [
      'opening',
      'initial_answer',
      'follow_up_answer',
      'skip_topic',
      'revision',
      'synthesis',
    ];

    for (const stage of allStages) {
      const steps = getProcessingStatusSteps({ stage });
      assert.ok(steps.length >= 3, `Stage ${stage} should have multiple contextual steps`);
      let lastMs = -1;
      for (const step of steps) {
        assert.ok(step.minElapsedMs > lastMs, `Stage ${stage} step thresholds must be strictly increasing`);
        lastMs = step.minElapsedMs;
        assert.equal(
          TECHNICAL_JARGON_PATTERN.test(`${step.label} ${step.detail}`),
          false,
          `Stage ${stage} step "${step.label}" must not contain internal technical jargon`,
        );
      }
    }

    const openingSteps = getProcessingStatusSteps({ stage: 'opening' });
    assert.equal(
      openingSteps.some((s) => /analyzing your response/i.test(s.label)),
      false,
      'Opening stage should not claim to analyze a user response before any reply was submitted',
    );
  });

  it('surfaces a clear recovery stage when switching models after a transient error', () => {
    assert.equal(
      resolveCalibrationProcessingStage({
        intent: 'synthesis',
        isSynthesizing: true,
        isSwitchingModel: true,
        userMessageCount: 5,
        totalMessageCount: 10,
      }),
      'switching_model',
    );
    const steps = getProcessingStatusSteps({ stage: 'switching_model' });
    assert.ok(steps.length >= 2);
    assert.match(steps[0].label, /Switching to an available model/i);
    assert.equal(getStageHeaderLabel('switching_model'), 'Model Recovery');
  });
});
