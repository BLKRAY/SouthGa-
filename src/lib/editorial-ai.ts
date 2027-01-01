import type { supabase } from './supabase';

type Client = NonNullable<typeof supabase>;

export const EDITORIAL_AI_TASKS = [
  { id: 'headline', label: 'Headlines' },
  { id: 'recap', label: 'Game recap' },
  { id: 'schedule_organization', label: 'Organize schedule' },
  { id: 'statistical_analysis', label: 'Analyze statistics' },
  { id: 'article_ideas', label: 'Article ideas' },
  { id: 'newsletter', label: 'Newsletter draft' },
  { id: 'ranking_suggestions', label: 'Ranking suggestions' },
] as const;

export type EditorialAITask = (typeof EDITORIAL_AI_TASKS)[number]['id'];
export type EditorialAIDraftStatus = 'pending_review' | 'approved' | 'rejected';

export interface EditorialAISourceLink {
  label: string;
  url: string;
}

export interface EditorialAIDraft {
  id: string;
  created_by: string;
  task: EditorialAITask;
  source_material: string;
  generated_content: string;
  source_links: EditorialAISourceLink[];
  status: EditorialAIDraftStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  article_id: string | null;
  article_slug: string | null;
  created_at: string;
}

export interface EditorialAIConfiguration {
  configured: boolean;
  message: string;
}

export interface EditorialVoicePreset {
  id: string;
  created_by: string;
  name: string;
  direction: string;
  created_at: string;
  updated_at: string;
}

export type EditorialAIUsageOutcome =
  | 'success'
  | 'provider_unreachable'
  | 'provider_rejected'
  | 'invalid_response'
  | 'config_error'
  | 'rate_limited';

export interface EditorialAIUsageEntry {
  id: number;
  user_id: string | null;
  task: EditorialAITask;
  provider: string;
  model: string;
  outcome: EditorialAIUsageOutcome;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  request_at: string;
}

const DRAFT_COLUMNS = 'id,created_by,task,source_material,generated_content,source_links,status,reviewed_by,reviewed_at,article_id,article_slug,created_at';

function normalizeDraft(row: EditorialAIDraft): EditorialAIDraft {
  return { ...row, source_links: Array.isArray(row.source_links) ? row.source_links : [] };
}

export async function fetchEditorialAIConfiguration(client: Client): Promise<EditorialAIConfiguration> {
  const { data, error } = await client.functions.invoke('editorial-assistant', { body: { action: 'status' } });
  if (error) {
    return {
      configured: false,
      message: 'The SouthGa AI service is unavailable. Confirm its Supabase Edge Function is deployed and the provider secrets are configured.',
    };
  }
  return {
    configured: data?.configured === true,
    message: typeof data?.message === 'string' ? data.message : 'Provider configuration status is unavailable.',
  };
}

export async function fetchEditorialAIDrafts(client: Client): Promise<EditorialAIDraft[]> {
  const { data, error } = await client
    .from('editorial_ai_drafts')
    .select(DRAFT_COLUMNS)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw new Error(error.message);
  return ((data ?? []) as EditorialAIDraft[]).map(normalizeDraft);
}

export async function generateEditorialAIDraft(client: Client, input: {
  task: EditorialAITask;
  sourceMaterial: string;
  direction: string;
  sourceLinks?: EditorialAISourceLink[];
}): Promise<EditorialAIDraft> {
  const { data, error } = await client.functions.invoke('editorial-assistant', {
    body: {
      action: 'generate',
      task: input.task,
      sourceMaterial: input.sourceMaterial,
      direction: input.direction,
      sourceLinks: input.sourceLinks ?? [],
    },
  });
  if (error) throw new Error(error.message || 'The editorial draft could not be generated.');
  if (!data?.draft?.id) throw new Error('The AI service returned no saved editorial draft.');
  return normalizeDraft(data.draft as EditorialAIDraft);
}

export async function updateEditorialAIDraftSources(
  client: Client,
  draftId: string,
  sourceLinks: EditorialAISourceLink[],
): Promise<void> {
  const { error } = await client.rpc('set_editorial_ai_draft_sources', {
    p_draft_id: draftId,
    p_links: sourceLinks,
  });
  if (error) throw new Error(error.message);
}

export async function reviewEditorialAIDraft(
  client: Client,
  draftId: string,
  decision: 'approved' | 'rejected',
): Promise<void> {
  const { error } = await client.rpc('review_editorial_ai_draft', {
    p_draft_id: draftId,
    p_decision: decision,
  });
  if (error) throw new Error(error.message);
}

export async function createArticleDraftFromAI(client: Client, draft: EditorialAIDraft): Promise<{ id: string; slug: string }> {
  const title = draft.generated_content
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^#{1,6}\s*/, '').replace(/^(headline|title)\s*:\s*/i, ''))
    .find(Boolean)
    ?.slice(0, 140) || 'Editorial draft';
  const { data, error } = await client.rpc('create_article_draft_from_ai', {
    p_draft_id: draft.id,
    p_title: title,
  });
  if (error) throw new Error(error.message);
  const result = data as { article_id?: string; article_slug?: string } | null;
  if (!result?.article_id || !result?.article_slug) throw new Error('The approved AI draft was not converted into a newsroom draft.');
  return { id: result.article_id, slug: result.article_slug };
}

export async function fetchEditorialVoicePresets(client: Client): Promise<EditorialVoicePreset[]> {
  const { data, error } = await client
    .from('editorial_voice_presets')
    .select('id,created_by,name,direction,created_at,updated_at')
    .order('name');
  if (error) throw new Error(error.message);
  return (data ?? []) as EditorialVoicePreset[];
}

export async function saveEditorialVoicePreset(
  client: Client,
  userId: string,
  input: { id?: string; name: string; direction: string },
): Promise<EditorialVoicePreset> {
  const name = input.name.trim();
  const direction = input.direction.trim();
  if (name.length < 1 || name.length > 80) throw new Error('Preset names must be 1 to 80 characters.');
  if (direction.length < 1 || direction.length > 1000) throw new Error('Preset direction must be 1 to 1,000 characters.');
  const payload = { name, direction, updated_at: new Date().toISOString() };
  const query = input.id
    ? client.from('editorial_voice_presets').update(payload).eq('id', input.id).select('id,created_by,name,direction,created_at,updated_at').single()
    : client.from('editorial_voice_presets').insert({ ...payload, created_by: userId }).select('id,created_by,name,direction,created_at,updated_at').single();
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data as EditorialVoicePreset;
}

export async function deleteEditorialVoicePreset(client: Client, presetId: string): Promise<void> {
  const { error } = await client.from('editorial_voice_presets').delete().eq('id', presetId);
  if (error) throw new Error(error.message);
}

export async function fetchEditorialAIUsageReport(
  client: Client,
  filters: { from: string; to: string },
): Promise<EditorialAIUsageEntry[]> {
  let query = client
    .from('editorial_ai_usage_log')
    .select('id,user_id,task,provider,model,outcome,prompt_tokens,completion_tokens,total_tokens,request_at')
    .order('request_at', { ascending: false })
    .limit(5000);
  if (filters.from) query = query.gte('request_at', `${filters.from}T00:00:00.000Z`);
  if (filters.to) query = query.lte('request_at', `${filters.to}T23:59:59.999Z`);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []) as EditorialAIUsageEntry[];
}
