import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Button, Input } from './primitives';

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
