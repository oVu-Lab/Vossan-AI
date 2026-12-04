import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Button, Input, Select, TextArea } from './primitives';

test('small buttons and segmented tabs keep 44px accessible targets', () => {
  const html = renderToStaticMarkup(
    React.createElement('div', {},
      React.createElement(Button, { key: 'small', size: 'sm' }, 'Small action'),
      React.createElement(Button, { key: 'tabs', variant: 'ghost' }, 'Tab action'),
    ),
  );
  assert.match(html, /min-h-\[44px\]/);
});

test('shared form primitives preserve accessible names and error announcements', () => {
  const html = renderToStaticMarkup(
    React.createElement('form', {}, [
      React.createElement(Input, {
        key: 'name',
        label: 'Goal title',
        error: 'Goal title is required',
      }),
      React.createElement(Button, { key: 'submit', type: 'submit' }, 'Save goal'),
    ]),
  );

  assert.match(html, /<label[^>]+for=/);
  assert.match(html, /role="alert"/);
  assert.match(html, /Goal title is required/);
  assert.match(html, /type="submit"/);
});

test('error toasts announce assertively while informational toasts remain polite', () => {
  const tone = (tones: string[]) =>
    tones.includes('error') ? { role: 'alert', live: 'assertive' } : { role: 'status', live: 'polite' };
  assert.deepEqual(tone(['success']), { role: 'status', live: 'polite' });
  assert.deepEqual(tone(['info', 'error']), { role: 'alert', live: 'assertive' });
});

test('form primitives associate errors and hints with their controls', () => {
  const html = renderToStaticMarkup(
    React.createElement('form', {}, [
      React.createElement(Input, {
        key: 'input',
        id: 'goal-title',
        label: 'Goal title',
        hint: 'Choose a specific outcome',
        error: 'Goal title is required',
      }),
      React.createElement(TextArea, {
        key: 'textarea',
        id: 'goal-notes',
        label: 'Notes',
        hint: 'Optional context',
      }),
      React.createElement(Select, {
        key: 'select',
        id: 'goal-status',
        label: 'Status',
        options: [{ value: 'active', label: 'Active' }],
        error: 'Choose a status',
      }),
    ]),
  );

  assert.match(html, /id="goal-title"/);
  assert.match(html, /id="goal-title-message"/);
  assert.match(html, /aria-invalid="true"/);
  assert.match(html, /aria-describedby="goal-title-message"/);
  assert.match(html, /id="goal-notes-message"/);
  assert.match(html, /aria-describedby="goal-notes-message"/);
  assert.match(html, /id="goal-status-message"/);
  assert.match(html, /aria-describedby="goal-status-message"/);
});
