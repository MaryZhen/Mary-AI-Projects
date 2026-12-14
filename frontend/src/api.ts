import type { ResumeDocument } from './resumeDocument';
export type User = { id: string; email: string };
export type Resume = { id: string; title: string; content: string; source_document: ResumeDocument | null; confirmed: boolean; created_at: number; revision: number };
export type ResumeDraft = Omit<Resume, 'confirmed'> & { parent_resume_id: string | null };
export type Config = {
  model_configured: boolean;
  provider_notice: string;
  registration_enabled: boolean;
  invite_required: boolean;
  daily_limit: number | null;
};
export type Generation = {
  id: string;
  resume_id: string;
  source_text: string;
  job_description: string;
  status: 'generating' | 'succeeded' | 'failed';
  result: {
    sections: { heading: string; items: { text: string; source_quote: string }[] }[];
    gaps: string[];
    suggestions: string[];
  } | null;
  generated_text: string;
  edited_text: string;
  edited_resume: ResumeDocument | null;
  revision: number;
  error: string;
  created_at: number;
};

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('X-Requested-With', 'JobResume');
  if (typeof options.body === 'string') headers.set('Content-Type', 'application/json');
  let response: Response;
  try {
    response = await fetch(`/api${path}`, { ...options, headers, credentials: 'same-origin' });
  } catch {
    throw new Error('无法连接后端，请确认服务已启动后重试');
  }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    const detail = typeof data.detail === 'string' ? data.detail
      : response.status === 422 ? '输入不符合要求，请检查字段和长度'
      : response.status >= 500 ? '后端服务暂时异常，请稍后重试'
      : '请求未成功，请刷新页面后重试';
    throw new ApiError(response.status, detail);
  }
  if (response.status === 204) return undefined as T;
  if (!response.headers.get('Content-Type')?.includes('application/json')) {
    throw new Error('接口没有返回JSON，请检查前端代理与后端地址');
  }
  return response.json();
}

export function post<T>(path: string, data: unknown): Promise<T> {
  return api<T>(path, { method: 'POST', body: JSON.stringify(data) });
}

export const errorText = (error: unknown) => error instanceof Error
  ? error.message : '操作失败，请稍后重试';
