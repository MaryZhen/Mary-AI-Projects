import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it } from 'vitest';
import { clearWorkspaceDraft, useWorkspaceDraft, WorkspaceDraftProvider } from './workspaceDraft';

function Editor() {
  const { draft, updateDraft } = useWorkspaceDraft();
  return <input aria-label="draft" value={draft.content}
    onChange={(event) => updateDraft({ content: event.target.value })} />;
}

beforeEach(() => sessionStorage.clear());

it('restores this tab draft after remount without sharing it across users', () => {
  const first = render(<WorkspaceDraftProvider userId="user-a"><Editor /></WorkspaceDraftProvider>);
  fireEvent.change(screen.getByLabelText('draft'), { target: { value: '合成简历内容' } });
  first.unmount();
  const restored = render(<WorkspaceDraftProvider userId="user-a"><Editor /></WorkspaceDraftProvider>);
  expect((screen.getByLabelText('draft') as HTMLInputElement).value).toBe('合成简历内容');
  restored.unmount();
  const other = render(<WorkspaceDraftProvider userId="user-b"><Editor /></WorkspaceDraftProvider>);
  expect((screen.getByLabelText('draft') as HTMLInputElement).value).toBe('');
  other.unmount();
  clearWorkspaceDraft('user-a');
  render(<WorkspaceDraftProvider userId="user-a"><Editor /></WorkspaceDraftProvider>);
  expect((screen.getByLabelText('draft') as HTMLInputElement).value).toBe('');
});
