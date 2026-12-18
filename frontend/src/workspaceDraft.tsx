import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import type { Resume } from './api';

export type WorkspaceDraft = {
  title: string;
  content: string;
  job_description: string;
  resumeId: string;
  fileName: string;
  sourceDocumentJson: string;
  draftId: string;
  serverRevision: string;
};

const emptyDraft = (): WorkspaceDraft => ({
  title: '我的简历', content: '', job_description: '', resumeId: '', fileName: '', sourceDocumentJson: '', draftId: '', serverRevision: '',
});
const storageKey = (userId: string) => `job-resume:workspace:${userId}`;

function readDraft(userId: string): WorkspaceDraft {
  try {
    const value = JSON.parse(sessionStorage.getItem(storageKey(userId)) || '{}');
    if (!value || typeof value !== 'object') return emptyDraft();
    const draft = emptyDraft();
    for (const field of Object.keys(draft) as (keyof WorkspaceDraft)[]) {
      if (typeof value[field] === 'string') draft[field] = value[field];
    }
    return draft;
  } catch { return emptyDraft(); }
}

export function clearWorkspaceDraft(userId: string) {
  try { sessionStorage.removeItem(storageKey(userId)); } catch { /* Storage can be disabled. */ }
}

export function seedWorkspaceSample(userId: string, resume: Resume, jobDescription: string) {
  const seeded: WorkspaceDraft = {
    title: resume.title,
    content: resume.content,
    job_description: jobDescription,
    resumeId: resume.id,
    fileName: '',
    sourceDocumentJson: resume.source_document ? JSON.stringify(resume.source_document) : '',
    draftId: '',
    serverRevision: '',
  };
  try { sessionStorage.setItem(storageKey(userId), JSON.stringify(seeded)); } catch { /* Storage can be disabled. */ }
}

type DraftContextValue = {
  draft: WorkspaceDraft;
  updateDraft: (change: Partial<WorkspaceDraft>) => void;
  resetDraft: () => void;
  storageAvailable: boolean;
};
const DraftContext = createContext<DraftContextValue | null>(null);

export function WorkspaceDraftProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const [draft, setDraft] = useState(() => readDraft(userId));
  const current = useRef(draft);
  const [storageAvailable, setStorageAvailable] = useState(true);
  function updateDraft(change: Partial<WorkspaceDraft>) {
    const next = { ...current.current, ...change };
    current.current = next;
    setDraft(next);
    try {
      sessionStorage.setItem(storageKey(userId), JSON.stringify(next));
      setStorageAvailable(true);
    } catch { setStorageAvailable(false); }
  }
  function resetDraft() {
    current.current = emptyDraft();
    setDraft(current.current);
    clearWorkspaceDraft(userId);
  }
  return <DraftContext.Provider value={{ draft, updateDraft, resetDraft, storageAvailable }}>
    {children}
  </DraftContext.Provider>;
}

export function useWorkspaceDraft() {
  const context = useContext(DraftContext);
  if (!context) throw new Error('WorkspaceDraftProvider is required');
  return context;
}
