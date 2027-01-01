import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { EmptyState, LoadingState, ScrollPage, palette, styles as ui } from './components';
import { supabase } from './lib/supabase';
import { logSearch, universalSearch } from './lib/extra-data';
import type { UniversalResult } from './lib/extra-data';

const KIND_LABELS: Record<UniversalResult['kind'], string> = {
  school: 'SCHOOLS & PROGRAMS',
  team: 'TEAMS',
  sport: 'SPORTS',
  athlete: 'ATHLETES',
  article: 'STORIES',
  video: 'WATCH',
};

const KIND_ORDER: UniversalResult['kind'][] = ['school', 'team', 'sport', 'athlete', 'article', 'video'];

export function UniversalSearchScreen({
  onBack,
  onArticle,
  onVideo,
  onAthlete,
  onSchool,
  onTeam,
  onSport,
}: {
  onBack: () => void;
  onArticle: (slug: string) => void;
  onVideo: (slug: string) => void;
  onAthlete: (athleteId: string) => void;
  onSchool: (schoolId: string) => void;
  onTeam: (teamId: string) => void;
  onSport: () => void;
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<UniversalResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) {
      setResults([]);
      setLoading(false);
      setError('');
      return;
    }
    if (!supabase) {
      setError('Supabase connection required for search.');
      return;
    }
    const client = supabase;
    setLoading(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      void universalSearch(client, term)
        .then((rows) => {
          setResults(rows);
          setError('');
          void logSearch(client, term);
        })
        .catch((caught) => setError(caught instanceof Error ? caught.message : 'Search could not be completed.'))
        .finally(() => setLoading(false));
    }, 250);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [query]);

  const open = (result: UniversalResult) => {
    switch (result.kind) {
      case 'article': if (result.slug) onArticle(result.slug); break;
      case 'video': if (result.slug) onVideo(result.slug); break;
      case 'athlete': onAthlete(result.id); break;
      case 'school': if (result.schoolId) onSchool(result.schoolId); break;
      case 'team': onTeam(result.id); break;
      case 'sport': onSport(); break;
    }
  };

  return (
    <ScrollPage>
      <Pressable accessibilityRole="button" onPress={onBack} style={searchStyles.backLink}>
        <Text style={searchStyles.backText}>‹  BACK</Text>
      </Pressable>
      <Text style={ui.eyebrow}>SEARCH SOUTHGA+</Text>
      <Text style={ui.screenTitle}>Find anything in the region</Text>
      <Text style={ui.screenSubtitle}>Schools, teams, sports, athletes, stories, and Watch — one search across everything.</Text>
      <View style={searchStyles.fieldWrap}>
        <TextInput
          accessibilityLabel="Search SouthGa+"
          value={query}
          onChangeText={setQuery}
          placeholder="Try a school, player, or story…"
          placeholderTextColor="#59687D"
          autoCorrect={false}
          autoCapitalize="none"
          style={searchStyles.input}
        />
        {query ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setQuery('')} hitSlop={8} style={searchStyles.clear}>
            <Text style={searchStyles.clearText}>×</Text>
          </Pressable>
        ) : null}
      </View>
      {error ? <Text style={searchStyles.error}>{error}</Text> : null}
      {loading ? <LoadingState label="Searching the region…" /> : query.trim().length >= 2 && !results.length ? (
        <EmptyState
          title="Nothing matched that search"
          detail="Try a school name, a player, a sport, or part of a story headline."
        />
      ) : (
        KIND_ORDER.map((kind) => {
          const group = results.filter((row) => row.kind === kind);
          if (!group.length) return null;
          return (
            <View key={kind}>
              <Text style={searchStyles.groupLabel}>{KIND_LABELS[kind]}</Text>
              <View style={searchStyles.groupCard}>
                {group.map((result) => (
                  <Pressable
                    key={`${result.kind}-${result.id}`}
                    accessibilityRole="button"
                    onPress={() => open(result)}
                    style={({ pressed }) => [searchStyles.resultRow, pressed && { opacity: 0.75 }]}
                  >
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <Text numberOfLines={1} style={searchStyles.resultTitle}>{result.title}</Text>
                      <Text numberOfLines={1} style={searchStyles.resultSubtitle}>{result.subtitle}</Text>
                    </View>
                    <Text style={searchStyles.resultArrow}>→</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          );
        })
      )}
      {query.trim().length < 2 ? (
        <Text style={searchStyles.hint}>Start typing — results appear as you type.</Text>
      ) : null}
    </ScrollPage>
  );
}

const searchStyles = StyleSheet.create({
  backLink: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  backText: { color: palette.accentHot, fontSize: 15, fontWeight: '600' },
  fieldWrap: { flexDirection: 'row', alignItems: 'center' },
  input: { flex: 1, minHeight: 52, backgroundColor: palette.surface, borderRadius: 14, color: palette.text, paddingLeft: 16, paddingRight: 56, paddingVertical: 14, fontSize: 17 },
  clear: { position: 'absolute', right: 4, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  clearText: { color: palette.muted, fontSize: 24 },
  error: { color: palette.accentHot, fontSize: 13, lineHeight: 18 },
  groupLabel: { color: palette.text, fontSize: 20, fontWeight: '700', marginBottom: 8 },
  groupCard: { backgroundColor: palette.surface, borderRadius: 20, overflow: 'hidden' },
  resultRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#48484A' },
  resultTitle: { color: palette.text, fontSize: 17, fontWeight: '600' },
  resultSubtitle: { color: palette.muted, fontSize: 13 },
  resultArrow: { color: palette.muted, fontSize: 17 },
  hint: { color: palette.muted, fontSize: 13, textAlign: 'center' },
});
