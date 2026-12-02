import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ConfirmDialog } from './primitives';

describe('ConfirmDialog destructive-action safety', () => {
  it('renders an accessible modal with explicit destructive intent and cancel path', () => {
    const html = renderToStaticMarkup(
      React.createElement(ConfirmDialog, {
        open: true,
        title: 'Delete this habit?',
        description: '"Reading" and its logged progress will be permanently removed from this device.',
        confirmLabel: 'Delete habit',
        onConfirm: () => {},
        onCancel: () => {},
      }),
    );

    assert.ok(html.includes('role="dialog"'));
    assert.ok(html.includes('aria-modal="true"'));
    assert.ok(html.includes('Delete this habit?'));
    assert.ok(html.includes('permanently removed'));
    assert.ok(html.includes('Delete habit'));
    assert.ok(html.includes('Cancel'));
    assert.ok(html.includes('data-testid="confirm-dialog-confirm"'));
  });

  it('disables confirmation while the destructive action is in flight to prevent duplicate deletion', () => {
    const html = renderToStaticMarkup(
      React.createElement(ConfirmDialog, {
        open: true,
        title: 'Delete this habit?',
        description: 'Working',
        busy: true,
        onConfirm: () => {},
        onCancel: () => {},
      }),
    );

    assert.ok(html.includes('disabled'));
    assert.ok(html.includes('Working...'));
  });

  it('renders nothing when closed', () => {
    const html = renderToStaticMarkup(
      React.createElement(ConfirmDialog, {
        open: false,
        title: 'Delete this habit?',
        description: 'Description',
        onConfirm: () => {},
        onCancel: () => {},
      }),
    );

    assert.ok(!html.includes('Delete this habit?'));
  });
});
