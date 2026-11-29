import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { InlineMarkdown, MarkdownView, sanitizeMarkdownUrl } from './MarkdownView';
import { CalibrationConversationView } from '../components/CalibrationConversationView';
import { CalibrationReviewView } from '../components/CalibrationReviewView';
import { parseCoachActionEnvelopeStrict } from '../../domain/coachActionSchemas';
import { parseCalibrationJsonStrict, type CalibrationResult } from '../../domain/calibrationSchemas';
import { extractStreamingCoachReplyText } from '../../application/coachActionService';
import type { CalibrationSessionState } from '../../domain/types';

function renderMd(content: string, props: Partial<React.ComponentProps<typeof MarkdownView>> = {}): string {
  return renderToStaticMarkup(<MarkdownView content={content} {...props} />);
}

test('1. renders bold, italic, bold-italic, and preserves snake_case identifiers', () => {
  const html = renderMd(
    'Focus on **Primary Goal** and *gentle pacing* with __steady habits__, _daily review_, and ***core focus*** while keeping `snake_case_name` and plain my_var_name intact.',
  );
  assert.match(html, /<strong[^>]*>Primary Goal<\/strong>/);
  assert.match(html, /<em[^>]*>gentle pacing<\/em>/);
  assert.match(html, /<strong[^>]*>steady habits<\/strong>/);
  assert.match(html, /<em[^>]*>daily review<\/em>/);
  assert.match(html, /<strong[^>]*><em[^>]*>core focus<\/em><\/strong>/);
  assert.match(html, /my_var_name/);
  assert.doesNotMatch(html, /<em[^>]*>var<\/em>/);
});

test('2. renders ordered, unordered, and nested lists including proposed workspace summary', () => {
  const workspaceSummary = [
    'Here is your proposed Meridian starting workspace:',
    '',
    '- **Primary Goal:** AP Human Geography study, using a flexible daily approach.',
    '- **Key Habit:** Start studying immediately after coming home from school.',
    '- **Time Block:** 30–45 minutes dedicated daily.',
    '  - Keep phone in another room',
    '  - Review flashcards first',
    '',
    '1. Review your milestones',
    '2. Confirm your starter habits',
    '3. Begin your first focus block',
  ].join('\n');

  const html = renderMd(workspaceSummary);
  assert.match(html, /<p[^>]*>Here is your proposed Meridian starting workspace:<\/p>/);
  assert.match(html, /<ul[^>]*>/);
  assert.match(html, /<strong[^>]*>Primary Goal:<\/strong> AP Human Geography study/);
  assert.match(html, /<strong[^>]*>Key Habit:<\/strong> Start studying immediately/);
  assert.match(html, /<strong[^>]*>Time Block:<\/strong> 30–45 minutes dedicated daily\./);
  assert.match(html, /<li[^>]*>Keep phone in another room<\/li>/);
  assert.match(html, /<ol[^>]*>/);
  assert.match(html, /<li[^>]*>Review your milestones<\/li>/);
  assert.match(html, /<li[^>]*>Confirm your starter habits<\/li>/);
  assert.doesNotMatch(html, /\*\*Primary Goal:\*\*/);
});

test('3. renders headings (h1-h6), paragraphs, and single-line breaks', () => {
  const md = [
    '# Weekly Focus Plan',
    '## Morning Routine',
    '### Deep Work Block',
    '#### Notes',
    '',
    'First line of paragraph',
    'Second line of same paragraph',
    '',
    'Separate second paragraph.',
  ].join('\n');

  const html = renderMd(md);
  assert.match(html, /<h1[^>]*>Weekly Focus Plan<\/h1>/);
  assert.match(html, /<h2[^>]*>Morning Routine<\/h2>/);
  assert.match(html, /<h3[^>]*>Deep Work Block<\/h3>/);
  assert.match(html, /<h4[^>]*>Notes<\/h4>/);
  assert.match(html, /<p[^>]*>First line of paragraph<br\/>Second line of same paragraph<\/p>/);
  assert.match(html, /<p[^>]*>Separate second paragraph\.<\/p>/);
});

test('4. renders safe links with external attributes and blocks unsafe URLs and raw HTML', () => {
  assert.equal(sanitizeMarkdownUrl('https://meridian.example/docs'), 'https://meridian.example/docs');
  assert.equal(sanitizeMarkdownUrl('http://example.com/a'), 'http://example.com/a');
  assert.equal(sanitizeMarkdownUrl('mailto:coach@example.com'), 'mailto:coach@example.com');
  assert.equal(sanitizeMarkdownUrl('/coach'), '/coach');
  assert.equal(sanitizeMarkdownUrl('#summary'), '#summary');
  assert.equal(sanitizeMarkdownUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeMarkdownUrl('java\tscript:alert(1)'), null);
  assert.equal(sanitizeMarkdownUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(sanitizeMarkdownUrl('vbscript:msgbox(1)'), null);
  assert.equal(sanitizeMarkdownUrl('//evil.example.com/phish'), null);

  const md = [
    'Read [AP Guide](https://apcentral.collegeboard.org/courses/ap-human-geography) or [Email](mailto:help@example.com).',
    'Blocked: [Click me](javascript:alert(1)) and [Data](data:text/html;base64,PHNjcmlwdD4=).',
    'Raw HTML: <script>window.__xss=1</script> <img src=x onerror=alert(1)>',
  ].join('\n\n');

  const html = renderMd(md);
  assert.match(
    html,
    /<a[^>]*href="https:\/\/apcentral\.collegeboard\.org\/courses\/ap-human-geography"[^>]*target="_blank"[^>]*rel="noopener noreferrer nofollow"[^>]*>AP Guide<\/a>/,
  );
  assert.match(html, /<a[^>]*href="mailto:help@example\.com"[^>]*>Email<\/a>/);
  assert.doesNotMatch(html, /href="javascript:/i);
  assert.doesNotMatch(html, /href="data:/i);
  assert.match(html, /Click me/);
  // Raw HTML tags must be escaped, never rendered as executable elements
  assert.doesNotMatch(html, /<script>/i);
  assert.doesNotMatch(html, /<img\s/i);
  assert.match(html, /&lt;script&gt;window\.__xss=1&lt;\/script&gt;/);
});

test('5. renders inline code and fenced code blocks without parsing Markdown inside code', () => {
  const md = [
    'Use `**not_bold**` and ``code with ` tick`` inline.',
    '',
    '```ts',
    'const goal = "**AP Human Geography**";',
    'console.log(goal);',
    '```',
  ].join('\n');

  const html = renderMd(md);
  assert.match(html, /<code[^>]*>\*\*not_bold\*\*<\/code>/);
  assert.match(html, /<code[^>]*>code with ` tick<\/code>/);
  assert.match(html, /<pre[^>]*><code[^>]*>const goal = &quot;\*\*AP Human Geography\*\*&quot;;\nconsole\.log\(goal\);<\/code><\/pre>/);
  assert.match(html, />ts</);
});

test('6. renders blockquotes and horizontal rules', () => {
  const md = [
    '> **Daily Reminder:** Consistency beats intensity.',
    '> Keep your study block realistic.',
    '',
    '---',
    '',
    'Next section below the rule.',
  ].join('\n');

  const html = renderMd(md);
  assert.match(html, /<blockquote[^>]*>/);
  assert.match(html, /<strong[^>]*>Daily Reminder:<\/strong> Consistency beats intensity\./);
  assert.match(html, /<hr[^>]*\/>/);
  assert.match(html, /<p[^>]*>Next section below the rule\.<\/p>/);
});

test('7. handles partial/incomplete Markdown safely during streaming without crashing or corrupting final output', () => {
  const fullResponse = [
    'Here is your plan:',
    '',
    '- **Primary Goal:** AP Human Geography',
    '- Read [Study Guide](https://example.com/guide)',
    '',
    '```text',
    'Block 1: 30m',
    '```',
  ].join('\n');

  // Render every incremental prefix (streaming character-by-character / chunk-by-chunk)
  for (let len = 1; len <= fullResponse.length; len += 3) {
    const partial = fullResponse.slice(0, len);
    assert.doesNotThrow(() => {
      const partialHtml = renderMd(partial, { streaming: true });
      assert.ok(partialHtml.includes('data-markdown-view="true"'));
    });
  }

  // Explicitly test unclosed delimiters during streaming
  const unclosed = 'Starting **bold text and `inline code and [Link](https://exam\n\n```js\nconst x = 1;';
  const unclosedHtml = renderMd(unclosed, { streaming: true });
  assert.match(unclosedHtml, /const x = 1;/);
  assert.match(unclosedHtml, /<pre[^>]*>/);

  // Final completed output matches non-streaming render
  const finalHtml = renderMd(fullResponse, { streaming: false });
  assert.match(finalHtml, /<strong[^>]*>Primary Goal:<\/strong> AP Human Geography/);
  assert.match(finalHtml, /<a[^>]*href="https:\/\/example\.com\/guide"[^>]*>Study Guide<\/a>/);
  assert.match(finalHtml, /<pre[^>]*><code[^>]*>Block 1: 30m<\/code><\/pre>/);
});

test('8. existing stored conversation messages and workspace review summaries render Markdown without mutating source data', () => {
  const storedMarkdown = [
    'Here is your proposed Meridian starting workspace:',
    '',
    '- **Primary Goal:** AP Human Geography study, using a flexible daily approach.',
    '- **Key Habit:** Start studying immediately after coming home from school.',
    '- **Time Block:** 30–45 minutes dedicated daily.',
  ].join('\n');

  const session: CalibrationSessionState = {
    id: 'primary',
    stage: 'conversation',
    promptVersion: '2.0.0',
    displayName: 'Maya',
    coachingTone: 'direct',
    currentTopicId: 'preferences',
    completedTopics: ['goals', 'habits', 'schedule_availability', 'constraints', 'preferences'],
    skippedTopics: [],
    topicNeedsFollowUp: [],
    confirmedFacts: ['[Goals] AP Human Geography'],
    messages: [
      {
        id: 'msg-stored-1',
        role: 'assistant',
        content: storedMarkdown,
        topicId: 'preferences',
        createdAt: '2026-11-29T10:00:00.000Z',
      },
      {
        id: 'msg-stored-2',
        role: 'user',
        content: 'Keep **literal** user text untouched.',
        topicId: 'preferences',
        createdAt: '2026-11-29T10:01:00.000Z',
      },
    ],
    readyForReview: true,
    draftResultJson: null,
    initializationId: 'init-1',
    initializationStatus: 'idle',
    lastError: null,
    pausedAt: null,
    completedAt: null,
    updatedAt: '2026-11-29T10:01:00.000Z',
  };

  const convHtml = renderToStaticMarkup(
    <CalibrationConversationView
      session={session}
      streamingText="Streaming **live** bullet:\n- *First* step"
      isStreaming={true}
      isSynthesizing={false}
      error={null}
      onSendReply={async () => {}}
      onSkipTopic={async () => {}}
      onReviseAnswer={async () => {}}
      onPause={async () => {}}
      onCancelRequest={() => {}}
      onGeneratePlan={async () => {}}
    />,
  );

  // Assistant stored message renders formatted Markdown
  assert.match(convHtml, /<strong[^>]*>Primary Goal:<\/strong> AP Human Geography study/);
  assert.match(convHtml, /<ul[^>]*>/);
  assert.doesNotMatch(convHtml, /\*\*Primary Goal:\*\*/);

  // Live streaming bubble also renders formatted Markdown
  assert.match(convHtml, /<strong[^>]*>live<\/strong>/);
  assert.match(convHtml, /<em[^>]*>First<\/em> step/);

  // User message stays plain text (not converted to <strong>)
  assert.match(convHtml, /Keep \*\*literal\*\* user text untouched\./);

  // Original stored Markdown string in session is untouched
  assert.equal(session.messages[0].content, storedMarkdown);

  // CalibrationReviewView renders Markdown in summary, rationales, and recommendations
  const plan: CalibrationResult = {
    schemaVersion: '1.0',
    calibrationComplete: true,
    summary: 'Built for **AP Human Geography** with a *30–45 minute* daily study block.',
    profile: {
      displayName: 'Maya',
      coachingTone: 'direct',
      primaryFocusAreas: ['AP Human Geography'],
      availableTimePerDayMinutes: 45,
      weekendAvailableMinutes: 90,
      planningStyle: 'light',
      bio: null,
    },
    goals: [
      {
        tempId: 'goal_1',
        title: 'AP Human Geography Mastery',
        description: 'Review **1 unit** each week.',
        category: 'Education',
        horizon: 'medium',
        priority: 'high',
        targetDate: '2027-05-01',
        milestones: [{ title: 'Complete Unit 1–3 review', dueDate: '2027-02-01' }],
        rationale: 'Directly tied to your **Primary Goal**.',
      },
    ],
    habits: [],
    initialPlans: [],
    focusSettings: null,
    enabledModules: ['focus'],
    recommendations: ['Start **immediately** after returning home from school.'],
    assumptions: ['Assumed *30–45m* weekday window.'],
  };

  const reviewHtml = renderToStaticMarkup(
    <CalibrationReviewView
      plan={plan}
      onChangePlan={() => {}}
      onBackToConversation={() => {}}
      onConfirmCreate={async () => {}}
      creating={false}
      error={null}
    />,
  );
  assert.match(reviewHtml, /<strong[^>]*>AP Human Geography<\/strong>/);
  assert.match(reviewHtml, /<em[^>]*>30–45 minute<\/em>/);
  assert.match(reviewHtml, /<strong[^>]*>immediately<\/strong>/);
  assert.match(reviewHtml, /<em[^>]*>30–45m<\/em>/);
});

test('9. structured JSON responses and streaming coach JSON extraction remain unaffected', () => {
  const coachJson = JSON.stringify({
    schemaVersion: '1.0',
    response: {
      text: 'Here is your plan:\n\n- **Primary Goal:** AP Human Geography\n- *Daily Block:* 30m',
      followUpPrompts: ['Adjust duration'],
    },
    actions: [],
  });

  // Streaming extractor preserves Markdown inside response.text without leaking JSON
  const streamed = extractStreamingCoachReplyText(coachJson);
  assert.equal(streamed, 'Here is your plan:\n\n- **Primary Goal:** AP Human Geography\n- *Daily Block:* 30m');

  // Strict Coach envelope parser still parses cleanly
  const parsedCoach = parseCoachActionEnvelopeStrict(coachJson);
  assert.equal(parsedCoach.ok, true);
  assert.equal(parsedCoach.data?.response.text, streamed);

  // Rendered output from extracted text formats Markdown cleanly
  const html = renderMd(parsedCoach.data!.response.text);
  assert.match(html, /<strong[^>]*>Primary Goal:<\/strong> AP Human Geography/);
  assert.match(html, /<em[^>]*>Daily Block:<\/em> 30m/);

  // Strict Calibration JSON parser still rejects markdown-fenced JSON
  const fencedJson = '```json\n{"schemaVersion":"1.0"}\n```';
  const calCheck = parseCalibrationJsonStrict(fencedJson);
  assert.equal(calCheck.ok, false);
});

test('10. malformed Markdown fails gracefully without throwing', () => {
  const malformedCases = [
    '',
    '   \n\n  ',
    '**unclosed bold *and nested italic',
    '***mismatched** delimiters*',
    '[broken link](',
    '[empty url]()',
    '[nested [brackets]](https://example.com/a_(b))',
    '```unclosed-fence\nline 1\nline 2',
    '###',
    '> > > > > deeply nested quote **bold**',
    '\\*escaped\\* and \\`escaped\\`',
  ];

  for (const sample of malformedCases) {
    assert.doesNotThrow(() => {
      const html = renderMd(sample);
      assert.equal(typeof html, 'string');
    });
  }

  // InlineMarkdown helper also renders safely on malformed input
  const inlineHtml = renderToStaticMarkup(<InlineMarkdown content="Check **bold** and [unclosed(" />);
  assert.match(inlineHtml, /<strong[^>]*>bold<\/strong>/);
  assert.match(inlineHtml, /\[unclosed\(/);
});
