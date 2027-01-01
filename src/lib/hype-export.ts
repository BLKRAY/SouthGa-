import type { Athlete, Game, School } from '../types';
import type { HypeDesignDraft } from './hype';

export type HypeExportChampionship = {
  id: string;
  school_id: string;
  sport_id: string | null;
  season_label: string;
  title: string;
  description: string | null;
};

export async function renderHypeGraphicToDataUrl(
  _draft: HypeDesignDraft,
  _schools: School[],
  _games: Game[],
  _athletes: Athlete[],
  _championships: HypeExportChampionship[],
): Promise<string> {
  throw new Error('Canvas export is only available in the browser.');
}
