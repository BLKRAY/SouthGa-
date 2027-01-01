import type { User } from '@supabase/supabase-js';
import type { supabase } from './supabase';

export type HypeCategory = 'game_day' | 'final_score' | 'athlete' | 'matchup' | 'championship' | 'schedule';
export type HypeStatus = 'draft' | 'approved';
export type HypeBackground = 'night' | 'stadium' | 'paper';
export type HypeTypography = 'block' | 'classic' | 'italic';

export interface HypeArtwork {
  headline: string;
  subheadline: string;
  kicker: string;
  primaryColor: string;
  accentColor: string;
  background: HypeBackground;
  typography: HypeTypography;
  schoolId: string;
  opponentSchoolId: string;
  gameId: string;
  athleteId: string;
  championshipId: string;
  allowPublic: boolean;
}

export interface HypeDesign {
  id: string;
  owner_id: string;
  title: string;
  category: HypeCategory;
  collection: string;
  artwork: HypeArtwork;
  status: HypeStatus;
  is_public: boolean;
  published_at: string | null;
  private_asset_path: string | null;
  public_asset_path: string | null;
  public_graphic_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface HypeDesignDraft {
  title: string;
  category: HypeCategory;
  collection: string;
  artwork: HypeArtwork;
}

type Client = NonNullable<typeof supabase>;

const DESIGN_COLUMNS = 'id,owner_id,title,category,collection,artwork,status,is_public,published_at,private_asset_path,public_asset_path,public_graphic_id,created_at,updated_at';

export async function fetchHypeDesigns(client: Client): Promise<HypeDesign[]> {
  const { data, error } = await client.from('hype_studio_designs').select(DESIGN_COLUMNS).order('updated_at', { ascending: false }).limit(200);
  if (error) throw new Error(error.message);
  return (data ?? []) as HypeDesign[];
}

export async function saveHypeDesign(client: Client, user: User, draft: HypeDesignDraft, designId?: string, current?: HypeDesign): Promise<HypeDesign> {
  const editing = Boolean(designId && current);
  const payload = {
    owner_id: user.id,
    title: draft.title.trim(),
    category: draft.category,
    collection: draft.collection.trim() || 'Unfiled',
    artwork: draft.artwork,
    // Editing an approved or published design keeps its approval and published
    // state (and its stored PNG) until the owner publishes the edited version.
    status: editing ? current!.status : ('draft' as const),
    is_public: editing ? current!.is_public : false,
    published_at: editing ? current!.published_at : null,
    private_asset_path: editing ? current!.private_asset_path : null,
    public_asset_path: editing ? current!.public_asset_path : null,
    public_graphic_id: editing ? current!.public_graphic_id : null,
    updated_at: new Date().toISOString(),
  };
  const query = designId
    ? client.from('hype_studio_designs').update(payload).eq('id', designId).select(DESIGN_COLUMNS).single()
    : client.from('hype_studio_designs').insert(payload).select(DESIGN_COLUMNS).single();
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data as HypeDesign;
}

export async function setHypeDesignApproved(client: Client, designId: string): Promise<HypeDesign> {
  const { data, error } = await client.from('hype_studio_designs').update({ status: 'approved', updated_at: new Date().toISOString() })
    .eq('id', designId).select(DESIGN_COLUMNS).single();
  if (error) throw new Error(error.message);
  return data as HypeDesign;
}

export async function setHypeDesignPublication(client: Client, designId: string, input: {
  publishedAt: string | null;
  isPublic: boolean;
  privateAssetPath: string | null;
  publicAssetPath: string | null;
  publicGraphicId: string | null;
}): Promise<HypeDesign> {
  const { data, error } = await client.from('hype_studio_designs').update({
    published_at: input.publishedAt,
    is_public: input.isPublic,
    private_asset_path: input.privateAssetPath,
    public_asset_path: input.publicAssetPath,
    public_graphic_id: input.publicGraphicId,
    updated_at: new Date().toISOString(),
  }).eq('id', designId).select(DESIGN_COLUMNS).single();
  if (error) throw new Error(error.message);
  return data as HypeDesign;
}

export async function deleteHypeDesign(client: Client, designId: string): Promise<void> {
  const { error } = await client.from('hype_studio_designs').delete().eq('id', designId);
  if (error) throw new Error(error.message);
}
