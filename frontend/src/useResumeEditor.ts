import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { api, errorText, post, type Resume, type ResumeDraft } from './api';
import { documentText, emptyDocument, type ResumeDocument } from './resumeDocument';
import { useWorkspaceDraft, type WorkspaceDraft } from './workspaceDraft';

function readDocument(text: string): ResumeDocument {
  try { const value = JSON.parse(text); return { ...emptyDocument(), ...value, personal: { ...emptyDocument().personal, ...value.personal } }; }
  catch { return emptyDocument(); }
}
function payload(draft: WorkspaceDraft) {
  const document = readDocument(draft.sourceDocumentJson);
  return { title: draft.title.trim() || '我的简历', content: draft.content, source_document: documentText(document).trim() ? document : null };
}
const signature = (draft: WorkspaceDraft) => JSON.stringify(payload(draft));

export function useResumeEditor() {
  const context = useWorkspaceDraft();
  const latest = useRef(context.draft);
  latest.current = context.draft;
  const [params, setParams] = useSearchParams();
  const cache = useQueryClient();
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [error, setError] = useState('');
  const [paused, setPaused] = useState(false);
  const inFlight = useRef<Promise<ResumeDraft | null> | null>(null);
  const saved = useRef({ id: context.draft.draftId, revision: Number(context.draft.serverRevision) || 1, signature: '' });
  const formal = useRef<Resume | null>(null);
  const opened = useRef('');
  const mounted = useRef(true);

  function edit(change: Partial<WorkspaceDraft>) {
    latest.current = { ...latest.current, ...change };
    context.updateDraft(change);
  }
  function adopt(record: ResumeDraft) {
    edit({ title: record.title, content: record.content, sourceDocumentJson: record.source_document ? JSON.stringify(record.source_document) : '', draftId: record.id, serverRevision: String(record.revision), resumeId: record.parent_resume_id || '' });
    saved.current = { id: record.id, revision: record.revision, signature: signature(latest.current) };
    opened.current = `draft:${record.id}`;
    if (mounted.current) {
      setParams({ draftId: record.id }, { replace: true });
      setStatus('saved');
    }
    cache.invalidateQueries({ queryKey: ['history'] });
  }
  const targetDraft = params.get('draftId');
  const targetResume = params.get('resumeId');
  useEffect(() => {
    let active = true;
    const draftId = targetDraft || (!targetResume ? latest.current.draftId : '');
    const resumeId = targetResume || (!draftId ? latest.current.resumeId : '');
    const key = draftId ? `draft:${draftId}` : resumeId ? `resume:${resumeId}` : 'new';
    if (opened.current === key) { setReady(true); return; }
    setReady(false);
    setError('');
    (async () => {
      try {
        if (draftId) {
          const record = await api<ResumeDraft>(`/resume-drafts/${draftId}`);
          if (!active) return;
          const local = latest.current;
          if (local.draftId === draftId && Number(local.serverRevision) === record.revision) {
            saved.current = { id: draftId, revision: record.revision, signature: JSON.stringify({ title: record.title, content: record.content, source_document: record.source_document }) };
            opened.current = key;
          } else if (local.draftId === draftId && local.sourceDocumentJson && Number(local.serverRevision) !== record.revision) {
            throw new Error('草稿已在其他页面更新。当前输入仍保留，请新建草稿或从历史重新打开以核对。');
          } else adopt(record);
        } else if (resumeId) {
          const record = await api<Resume>(`/resumes/${resumeId}`);
          if (!active) return;
          if (!record.confirmed) {
            adopt({ ...record, parent_resume_id: null });
          } else {
            formal.current = record;
            edit({ title: record.title, content: record.content, sourceDocumentJson: record.source_document ? JSON.stringify(record.source_document) : '', resumeId, draftId: '', serverRevision: '', fileName: '' });
            saved.current = { id: '', revision: 1, signature: signature(latest.current) };
            opened.current = key;
          }
        } else {
          opened.current = key;
        }
        if (active) setReady(true);
      } catch (failure) { if (active) { setError(errorText(failure)); setStatus('error'); } }
    })();
    return () => { active = false; };
  }, [targetDraft, targetResume]);

  async function saveNow(): Promise<ResumeDraft | null> {
    if (inFlight.current) { await inFlight.current; return saveNow(); }
    const snapshot = latest.current;
    const body = payload(snapshot);
    const stamp = signature(snapshot);
    if (!body.content.trim() && !body.source_document) return null;
    if (saved.current.signature === stamp) {
      return saved.current.id ? { ...body, id: saved.current.id, revision: saved.current.revision, parent_resume_id: snapshot.resumeId || null, created_at: 0 } : null;
    }
    if (mounted.current) { setStatus('saving'); setError(''); }
    const task = saved.current.id
      ? api<ResumeDraft>(`/resume-drafts/${saved.current.id}`, { method: 'PATCH', body: JSON.stringify({ ...body, revision: saved.current.revision }) })
      : post<ResumeDraft>('/resume-drafts', { ...body, parent_resume_id: snapshot.resumeId || null });
    inFlight.current = task;
    try {
      const record = await task;
      saved.current = { id: record.id, revision: record.revision, signature: stamp };
      edit({ draftId: record.id, serverRevision: String(record.revision) });
      opened.current = `draft:${record.id}`;
      if (mounted.current) {
        setParams({ draftId: record.id }, { replace: true });
        setStatus('saved');
      }
      cache.invalidateQueries({ queryKey: ['history'] });
      return record;
    } catch (failure) { if (mounted.current) { setStatus('error'); setError(errorText(failure)); } throw failure; }
    finally { inFlight.current = null; }
  }
  const saveRef = useRef(saveNow);
  saveRef.current = saveNow;
  const readyRef = useRef(ready);
  readyRef.current = ready;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (readyRef.current) void saveRef.current().catch(() => {});
    };
  }, []);
  const currentSignature = signature(context.draft);
  useEffect(() => {
    if (!ready || paused || currentSignature === saved.current.signature) return;
    const timer = window.setTimeout(() => { void saveRef.current().catch(() => {}); }, 900);
    return () => window.clearTimeout(timer);
  }, [currentSignature, ready, paused]);

  async function recognize() {
    const record = await saveNow();
    if (!record) throw new Error('请先上传或粘贴简历');
    const result = await post<ResumeDraft>(`/resume-drafts/${record.id}/recognize`, { consent: true, revision: record.revision });
    adopt(result);
  }
  async function publish() {
    const record = await saveNow();
    if (!record && formal.current) return formal.current;
    if (!record) throw new Error('请先填写简历表单');
    const result = await post<Resume>(`/resume-drafts/${record.id}/publish`, { revision: record.revision });
    formal.current = result;
    edit({ title: result.title, content: result.content, sourceDocumentJson: JSON.stringify(result.source_document), draftId: '', serverRevision: '', resumeId: result.id, fileName: '' });
    saved.current = { id: '', revision: 1, signature: signature(latest.current) };
    opened.current = `resume:${result.id}`;
    setParams({ resumeId: result.id }, { replace: true });
    setStatus('saved');
    cache.invalidateQueries({ queryKey: ['history'] });
    return result;
  }
  function reset(change: Partial<WorkspaceDraft> = {}) {
    context.resetDraft();
    latest.current = { ...latest.current, title: '我的简历', content: '', sourceDocumentJson: '', draftId: '', serverRevision: '', resumeId: '', fileName: '', ...change };
    context.updateDraft(latest.current);
    formal.current = null;
    saved.current = { id: '', revision: 1, signature: '' };
    opened.current = 'new';
    setParams({}, { replace: true });
    setError(''); setStatus('idle'); setReady(true);
  }
  function adoptFormal(record: Resume, jobDescription?: string) {
    formal.current = record;
    const next: Partial<WorkspaceDraft> = {
      title: record.title,
      content: record.content,
      sourceDocumentJson: record.source_document ? JSON.stringify(record.source_document) : '',
      resumeId: record.id,
      draftId: '',
      serverRevision: '',
      fileName: '',
    };
    if (typeof jobDescription === 'string') next.job_description = jobDescription;
    edit(next);
    saved.current = { id: '', revision: 1, signature: signature(latest.current) };
    opened.current = `resume:${record.id}`;
    if (mounted.current) {
      setParams({ resumeId: record.id }, { replace: true });
      setError('');
      setStatus('saved');
      setReady(true);
    }
    cache.invalidateQueries({ queryKey: ['history'] });
  }
  async function forkLocal() {
    const snapshot = latest.current;
    reset({ title: snapshot.title, content: snapshot.content, sourceDocumentJson: snapshot.sourceDocumentJson });
    await saveNow();
  }
  const dirty = currentSignature !== saved.current.signature;
  return { draft: context.draft, document: readDocument(context.draft.sourceDocumentJson), ready, status, error, setError, paused, setPaused, edit, reset, adoptFormal, saveNow, recognize, publish, forkLocal, dirty, storageAvailable: context.storageAvailable,
    formalId: !context.draft.draftId && !dirty ? context.draft.resumeId : '' };
}
