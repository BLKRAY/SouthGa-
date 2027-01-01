import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ActionButton, Field, palette, styles as ui, safeColor } from './components';
import type { School, Sport } from './types';

export function OnboardingScreen({
  schools,
  sports,
  followedSchoolIds,
  followedSportIds,
  saving,
  onToggleSchool,
  onToggleSport,
  onFinish,
  onSkip,
}: {
  schools: School[];
  sports: Sport[];
  followedSchoolIds: Set<string>;
  followedSportIds: Set<string>;
  saving: boolean;
  onToggleSchool: (school: School) => void;
  onToggleSport: (sport: Sport) => void;
  onFinish: () => void;
  onSkip: () => void;
}) {
  const [query, setQuery] = useState('');
  const filteredSchools = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    if (!term) return schools;
    return schools.filter((school) => [school.name, school.short_name, school.city, school.region]
      .some((value) => (value ?? '').toLocaleLowerCase().includes(term)));
  }, [schools, query]);
  const selectedCount = followedSchoolIds.size;

  return (
    <View style={onboardingStyles.root}>
      <View pointerEvents="none" style={onboardingStyles.auraOne} />
      <View pointerEvents="none" style={onboardingStyles.auraTwo} />
      <View style={onboardingStyles.headerBlock}>
        <Text style={ui.eyebrow}>WELCOME TO SOUTHGA+</Text>
        <Text style={ui.screenTitle}>Pick your home side</Text>
        <Text style={ui.screenSubtitle}>
          Follow your schools and sports to build a personal feed of schedules, scores, and stories. You can change this anytime in the directory.
        </Text>
      </View>
      <Field label="SEARCH SCHOOLS" value={query} onChangeText={setQuery} placeholder="School name, city, or region" autoCapitalize="none" />
      <View style={onboardingStyles.schoolGrid}>
        {filteredSchools.slice(0, 24).map((school) => {
          const selected = followedSchoolIds.has(school.id);
          const color = safeColor(school.primary_color, palette.accent);
          return (
            <Pressable
              key={school.id}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => onToggleSchool(school)}
              style={[onboardingStyles.schoolCard, selected && { borderColor: color, backgroundColor: `${color}14` }]}
            >
              <View style={[onboardingStyles.schoolMark, { backgroundColor: `${color}26`, borderColor: `${color}CC` }]}>
                <Text style={[onboardingStyles.schoolMarkText, { color }]}>
                  {(school.short_name || school.name).split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}
                </Text>
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={onboardingStyles.schoolName}>{school.short_name || school.name}</Text>
                <Text numberOfLines={1} style={onboardingStyles.schoolCity}>{school.city ?? school.region ?? 'Southeast Georgia'}</Text>
              </View>
              <View style={[onboardingStyles.check, selected && onboardingStyles.checkSelected]}>
                <Text style={onboardingStyles.checkText}>{selected ? '✓' : '+'}</Text>
              </View>
            </Pressable>
          );
        })}
        {!filteredSchools.length ? <Text style={onboardingStyles.emptyText}>No schools matched that search.</Text> : null}
      </View>
      <Text style={onboardingStyles.sportLabel}>FAVORITE SPORTS</Text>
      <View style={onboardingStyles.sportRow}>
        {sports.map((sport) => {
          const selected = followedSportIds.has(sport.id);
          return (
            <Pressable
              key={sport.id}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => onToggleSport(sport)}
              style={[onboardingStyles.sportChip, selected && onboardingStyles.sportChipSelected]}
            >
              <Text style={[onboardingStyles.sportChipText, selected && onboardingStyles.sportChipTextSelected]}>{sport.name}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={onboardingStyles.footerRow}>
        <Pressable accessibilityRole="button" onPress={onSkip} hitSlop={8}>
          <Text style={onboardingStyles.skipText}>Skip for now</Text>
        </Pressable>
        <ActionButton label={saving ? 'Saving follows…' : `Continue${selectedCount ? ` · ${selectedCount} followed` : ''}`} onPress={onFinish} disabled={saving} />
      </View>
    </View>
  );
}

const onboardingStyles = StyleSheet.create({
  root: { flexGrow: 1, backgroundColor: palette.background, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 32 },
  auraOne: { display: 'none' },
  auraTwo: { display: 'none' },
  headerBlock: { gap: 2, marginBottom: 16 },
  schoolGrid: { gap: 8, marginTop: 12 },
  schoolCard: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 68, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: 'transparent', backgroundColor: palette.surface },
  schoolMark: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  schoolMarkText: { fontSize: 15, fontWeight: '700' },
  schoolName: { color: palette.text, fontSize: 17, fontWeight: '600' },
  schoolCity: { color: palette.muted, fontSize: 13, marginTop: 1 },
  check: { width: 28, height: 28, borderRadius: 14, backgroundColor: palette.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  checkSelected: { backgroundColor: '#D70015' },
  checkText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  emptyText: { color: palette.muted, fontSize: 15, textAlign: 'center', paddingVertical: 20 },
  sportLabel: { color: palette.text, fontSize: 20, fontWeight: '700', marginTop: 24, marginBottom: 12 },
  sportRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  sportChip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 22, backgroundColor: palette.surface },
  sportChipSelected: { backgroundColor: palette.text },
  sportChipText: { color: palette.silver, fontSize: 15, fontWeight: '600' },
  sportChipTextSelected: { color: '#000000' },
  footerRow: { gap: 16, alignItems: 'stretch', flexDirection: 'column-reverse', marginTop: 24 },
  skipText: { color: palette.muted, fontSize: 15, fontWeight: '600', textAlign: 'center', paddingVertical: 8 },
});
