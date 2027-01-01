import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { User } from '@supabase/supabase-js';
import { ActionButton, EmptyState, Field, LoadingState, SectionTitle, Tag, formatDate, palette, safeColor, styles as ui } from './components';
import { Alert } from './lib/confirm';
import { fetchEditorialAIConfiguration } from './lib/editorial-ai';
import { fetchPublishedChampionships } from './lib/extra-data';
import type { ChampionshipEntry } from './lib/extra-data';
import {
  deleteHypeDesign,
  fetchHypeDesigns,
  saveHypeDesign,
  setHypeDesignApproved,
  setHypeDesignPublication,
} from './lib/hype';
import type { HypeArtwork, HypeBackground, HypeCategory, HypeDesign, HypeDesignDraft, HypeTypography } from './lib/hype';
import { renderHypeGraphicToDataUrl } from './lib/hype-export';
import { supabase } from './lib/supabase';
import type { Athlete, Game, School } from './types';

const categories: Array<{ id: HypeCategory; label: string }> = [
  { id: 'game_day', label: 'Game day' },
  { id: 'final_score', label: 'Final score' },
  { id: 'athlete', label: 'Athlete' },
  { id: 'matchup', label: 'Matchup' },
  { id: 'championship', label: 'Championship' },
  { id: 'schedule', label: 'Schedule' },
];
const backgrounds: Array<{ id: HypeBackground; label: string }> = [
  { id: 'night', label: 'Night' },
  { id: 'stadium', label: 'Stadium' },
  { id: 'paper', label: 'Paper' },
];
const typographies: Array<{ id: HypeTypography; label: string }> = [
  { id: 'block', label: 'Block' },
  { id: 'classic', label: 'Classic' },
  { id: 'italic', label: 'Italic' },
];

function defaultArtwork(school?: School): HypeArtwork {
  return {
    headline: 'FRIDAY NIGHT',
    subheadline: 'Kickoff 7:30 PM',
    kicker: 'SOUTHGA+ GAME DAY',
    primaryColor: safeColor(school?.primary_color, '#C62835'),
    accentColor: safeColor(school?.secondary_color, '#F0B44D'),
    background: 'night',
    typography: 'block',
    schoolId: school?.id ?? '',
    opponentSchoolId: '',
    gameId: '',
    athleteId: '',
    championshipId: '',
    allowPublic: false,
  };
}

function defaultDraft(schools: School[]): HypeDesignDraft {
  const school = schools[0];
  return {
    title: 'New game-day graphic',
    category: 'game_day',
    collection: 'Game day',
    artwork: defaultArtwork(school),
  };
}

function fileSlug(value: string) {
  return value.toLocaleLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'southga-graphic';
}

function CategoryChip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: active }} onPress={onPress} style={[s.chip, active && s.chipActive]}>
      <Text style={[s.chipText, active && s.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

export function HypeStudio({ user, schools, games, athletes, championships: suppliedChampionships }: {
  user: User;
  schools: School[];
  games: Game[];
  athletes: Athlete[];
  championships?: ChampionshipEntry[];
}) {
  const { width } = useWindowDimensions();
  const wide = width >= 980;
  const [designs, setDesigns] = useState<HypeDesign[]>([]);
  const [championships, setChampionships] = useState<ChampionshipEntry[]>(suppliedChampionships ?? []);
  const [draft, setDraft] = useState<HypeDesignDraft>(() => defaultDraft(schools));
  const [editingId, setEditingId] = useState<string | undefined>();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState('');
  const [aiConfigured, setAiConfigured] = useState<boolean | null>(null);
  const [aiMessage, setAiMessage] = useState('Checking SouthGa AI configuration…');

  const schoolById = useMemo(() => new Map(schools.map((school) => [school.id, school])), [schools]);
  const sportById = useMemo(() => {
    const values = new Map<string, string>();
    games.forEach((game) => { if (game.sport?.name) values.set(game.sport_id, game.sport.name); });
    return values;
  }, [games]);
  const homeSchool = schoolById.get(draft.artwork.schoolId);
  const opponentSchool = schoolById.get(draft.artwork.opponentSchoolId);
  const selectedGame = games.find((game) => game.id === draft.artwork.gameId);
  const selectedAthlete = athletes.find((athlete) => athlete.id === draft.artwork.athleteId);
  const selectedChampionship = championships.find((item) => item.id === draft.artwork.championshipId);
  const currentDesign = editingId ? designs.find((design) => design.id === editingId) : undefined;

  const load = useCallback(async () => {
    if (!supabase) {
      setLoading(false);
      setError('Supabase is not configured. Hype Studio requires the connected SouthGa+ project.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      setDesigns(await fetchHypeDesigns(supabase));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Hype Studio designs could not be loaded.');
    }
    try {
      const configuration = await fetchEditorialAIConfiguration(supabase);
      setAiConfigured(configuration.configured);
      setAiMessage(configuration.configured
        ? `${configuration.message} AI-assisted copy is optional; every graphic still requires your review before publishing.`
        : `${configuration.message} Manual graphic design remains fully available.`);
    } catch {
      setAiConfigured(false);
      setAiMessage('SouthGa AI status could not be read. Manual graphic design remains fully available; no AI provider is assumed.');
    }
    if (!suppliedChampionships) {
      try {
        const next = await fetchPublishedChampionships(supabase);
        setChampionships(next);
      } catch {
        setChampionships([]);
      }
    }
    setLoading(false);
  }, [suppliedChampionships]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (Platform.OS !== 'web') {
      setPreviewUrl(null);
      setPreviewError('');
      return;
    }
    let alive = true;
    setPreviewError('');
    const timer = setTimeout(() => {
      void renderHypeGraphicToDataUrl(draft, schools, games, athletes, championships)
        .then((url) => { if (alive) setPreviewUrl(url); })
        .catch((caught) => {
          if (!alive) return;
          setPreviewUrl(null);
          setPreviewError(caught instanceof Error ? caught.message : 'The graphic preview could not be rendered.');
        });
    }, 280);
    return () => { alive = false; clearTimeout(timer); };
  }, [draft, schools, games, athletes, championships]);

  const setArtwork = (patch: Partial<HypeArtwork>) => {
    setDraft((current) => ({ ...current, artwork: { ...current.artwork, ...patch } }));
  };

  const chooseSchool = (schoolId: string) => {
    const school = schoolById.get(schoolId);
    setArtwork({
      schoolId,
      primaryColor: school ? safeColor(school.primary_color, '#C62835') : draft.artwork.primaryColor,
      accentColor: school ? safeColor(school.secondary_color, '#F0B44D') : draft.artwork.accentColor,
    });
  };

  const chooseGame = (gameId: string) => {
    const game = games.find((item) => item.id === gameId);
    if (!game) { setArtwork({ gameId: '' }); return; }
    const homeId = game.home_team?.school_id ?? '';
    const awayId = game.away_team?.school_id ?? '';
    const school = schoolById.get(homeId);
    setArtwork({
      gameId,
      schoolId: homeId || draft.artwork.schoolId,
      opponentSchoolId: awayId || draft.artwork.opponentSchoolId,
      primaryColor: school ? safeColor(school.primary_color, draft.artwork.primaryColor) : draft.artwork.primaryColor,
      accentColor: school ? safeColor(school.secondary_color, draft.artwork.accentColor) : draft.artwork.accentColor,
    });
  };

  const selectDesign = (design: HypeDesign) => {
    setEditingId(design.id);
    setDraft({
      title: design.title,
      category: design.category,
      collection: design.collection,
      artwork: { ...defaultArtwork(schoolById.get(design.artwork.schoolId)), ...design.artwork, allowPublic: design.is_public },
    });
    setMessage('');
    setError('');
  };

  const startNew = () => {
    setEditingId(undefined);
    setDraft(defaultDraft(schools));
    setMessage('');
    setError('');
  };

  const persist = useCallback(async (): Promise<HypeDesign | null> => {
    if (!supabase) { setError('Supabase is not configured.'); return null; }
    if (draft.title.trim().length < 1) { setError('Give this design a title before saving.'); return null; }
    const current = editingId ? designs.find((design) => design.id === editingId) : undefined;
    const saved = await saveHypeDesign(supabase, user, {
      ...draft,
      title: draft.title.trim(),
      collection: draft.collection.trim() || 'Unfiled',
    }, editingId, current);
    setDesigns((existing) => [saved, ...existing.filter((design) => design.id !== saved.id)]);
    setEditingId(saved.id);
    return saved;
  }, [designs, draft, editingId, user]);

  const saveDraft = async () => {
    if (busy) return;
    setBusy(true); setError(''); setMessage('');
    try {
      await persist();
      setMessage('Draft saved. Export, approve, or publish whenever it is ready.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The graphic could not be saved.');
    } finally { setBusy(false); }
  };

  const approve = async () => {
    if (busy || !supabase) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const saved = await persist();
      if (!saved) return;
      const approved = await setHypeDesignApproved(supabase, saved.id);
      setDesigns((existing) => [approved, ...existing.filter((design) => design.id !== approved.id)]);
      setMessage('Graphic approved. It remains private until you publish it.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The graphic could not be approved.');
    } finally { setBusy(false); }
  };

  const duplicateDesign = async (source?: HypeDesign) => {
    if (busy || !supabase) return;
    const origin = source ?? currentDesign;
    if (!origin) {
      setDraft((current) => ({ ...current, title: `${current.title} copy` }));
      setEditingId(undefined);
      setMessage('Copied the current editor into a new unsaved design. Save it to keep it in your library.');
      return;
    }
    setBusy(true); setError(''); setMessage('');
    try {
      const copy = await saveHypeDesign(supabase, user, {
        title: `${origin.title} copy`.slice(0, 100),
        category: origin.category,
        collection: origin.collection,
        artwork: { ...origin.artwork, allowPublic: false },
      });
      setDesigns((existing) => [copy, ...existing]);
      selectDesign(copy);
      setMessage('Design duplicated as a private draft.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The design could not be duplicated.');
    } finally { setBusy(false); }
  };

  const removeDesign = (design: HypeDesign) => {
    if (!supabase) return;
    Alert.alert('Delete this Hype Studio design?', `“${design.title}” will be removed from your library. This cannot be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete design', style: 'destructive', onPress: () => {
        void (async () => {
          setBusy(true); setError(''); setMessage('');
          try {
            await deleteHypeDesign(supabase, design.id);
            setDesigns((existing) => existing.filter((item) => item.id !== design.id));
            if (editingId === design.id) startNew();
            setMessage('Design deleted.');
          } catch (caught) {
            setError(caught instanceof Error ? caught.message : 'The design could not be deleted.');
          } finally { setBusy(false); }
        })();
      } },
    ]);
  };

  const exportPng = async () => {
    if (busy) return;
    if (Platform.OS !== 'web') {
      Alert.alert('Export from SouthGa+ in the browser', 'PNG download uses the browser canvas. Open SouthGa+ in Safari or another browser to export this graphic.');
      return;
    }
    setBusy(true); setError(''); setMessage('');
    try {
      const dataUrl = await renderHypeGraphicToDataUrl(draft, schools, games, athletes, championships);
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = `${fileSlug(draft.title)}.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setMessage('PNG exported at 1080 × 1350.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The PNG could not be exported.');
    } finally { setBusy(false); }
  };

  const publish = () => {
    if (busy) return;
    const publicSite = draft.artwork.allowPublic;
    Alert.alert(
      publicSite ? 'Publish graphic publicly?' : 'Publish private master?',
      publicSite
        ? 'The saved design and a full-resolution PNG will be made available to the SouthGa+ public site.'
        : 'The saved design and PNG will be stored privately in your owner library. Nothing is exposed publicly.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: publicSite ? 'Publish graphic' : 'Publish privately', onPress: () => {
          void (async () => {
            if (!supabase) return;
            setBusy(true); setError(''); setMessage('');
            try {
              let saved = await persist();
              if (!saved) return;
              if (saved.status !== 'approved') saved = await setHypeDesignApproved(supabase, saved.id);
              const dataUrl = await renderHypeGraphicToDataUrl(draft, schools, games, athletes, championships);
              const blob = await (await fetch(dataUrl)).blob();
              const privatePath = `${user.id}/${saved.id}-private.png`;
              const privateUpload = await supabase.storage.from('hype-studio-private').upload(privatePath, blob, { contentType: 'image/png', upsert: true });
              if (privateUpload.error) throw privateUpload.error;
              let published: HypeDesign;
              if (draft.artwork.allowPublic) {
                const publicPath = `${user.id}/${saved.id}-public.png`;
                const publicUpload = await supabase.storage.from('hype-studio-public').upload(publicPath, blob, { contentType: 'image/png', upsert: true });
                if (publicUpload.error) throw publicUpload.error;
                const publicUrl = supabase.storage.from('hype-studio-public').getPublicUrl(publicPath).data.publicUrl;
                let graphicId = saved.public_graphic_id;
                if (graphicId) {
                  const updated = await supabase.from('graphics').update({
                    title: draft.title.trim(), template: draft.category, image_url: publicUrl,
                    width: 1080, height: 1350, published: true,
                  }).eq('id', graphicId);
                  if (updated.error) throw updated.error;
                } else {
                  const inserted = await supabase.from('graphics').insert({
                    title: draft.title.trim(), template: draft.category, image_url: publicUrl,
                    width: 1080, height: 1350, created_by: user.id, published: true,
                  }).select('id').single();
                  if (inserted.error) throw inserted.error;
                  graphicId = inserted.data.id as string;
                }
                published = await setHypeDesignPublication(supabase, saved.id, {
                  publishedAt: new Date().toISOString(), isPublic: true,
                  privateAssetPath: privatePath, publicAssetPath: publicPath, publicGraphicId: graphicId,
                });
              } else {
                if (saved.public_graphic_id) {
                  const unpublished = await supabase.from('graphics').update({ published: false }).eq('id', saved.public_graphic_id);
                  if (unpublished.error) throw unpublished.error;
                }
                published = await setHypeDesignPublication(supabase, saved.id, {
                  publishedAt: new Date().toISOString(), isPublic: false,
                  privateAssetPath: privatePath, publicAssetPath: null, publicGraphicId: null,
                });
              }
              setDesigns((existing) => [published, ...existing.filter((design) => design.id !== published.id)]);
              setEditingId(published.id);
              setMessage(draft.artwork.allowPublic ? 'Graphic published to the SouthGa+ public library.' : 'Private master published to your owner library.');
            } catch (caught) {
              setError(caught instanceof Error ? caught.message : 'The graphic could not be published.');
            } finally { setBusy(false); }
          })();
        } },
      ],
    );
  };

  if (loading) return <LoadingState label="Loading your private Hype Studio library…" />;
  if (error && !designs.length) return <View style={s.root}><EmptyState title="Hype Studio unavailable" detail={error} action="Retry" onAction={() => void load()} /></View>;

  const gamesForSport = selectedGame ? games.filter((game) => game.sport_id === selectedGame.sport_id) : games;
  const athleteOptions = athletes.filter((athlete) => !draft.artwork.schoolId || athlete.school_id === draft.artwork.schoolId);
  const headlinePreview = selectedChampionship && draft.category === 'championship'
    ? selectedChampionship.title.toUpperCase()
    : (draft.artwork.headline || 'YOUR HEADLINE').toUpperCase();
  const primary = safeColor(draft.artwork.primaryColor, '#C62835');
  const accent = safeColor(draft.artwork.accentColor, '#F0B44D');
  const posterInk = draft.artwork.background === 'paper' ? '#141A21' : '#F7F8FA';

  return (
    <View style={s.root}>
      <View style={s.headingRow}>
        <View style={s.flex}>
          <Text style={ui.eyebrow}>OWNER-ONLY GRAPHICS</Text>
          <Text style={ui.screenTitle}>Hype Studio</Text>
          <Text style={s.copy}>Build game-day, final-score, athlete, matchup, championship, and schedule graphics. Export full-resolution PNGs or publish approved designs to SouthGa+.</Text>
        </View>
        <View style={s.headerActions}>
          <ActionButton label="New design" variant="secondary" compact onPress={startNew} />
          <Pressable accessibilityRole="button" accessibilityLabel="Refresh Hype Studio" onPress={() => void load()} style={s.refresh}><Text style={s.refreshText}>↻</Text></Pressable>
        </View>
      </View>

      {message ? <Pressable accessibilityRole="button" onPress={() => setMessage('')} style={s.message}><Text style={s.messageText}>{message}</Text><Text style={s.dismiss}>×</Text></Pressable> : null}
      {error ? <View style={s.errorBox}><Text style={s.errorText}>{error}</Text></View> : null}

      <View style={[s.aiNote, aiConfigured && s.aiNoteConnected]}>
        <Text style={[s.aiMark, aiConfigured && s.aiMarkConnected]}>{aiConfigured ? 'AI ✓' : 'MANUAL'}</Text>
        <View style={s.aiCopy}>
          <Text style={s.aiTitle}>SouthGa AI status</Text>
          <Text style={s.aiDetail}>{aiMessage}</Text>
        </View>
      </View>

      <View style={[s.builder, wide && s.builderWide]}>
        <View style={[s.previewPane, wide && s.previewPaneWide]}>
          <View style={s.canvasPreview}>
            <Text style={s.previewLabel}>LIVE CANVAS · 1080 × 1350</Text>
            <View style={s.canvasFrame}>
              {Platform.OS === 'web' && previewUrl ? (
                <Image source={{ uri: previewUrl }} style={s.previewImage} resizeMode="contain" />
              ) : Platform.OS === 'web' && !previewError ? (
                <View style={s.previewLoading}><ActivityIndicator color={palette.accent} /><Text style={s.help}>Rendering graphic…</Text></View>
              ) : (
                <View style={[s.poster, { backgroundColor: draft.artwork.background === 'paper' ? '#F0EAE0' : draft.artwork.background === 'night' ? '#090D13' : '#111A25', borderColor: primary }]}>
                  <View style={[s.posterStripe, { backgroundColor: primary }]} />
                  <View style={s.posterTopRow}><Text style={[s.posterBrand, { color: posterInk }]}>SOUTHGA<Text style={{ color: primary }}>+</Text></Text><Text style={[s.posterKicker, { color: accent }]}>{draft.artwork.kicker || 'SOUTHGA+ SPORTS'}</Text></View>
                  <Text style={[s.posterHeadline, { color: posterInk }]} numberOfLines={3}>{headlinePreview}</Text>
                  <View style={s.posterCrestRow}>
                    <View style={[s.posterCrest, { borderColor: safeColor(opponentSchool?.primary_color, accent) }]}><Text style={[s.posterCrestText, { color: safeColor(opponentSchool?.primary_color, accent) }]}>{(opponentSchool?.short_name || opponentSchool?.name || 'AWY').slice(0, 3).toUpperCase()}</Text></View>
                    <Text style={[s.posterVs, { color: accent }]}>{draft.category === 'championship' ? '★' : 'VS'}</Text>
                    <View style={[s.posterCrest, { borderColor: primary }]}><Text style={[s.posterCrestText, { color: primary }]}>{(homeSchool?.short_name || homeSchool?.name || 'HME').slice(0, 3).toUpperCase()}</Text></View>
                  </View>
                  <Text style={[s.posterSub, { color: accent }]}>{(selectedChampionship?.season_label || draft.artwork.subheadline || '').toUpperCase()}</Text>
                  {selectedAthlete ? <Text style={[s.posterAthlete, { color: posterInk }]}>{selectedAthlete.name.toUpperCase()}</Text> : null}
                  {selectedGame ? <Text style={[s.posterDate, { color: posterInk }]}>{formatDate(selectedGame.game_date)}</Text> : null}
                </View>
              )}
            </View>
            {previewError ? <Text style={s.help}>Canvas preview unavailable: {previewError} Native devices use the template proof above; use a browser for full PNG export.</Text> : null}
            <View style={s.previewFooter}>
              <Tag tone={currentDesign?.is_public ? 'success' : 'neutral'}>{currentDesign?.is_public ? 'PUBLISHED PUBLIC' : currentDesign?.status === 'approved' ? 'APPROVED · PRIVATE' : 'PRIVATE DRAFT'}</Tag>
              {currentDesign?.updated_at ? <Text style={s.help}>Saved {formatDate(currentDesign.updated_at)}</Text> : null}
            </View>
          </View>
          <View style={s.actionRow}>
            <ActionButton label={busy ? 'Working…' : 'Save draft'} compact onPress={() => void saveDraft()} disabled={busy} />
            <ActionButton label="Approve" variant="secondary" compact onPress={() => void approve()} disabled={busy} />
            <ActionButton label="Export PNG" variant="secondary" compact onPress={() => void exportPng()} disabled={busy} />
            <ActionButton label={draft.artwork.allowPublic ? 'Publish public' : 'Publish private'} compact onPress={publish} disabled={busy} />
            {currentDesign ? <ActionButton label="Duplicate" variant="quiet" compact onPress={() => void duplicateDesign()} disabled={busy} /> : null}
            {currentDesign ? <ActionButton label="Delete" variant="danger" compact onPress={() => removeDesign(currentDesign)} disabled={busy} /> : null}
          </View>
        </View>

        <View style={s.controlsPane}>
          <View style={s.settingsCard}>
            <SectionTitle title="Template & copy" />
            <Text style={s.fieldLabel}>GRAPHIC TYPE</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>
              {categories.map((item) => <CategoryChip key={item.id} label={item.label} active={draft.category === item.id} onPress={() => setDraft((current) => ({ ...current, category: item.id, collection: current.collection || item.label }))} />)}
            </ScrollView>
            <Field label="DESIGN TITLE" value={draft.title} onChangeText={(title) => setDraft((current) => ({ ...current, title }))} maxLength={100} />
            <Field label="COLLECTION" value={draft.collection} onChangeText={(collection) => setDraft((current) => ({ ...current, collection }))} placeholder="Friday lights, Playoffs, Class of 2027" maxLength={80} />
            <Field label="HEADLINE" value={draft.artwork.headline} onChangeText={(headline) => setArtwork({ headline })} maxLength={80} />
            <Field label="SUBHEADLINE" value={draft.artwork.subheadline} onChangeText={(subheadline) => setArtwork({ subheadline })} maxLength={100} />
            <Field label="KICKER" value={draft.artwork.kicker} onChangeText={(kicker) => setArtwork({ kicker })} maxLength={60} />
          </View>

          <View style={s.settingsCard}>
            <SectionTitle title="School & subject" />
            <Text style={s.fieldLabel}>PRIMARY SCHOOL</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>
              {schools.map((school) => <CategoryChip key={school.id} label={school.short_name || school.name} active={draft.artwork.schoolId === school.id} onPress={() => chooseSchool(school.id)} />)}
            </ScrollView>
            {(draft.category === 'game_day' || draft.category === 'final_score' || draft.category === 'matchup' || draft.category === 'schedule' || draft.category === 'championship') ? (
              <>
                <Text style={s.fieldLabel}>OPPONENT SCHOOL</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>
                  <CategoryChip label="None" active={!draft.artwork.opponentSchoolId} onPress={() => setArtwork({ opponentSchoolId: '' })} />
                  {schools.filter((school) => school.id !== draft.artwork.schoolId).map((school) => <CategoryChip key={school.id} label={school.short_name || school.name} active={draft.artwork.opponentSchoolId === school.id} onPress={() => setArtwork({ opponentSchoolId: school.id })} />)}
                </ScrollView>
              </>
            ) : null}
            {draft.category !== 'athlete' && games.length ? (
              <>
                <Text style={s.fieldLabel}>GAME</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>
                  <CategoryChip label="No game" active={!draft.artwork.gameId} onPress={() => chooseGame('')} />
                  {gamesForSport.map((game) => <CategoryChip key={game.id} label={`${game.away_team?.school?.short_name || game.away_team?.name || 'Away'} at ${game.home_team?.school?.short_name || game.home_team?.name || 'Home'}`} active={draft.artwork.gameId === game.id} onPress={() => chooseGame(game.id)} />)}
                </ScrollView>
              </>
            ) : null}
            {draft.category === 'athlete' ? (
              <>
                <Text style={s.fieldLabel}>ATHLETE</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>
                  <CategoryChip label="No athlete" active={!draft.artwork.athleteId} onPress={() => setArtwork({ athleteId: '' })} />
                  {athleteOptions.map((athlete) => <CategoryChip key={athlete.id} label={athlete.name} active={draft.artwork.athleteId === athlete.id} onPress={() => setArtwork({ athleteId: athlete.id, schoolId: athlete.school_id })} />)}
                </ScrollView>
                {!athleteOptions.length ? <Text style={s.help}>No approved athlete profiles are available for this school yet.</Text> : null}
              </>
            ) : null}
            {draft.category === 'championship' ? (
              <>
                <Text style={s.fieldLabel}>CHAMPIONSHIP</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>
                  <CategoryChip label="None" active={!draft.artwork.championshipId} onPress={() => setArtwork({ championshipId: '' })} />
                  {championships.map((item) => <CategoryChip key={item.id} label={`${item.season_label} · ${item.title}`} active={draft.artwork.championshipId === item.id} onPress={() => setArtwork({ championshipId: item.id, schoolId: item.school_id })} />)}
                </ScrollView>
                {!championships.length ? <Text style={s.help}>Published championship records will appear here.</Text> : null}
              </>
            ) : null}
            {selectedGame ? <Text style={s.help}>{selectedGame.sport?.name || 'Game'} · {formatDate(selectedGame.game_date)} · {selectedGame.venue || 'Venue TBD'}</Text> : null}
          </View>

          <View style={s.settingsCard}>
            <SectionTitle title="Visual system" />
            <Text style={s.fieldLabel}>BACKGROUND</Text>
            <View style={s.chipRow}>{backgrounds.map((item) => <CategoryChip key={item.id} label={item.label} active={draft.artwork.background === item.id} onPress={() => setArtwork({ background: item.id })} />)}</View>
            <Text style={s.fieldLabel}>TYPOGRAPHY</Text>
            <View style={s.chipRow}>{typographies.map((item) => <CategoryChip key={item.id} label={item.label} active={draft.artwork.typography === item.id} onPress={() => setArtwork({ typography: item.id })} />)}</View>
            <View style={s.colorFields}>
              <Field label="PRIMARY COLOR · #RRGGBB" value={draft.artwork.primaryColor} onChangeText={(primaryColor) => setArtwork({ primaryColor })} autoCapitalize="none" maxLength={7} />
              <Field label="ACCENT COLOR · #RRGGBB" value={draft.artwork.accentColor} onChangeText={(accentColor) => setArtwork({ accentColor })} autoCapitalize="none" maxLength={7} />
            </View>
            <Pressable accessibilityRole="switch" accessibilityState={{ checked: draft.artwork.allowPublic }} onPress={() => setArtwork({ allowPublic: !draft.artwork.allowPublic })} style={s.publicToggle}>
              <View style={[s.checkbox, draft.artwork.allowPublic && s.checkboxActive]}>{draft.artwork.allowPublic ? <Text style={s.checkboxTick}>✓</Text> : null}</View>
              <View style={s.flex}><Text style={s.publicTitle}>Allow public publishing</Text><Text style={s.help}>Off keeps every uploaded asset private. On adds an approved full-resolution PNG to the SouthGa+ public graphics library.</Text></View>
            </Pressable>
          </View>
        </View>
      </View>

      <View style={s.librarySection}>
        <SectionTitle title={`Saved designs · ${designs.length}`} />
        {designs.length ? <View style={s.libraryList}>{designs.map((design) => (
          <View key={design.id} style={[s.designRow, editingId === design.id && s.designRowActive]}>
            <View style={s.designInfo}>
              <Text style={s.designTitle}>{design.title}</Text>
              <Text style={s.designMeta}>{categories.find((item) => item.id === design.category)?.label || design.category} · {design.collection} · {design.status}</Text>
              <Text style={s.help}>{design.is_public ? 'Public' : 'Private'}{design.published_at ? ` · ${formatDate(design.published_at)}` : ''}</Text>
            </View>
            <View style={s.designActions}>
              <ActionButton label={editingId === design.id ? 'Editing' : 'Edit'} variant="secondary" compact onPress={() => selectDesign(design)} />
              <ActionButton label="Duplicate" variant="quiet" compact onPress={() => void duplicateDesign(design)} disabled={busy} />
              <ActionButton label="Delete" variant="danger" compact onPress={() => removeDesign(design)} disabled={busy} />
            </View>
          </View>
        ))}</View> : <EmptyState title="Your Hype Studio library is empty" detail="Create a design above, save it privately, and publish it when it is ready. Saved graphics stay owner-only until you enable public publishing." />}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { gap: 18 },
  flex: { flex: 1, minWidth: 0, gap: 4 },
  headingRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 12 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  refresh: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.surface },
  refreshText: { color: palette.text, fontSize: 22 },
  copy: { color: palette.silver, fontSize: 14, lineHeight: 21 },
  help: { color: palette.muted, fontSize: 12, lineHeight: 17 },
  message: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 14, backgroundColor: '#10291A' },
  messageText: { color: '#B9F2C9', fontSize: 13, lineHeight: 18, flex: 1 },
  dismiss: { color: '#B9F2C9', fontSize: 20 },
  errorBox: { padding: 14, borderRadius: 14, backgroundColor: palette.accentSoft },
  errorText: { color: '#FFC7C3', fontSize: 13, lineHeight: 18 },
  aiNote: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, backgroundColor: palette.surface },
  aiNoteConnected: {},
  aiMark: { color: palette.silver, fontSize: 11, fontWeight: '800', letterSpacing: 0.8, padding: 10, borderRadius: 12, overflow: 'hidden', backgroundColor: palette.surfaceRaised },
  aiMarkConnected: { color: palette.green, backgroundColor: '#10291A' },
  aiCopy: { flex: 1, minWidth: 190, gap: 2 },
  aiTitle: { color: palette.text, fontSize: 15, fontWeight: '700' },
  aiDetail: { color: palette.muted, fontSize: 12, lineHeight: 17 },
  builder: { gap: 16 },
  builderWide: { flexDirection: 'row', alignItems: 'flex-start' },
  previewPane: { gap: 12 },
  previewPaneWide: { width: '43%' },
  controlsPane: { flex: 1, minWidth: 0, gap: 14 },
  canvasPreview: { padding: 12, borderRadius: 20, backgroundColor: palette.surface, gap: 10 },
  previewLabel: { color: palette.muted, fontSize: 10, fontWeight: '800', letterSpacing: 1.1 },
  canvasFrame: { width: '100%', aspectRatio: 4 / 5, borderRadius: 16, overflow: 'hidden', backgroundColor: '#090D13', alignItems: 'center', justifyContent: 'center' },
  previewImage: { width: '100%', height: '100%' },
  previewLoading: { alignItems: 'center', gap: 8 },
  poster: { width: '100%', height: '100%', padding: 16, justifyContent: 'space-between', borderWidth: 2 },
  posterStripe: { position: 'absolute', top: 0, left: 0, right: 0, height: 10 },
  posterTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 8 },
  posterBrand: { fontSize: 13, fontWeight: '900', letterSpacing: 1 },
  posterKicker: { fontSize: 7, fontWeight: '800', letterSpacing: 0.8, flexShrink: 1 },
  posterHeadline: { fontSize: 34, lineHeight: 34, fontWeight: '900', textAlign: 'center' },
  posterCrestRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around' },
  posterCrest: { width: 58, height: 58, borderRadius: 29, borderWidth: 2, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF0D' },
  posterCrestText: { fontSize: 14, fontWeight: '900' },
  posterVs: { fontSize: 20, fontWeight: '900' },
  posterSub: { fontSize: 11, fontWeight: '900', letterSpacing: 1, textAlign: 'center' },
  posterAthlete: { fontSize: 17, fontWeight: '900', textAlign: 'center' },
  posterDate: { fontSize: 9, fontWeight: '700', textAlign: 'center', opacity: 0.8 },
  previewFooter: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  settingsCard: { backgroundColor: palette.surface, borderRadius: 20, padding: 16, gap: 12 },
  fieldLabel: { color: palette.muted, fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 42, paddingHorizontal: 14, borderRadius: 21, backgroundColor: palette.surfaceRaised, justifyContent: 'center' },
  chipActive: { backgroundColor: palette.text },
  chipText: { color: palette.silver, fontSize: 13, fontWeight: '700' },
  chipTextActive: { color: '#000000', fontWeight: '800' },
  colorFields: { gap: 12 },
  publicToggle: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.line },
  checkbox: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.surfaceRaised },
  checkboxActive: { backgroundColor: '#D70015' },
  checkboxTick: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  publicTitle: { color: palette.text, fontSize: 15, fontWeight: '700' },
  librarySection: { gap: 12, paddingTop: 6 },
  libraryList: { gap: 10 },
  designRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, backgroundColor: palette.surface, borderRadius: 18, padding: 14, borderWidth: 1, borderColor: 'transparent' },
  designRowActive: { borderColor: palette.accent },
  designInfo: { flex: 1, minWidth: 150, gap: 3 },
  designTitle: { color: palette.text, fontSize: 16, fontWeight: '700' },
  designMeta: { color: palette.muted, fontSize: 12, textTransform: 'capitalize' },
  designActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
