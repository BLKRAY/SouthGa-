import React, { useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, Share, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { User } from '@supabase/supabase-js';
import { ActionButton, EmptyState, Field, SectionTitle, Tag, safeColor, palette, styles as ui, teamTitle } from './components';
import { editorialSlug, saveAthlete, saveAthleteStat, saveEditorialRanking, saveTeamStanding } from './lib/data';
import type { AthleticsData, CoreData } from './lib/data';
import { supabase } from './lib/supabase';
import type { Athlete, AthleteLevel, AthleteStat, TeamStanding } from './types';

const staffRoles = ['owner', 'admin', 'editor'];
const levelOptions: AthleteLevel[] = ['varsity', 'junior_varsity', 'middle_school', 'other'];
const cssLevel = (level: string) => level.replaceAll('_', ' ');
const httpsImage = (url: string | null | undefined) => Boolean(url && /^https:\/\//i.test(url));

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: active }} onPress={onPress} style={[s.chip, active && s.chipActive]}>
      <Text style={[s.chipText, active && s.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

function BackLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={s.backLink}>
      <Text style={s.backText}>‹  {label}</Text>
    </Pressable>
  );
}

function Feedback({ message }: { message: string }) {
  if (!message) return null;
  return <Text accessibilityRole="alert" style={s.feedback}>{message}</Text>;
}

function Toggle({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return <Chip label={active ? `${label} ✓` : label} active={active} onPress={onPress} />;
}

function initials(value: string) {
  return value.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
}

function AthleteForm({ core, onCancel, onSaved }: { core: CoreData; onCancel: () => void; onSaved: () => void }) {
  const [name, setName] = useState('');
  const [schoolId, setSchoolId] = useState(core.schools[0]?.id ?? '');
  const [sportId, setSportId] = useState(core.sports[0]?.id ?? '');
  const [teamId, setTeamId] = useState('');
  const [position, setPosition] = useState('');
  const [jersey, setJersey] = useState('');
  const [classYear, setClassYear] = useState('');
  const [bio, setBio] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [approved, setApproved] = useState(true);
  const [published, setPublished] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const teams = core.teams.filter((team) => team.school_id === schoolId && team.sport_id === sportId);

  const submit = async () => {
    if (!supabase) { setMessage('Supabase is not configured.'); return; }
    if (name.trim().length < 2) { setMessage('Add the athlete name.'); return; }
    if (!schoolId) { setMessage('Choose a school.'); return; }
    if (photoUrl.trim() && !/^https:\/\//i.test(photoUrl.trim())) { setMessage('Photo URLs must use HTTPS.'); return; }
    setBusy(true); setMessage('');
    try {
      await saveAthlete(supabase, {
        school_id: schoolId,
        sport_id: sportId || null,
        team_id: teamId || null,
        name: name.trim(),
        slug: editorialSlug(name),
        jersey_number: jersey.trim() || null,
        position: position.trim() || null,
        class_year: classYear.trim() || null,
        photo_url: photoUrl.trim() || null,
        photo_approved: approved,
        bio: bio.trim() || null,
        awards: [],
        school_approved: approved,
        published,
      });
      onSaved();
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : 'The athlete profile could not be saved.');
    } finally { setBusy(false); }
  };

  return (
    <View style={s.formCard}>
      <View style={s.sectionHeader}><View style={s.flex}><Text style={s.cardTitle}>Add approved athlete</Text><Text style={s.copy}>Only school-approved, published profiles appear publicly. Never add private student contact data.</Text></View><ActionButton label="Cancel" variant="quiet" compact onPress={onCancel} /></View>
      <Feedback message={message} />
      <Field label="ATHLETE NAME" value={name} onChangeText={setName} maxLength={100} />
      <Text style={s.fieldLabel}>SCHOOL</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>{core.schools.map((school) => <Chip key={school.id} label={school.short_name || school.name} active={schoolId === school.id} onPress={() => { setSchoolId(school.id); setTeamId(''); }} />)}</ScrollView>
      <Text style={s.fieldLabel}>SPORT</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>{core.sports.map((sport) => <Chip key={sport.id} label={sport.name} active={sportId === sport.id} onPress={() => { setSportId(sport.id); setTeamId(''); }} />)}</ScrollView>
      {teams.length ? <><Text style={s.fieldLabel}>TEAM</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}><Chip label="No team" active={!teamId} onPress={() => setTeamId('')} />{teams.map((team) => <Chip key={team.id} label={teamTitle(team)} active={teamId === team.id} onPress={() => setTeamId(team.id)} />)}</ScrollView></> : null}
      <Field label="POSITION" value={position} onChangeText={setPosition} maxLength={50} />
      <Field label="JERSEY NUMBER" value={jersey} onChangeText={setJersey} maxLength={5} />
      <Field label="CLASS YEAR" value={classYear} onChangeText={setClassYear} placeholder="Senior" maxLength={30} />
      <Field label="BIO" value={bio} onChangeText={setBio} multiline maxLength={1500} />
      <Field label="APPROVED PHOTO URL · HTTPS" value={photoUrl} onChangeText={setPhotoUrl} placeholder="https://…" autoCapitalize="none" maxLength={2000} />
      <View style={s.chipRow}><Toggle label="SCHOOL APPROVED" active={approved} onPress={() => setApproved((value) => !value)} /><Toggle label="PUBLISHED" active={published} onPress={() => setPublished((value) => !value)} /></View>
      <ActionButton label={busy ? 'Saving…' : 'Save athlete'} onPress={() => void submit()} disabled={busy} />
    </View>
  );
}

function StatForm({ athlete, core, onCancel, onSaved }: { athlete: Athlete; core: CoreData; onCancel: () => void; onSaved: () => void }) {
  const [seasonId, setSeasonId] = useState(core.seasons.find((season) => season.is_current)?.id ?? core.seasons[0]?.id ?? '');
  const [statName, setStatName] = useState('');
  const [value, setValue] = useState('');
  const [unit, setUnit] = useState('');
  const [source, setSource] = useState('');
  const [verified, setVerified] = useState(true);
  const [published, setPublished] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const submit = async () => {
    if (!supabase) return;
    if (statName.trim().length < 2) { setMessage('Add a stat name.'); return; }
    const parsed = Number(value);
    if (!value.trim() || !Number.isFinite(parsed)) { setMessage('Enter a numeric stat value.'); return; }
    if (source.trim().length < 2) { setMessage('Add the verified stat source.'); return; }
    setBusy(true); setMessage('');
    try {
      await saveAthleteStat(supabase, {
        athlete_id: athlete.id,
        season_id: seasonId || null,
        stat_name: statName.trim(),
        stat_value: parsed,
        unit: unit.trim() || null,
        source: source.trim(),
        verified,
        published,
      });
      onSaved();
    } catch (caught) { setMessage(caught instanceof Error ? caught.message : 'The statistic could not be saved.'); }
    finally { setBusy(false); }
  };

  return (
    <View style={s.formCard}>
      <View style={s.sectionHeader}><View style={s.flex}><Text style={s.cardTitle}>Add verified statistic</Text><Text style={s.copy}>Public athlete pages show verified, published statistics only.</Text></View><ActionButton label="Cancel" variant="quiet" compact onPress={onCancel} /></View>
      <Feedback message={message} />
      {core.seasons.length ? <><Text style={s.fieldLabel}>SEASON</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>{core.seasons.map((season) => <Chip key={season.id} label={season.name} active={seasonId === season.id} onPress={() => setSeasonId(season.id)} />)}</ScrollView></> : null}
      <Field label="STAT NAME" value={statName} onChangeText={setStatName} placeholder="Passing yards" maxLength={80} />
      <Field label="VALUE" value={value} onChangeText={setValue} keyboardType="decimal-pad" maxLength={14} />
      <Field label="UNIT" value={unit} onChangeText={setUnit} placeholder="yds, ppg, seconds" maxLength={20} />
      <Field label="SOURCE" value={source} onChangeText={setSource} placeholder="Official season totals" maxLength={140} />
      <View style={s.chipRow}><Toggle label="VERIFIED" active={verified} onPress={() => setVerified((value) => !value)} /><Toggle label="PUBLISHED" active={published} onPress={() => setPublished((value) => !value)} /></View>
      <ActionButton label={busy ? 'Saving…' : 'Save statistic'} onPress={() => void submit()} disabled={busy} />
    </View>
  );
}

function StandingForm({ core, onCancel, onSaved }: { core: CoreData; onCancel: () => void; onSaved: () => void }) {
  const [teamId, setTeamId] = useState(core.teams[0]?.id ?? '');
  const [seasonId, setSeasonId] = useState(core.seasons.find((season) => season.is_current)?.id ?? core.seasons[0]?.id ?? '');
  const [wins, setWins] = useState(''); const [losses, setLosses] = useState(''); const [ties, setTies] = useState('');
  const [districtWins, setDistrictWins] = useState(''); const [districtLosses, setDistrictLosses] = useState('');
  const [pointsFor, setPointsFor] = useState(''); const [pointsAgainst, setPointsAgainst] = useState('');
  const [source, setSource] = useState(''); const [verified, setVerified] = useState(true); const [published, setPublished] = useState(true);
  const [busy, setBusy] = useState(false); const [message, setMessage] = useState('');
  const num = (value: string) => { const parsed = Number(value || 0); return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : null; };

  const submit = async () => {
    if (!supabase) return;
    if (!teamId || !seasonId) { setMessage('Choose a team and season.'); return; }
    if (source.trim().length < 2) { setMessage('Add the standings source.'); return; }
    const values = [num(wins), num(losses), num(ties), num(districtWins), num(districtLosses), num(pointsFor), num(pointsAgainst)];
    if (values.some((value) => value === null)) { setMessage('Standing values must be non-negative whole numbers.'); return; }
    setBusy(true); setMessage('');
    try {
      await saveTeamStanding(supabase, {
        team_id: teamId, season_id: seasonId,
        wins: values[0]!, losses: values[1]!, ties: values[2]!,
        district_wins: values[3]!, district_losses: values[4]!,
        points_for: values[5]!, points_against: values[6]!,
        verified, published, source_label: source.trim(),
      });
      onSaved();
    } catch (caught) { setMessage(caught instanceof Error ? caught.message : 'The standing could not be saved.'); }
    finally { setBusy(false); }
  };

  return (
    <View style={s.formCard}>
      <View style={s.sectionHeader}><View style={s.flex}><Text style={s.cardTitle}>Update team standing</Text><Text style={s.copy}>Saving the same team and season updates its existing standing record.</Text></View><ActionButton label="Cancel" variant="quiet" compact onPress={onCancel} /></View>
      <Feedback message={message} />
      <Text style={s.fieldLabel}>TEAM</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>{core.teams.map((team) => <Chip key={team.id} label={teamTitle(team)} active={teamId === team.id} onPress={() => setTeamId(team.id)} />)}</ScrollView>
      <Text style={s.fieldLabel}>SEASON</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>{core.seasons.map((season) => <Chip key={season.id} label={season.name} active={seasonId === season.id} onPress={() => setSeasonId(season.id)} />)}</ScrollView>
      <View style={s.formPair}><Field label="WINS" value={wins} onChangeText={setWins} keyboardType="numeric" /><Field label="LOSSES" value={losses} onChangeText={setLosses} keyboardType="numeric" /><Field label="TIES" value={ties} onChangeText={setTies} keyboardType="numeric" /></View>
      <View style={s.formPair}><Field label="DISTRICT WINS" value={districtWins} onChangeText={setDistrictWins} keyboardType="numeric" /><Field label="DISTRICT LOSSES" value={districtLosses} onChangeText={setDistrictLosses} keyboardType="numeric" /></View>
      <View style={s.formPair}><Field label="POINTS FOR" value={pointsFor} onChangeText={setPointsFor} keyboardType="numeric" /><Field label="POINTS AGAINST" value={pointsAgainst} onChangeText={setPointsAgainst} keyboardType="numeric" /></View>
      <Field label="SOURCE" value={source} onChangeText={setSource} placeholder="Official region standings" maxLength={140} />
      <View style={s.chipRow}><Toggle label="VERIFIED" active={verified} onPress={() => setVerified((value) => !value)} /><Toggle label="PUBLISHED" active={published} onPress={() => setPublished((value) => !value)} /></View>
      <ActionButton label={busy ? 'Saving…' : 'Save standing'} onPress={() => void submit()} disabled={busy} />
    </View>
  );
}

function RankingForm({ core, athletics, user, onCancel, onSaved }: { core: CoreData; athletics: AthleticsData; user: User | null; onCancel: () => void; onSaved: () => void }) {
  const [type, setType] = useState<'teams' | 'athletes'>('teams');
  const [sportId, setSportId] = useState(core.sports[0]?.id ?? '');
  const [seasonId, setSeasonId] = useState(core.seasons.find((season) => season.is_current)?.id ?? core.seasons[0]?.id ?? '');
  const [targetId, setTargetId] = useState('');
  const [rank, setRank] = useState('');
  const [level, setLevel] = useState<AthleteLevel>('varsity');
  const [rationale, setRationale] = useState('');
  const [published, setPublished] = useState(true);
  const [busy, setBusy] = useState(false); const [message, setMessage] = useState('');
  const teamChoices = core.teams.filter((team) => team.sport_id === sportId && team.season_id === seasonId);
  const athleteChoices = athletics.athletes.filter((athlete) => !sportId || athlete.sport_id === sportId);

  const submit = async () => {
    if (!supabase || !user) return;
    if (!sportId || !seasonId) { setMessage('Choose a sport and season.'); return; }
    if (!targetId) { setMessage(`Choose a ${type === 'teams' ? 'team' : 'athlete'}.`); return; }
    const position = Number(rank);
    if (!rank.trim() || !Number.isInteger(position) || position < 1) { setMessage('Ranking position must be a positive whole number.'); return; }
    setBusy(true); setMessage('');
    try {
      await saveEditorialRanking(supabase, {
        sport_id: sportId, season_id: seasonId, level,
        ranking_type: type, rank_position: position,
        athlete_id: type === 'athletes' ? targetId : null,
        team_id: type === 'teams' ? targetId : null,
        rationale: rationale.trim() || null, published,
      }, user.id);
      onSaved();
    } catch (caught) { setMessage(caught instanceof Error ? caught.message : 'The ranking could not be saved.'); }
    finally { setBusy(false); }
  };

  return (
    <View style={s.formCard}>
      <View style={s.sectionHeader}><View style={s.flex}><Text style={s.cardTitle}>Publish an editorial ranking</Text><Text style={s.copy}>Editorial rankings are clearly separated from verified statistics.</Text></View><ActionButton label="Cancel" variant="quiet" compact onPress={onCancel} /></View>
      <Feedback message={message} />
      <View style={s.chipRow}><Chip label="TEAMS" active={type === 'teams'} onPress={() => { setType('teams'); setTargetId(''); }} /><Chip label="ATHLETES" active={type === 'athletes'} onPress={() => { setType('athletes'); setTargetId(''); }} /></View>
      <Text style={s.fieldLabel}>SPORT</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>{core.sports.map((sport) => <Chip key={sport.id} label={sport.name} active={sportId === sport.id} onPress={() => { setSportId(sport.id); setTargetId(''); }} />)}</ScrollView>
      <Text style={s.fieldLabel}>SEASON</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>{core.seasons.map((season) => <Chip key={season.id} label={season.name} active={seasonId === season.id} onPress={() => { setSeasonId(season.id); setTargetId(''); }} />)}</ScrollView>
      <Text style={s.fieldLabel}>{type === 'teams' ? 'TEAM' : 'ATHLETE'}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>
        {(type === 'teams' ? teamChoices.map((team) => ({ id: team.id, label: teamTitle(team) })) : athleteChoices.map((athlete) => ({ id: athlete.id, label: athlete.name }))).map((item) => <Chip key={item.id} label={item.label} active={targetId === item.id} onPress={() => setTargetId(item.id)} />)}
      </ScrollView>
      {!teamChoices.length && type === 'teams' ? <Text style={s.meta}>No teams exist for this sport and season yet. Add a team in the Owner Control Center first.</Text> : null}
      <Field label="RANK POSITION" value={rank} onChangeText={setRank} keyboardType="numeric" maxLength={4} />
      <Text style={s.fieldLabel}>LEVEL</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>{levelOptions.map((item) => <Chip key={item} label={cssLevel(item).toUpperCase()} active={level === item} onPress={() => setLevel(item)} />)}</ScrollView>
      <Field label="EDITORIAL RATIONALE" value={rationale} onChangeText={setRationale} multiline maxLength={600} />
      <Toggle label="PUBLISHED" active={published} onPress={() => setPublished((value) => !value)} />
      <ActionButton label={busy ? 'Saving…' : 'Save ranking'} onPress={() => void submit()} disabled={busy} />
    </View>
  );
}

export function AthleticsScreen({ athletics, core, user, role, initialSection, initialRecordId, onBack, onGame, onChanged }: {
  athletics: AthleticsData;
  core: CoreData;
  user: User | null;
  role?: string | null;
  initialSection?: 'athletes' | 'standings' | 'rankings' | 'records';
  initialRecordId?: string;
  onBack: () => void;
  onGame: (gameId: string) => void;
  onChanged: () => void;
}) {
  const canManage = staffRoles.includes(role ?? '');
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const [section, setSection] = useState<'athletes' | 'standings' | 'rankings' | 'records'>(initialSection ?? 'athletes');
  const [query, setQuery] = useState('');
  const [selectedAthleteId, setSelectedAthleteId] = useState(initialRecordId ?? '');
  const [selectedSeasonId, setSelectedSeasonId] = useState('all');
  const [showAthleteForm, setShowAthleteForm] = useState(false);
  const [showStatForm, setShowStatForm] = useState(false);
  const [showStandingForm, setShowStandingForm] = useState(false);
  const [showRankingForm, setShowRankingForm] = useState(false);
  const [message, setMessage] = useState('');

  React.useEffect(() => {
    if (initialSection) setSection(initialSection);
    if (initialRecordId) setSelectedAthleteId(initialRecordId);
  }, [initialSection, initialRecordId]);

  const schoolById = useMemo(() => new Map(core.schools.map((school) => [school.id, school])), [core.schools]);
  const sportById = useMemo(() => new Map(core.sports.map((sport) => [sport.id, sport])), [core.sports]);
  const teamById = useMemo(() => new Map(core.teams.map((team) => [team.id, team])), [core.teams]);
  const seasonById = useMemo(() => new Map(core.seasons.map((season) => [season.id, season])), [core.seasons]);

  const filteredAthletes = useMemo(() => athletics.athletes.filter((athlete) => {
    const term = query.trim().toLocaleLowerCase();
    if (!term) return true;
    return [athlete.name, athlete.position, athlete.class_year, schoolById.get(athlete.school_id)?.name, schoolById.get(athlete.school_id)?.short_name]
      .some((value) => (value ?? '').toLocaleLowerCase().includes(term));
  }), [athletics.athletes, query, schoolById]);
  const selectedAthlete = athletics.athletes.find((athlete) => athlete.id === selectedAthleteId) ?? filteredAthletes[0];
  const selectedStats = selectedAthlete ? athletics.stats.filter((stat) => stat.athlete_id === selectedAthlete.id) : [];
  const maxByStat = useMemo(() => {
    const values = new Map<string, number>();
    athletics.stats.forEach((stat) => values.set(stat.stat_name, Math.max(values.get(stat.stat_name) ?? 0, Math.abs(stat.stat_value))));
    return values;
  }, [athletics.stats]);

  const standings = useMemo(() => athletics.standings
    .filter((row) => selectedSeasonId === 'all' || row.season_id === selectedSeasonId)
    .filter((row) => {
      const term = query.trim().toLocaleLowerCase();
      if (!term) return true;
      const team = teamById.get(row.team_id);
      return [team?.name, schoolById.get(team?.school_id ?? '')?.name, schoolById.get(team?.school_id ?? '')?.short_name, sportById.get(team?.sport_id ?? '')?.name]
        .some((value) => (value ?? '').toLocaleLowerCase().includes(term));
    })
    .sort((left, right) => right.wins - left.wins || left.losses - right.losses),
  [athletics.standings, query, schoolById, selectedSeasonId, sportById, teamById]);

  const rankings = useMemo(() => athletics.rankings
    .filter((row) => selectedSeasonId === 'all' || row.season_id === selectedSeasonId)
    .filter((row) => {
      const term = query.trim().toLocaleLowerCase();
      if (!term) return true;
      const athlete = athletics.athletes.find((item) => item.id === row.athlete_id);
      const team = teamById.get(row.team_id ?? '');
      return [athlete?.name, team?.name, sportById.get(row.sport_id)?.name, row.rationale]
        .some((value) => (value ?? '').toLocaleLowerCase().includes(term));
    })
    .sort((left, right) => left.rank_position - right.rank_position),
  [athletics.athletes, athletics.rankings, query, selectedSeasonId, sportById, teamById]);

  const finalGames = useMemo(() => core.games.filter((game) => game.status === 'final' && game.home_score !== null && game.away_score !== null), [core.games]);
  const scoreRecords = useMemo(() => ({
    highest: [...finalGames].sort((a, b) => ((b.home_score ?? 0) + (b.away_score ?? 0)) - ((a.home_score ?? 0) + (a.away_score ?? 0))).slice(0, 5),
    margins: [...finalGames].sort((a, b) => Math.abs((b.home_score ?? 0) - (b.away_score ?? 0)) - Math.abs((a.home_score ?? 0) - (a.away_score ?? 0))).slice(0, 5),
  }), [finalGames]);
  const statLeaders = useMemo(() => {
    const groups = new Map<string, AthleteStat[]>();
    athletics.stats.forEach((stat) => {
      const list = groups.get(stat.stat_name) ?? [];
      list.push(stat);
      groups.set(stat.stat_name, list);
    });
    return [...groups.entries()].map(([name, rows]) => ({ name, rows: rows.sort((a, b) => b.stat_value - a.stat_value).slice(0, 5) })).sort((a, b) => a.name.localeCompare(b.name));
  }, [athletics.stats]);

  const afterChange = (text: string) => { setShowAthleteForm(false); setShowStatForm(false); setShowStandingForm(false); setShowRankingForm(false); setMessage(text); onChanged(); };
  const teamRankings = rankings.filter((row) => row.ranking_type === 'teams');
  const athleteRankings = rankings.filter((row) => row.ranking_type === 'athletes');
  const renderRanking = (row: AthleticsData['rankings'][number]) => {
    const athlete = athletics.athletes.find((item) => item.id === row.athlete_id);
    const team = teamById.get(row.team_id ?? '');
    const label = athlete?.name || (team ? teamTitle(team) : 'Unlisted entrant');
    const meta = [sportById.get(row.sport_id)?.name, seasonById.get(row.season_id)?.name, cssLevel(row.level)].filter(Boolean).join(' · ');
    return (
      <View key={row.id} style={s.rankingCard}>
        <View style={s.rankBadge}><Text style={s.rankNumber}>{row.rank_position}</Text></View>
        <View style={s.flex}>
          <Text style={s.cardTitle}>{label}</Text>
          <Text style={s.meta}>{meta}</Text>
          {row.rationale ? <Text style={s.copy}>{row.rationale}</Text> : null}
          <View style={s.chipRow}><Tag>EDITORIAL RANKING</Tag><Tag>NOT A VERIFIED STAT</Tag></View>
        </View>
      </View>
    );
  };
  const shareAthlete = async (athlete: Athlete) => {
    const school = schoolById.get(athlete.school_id);
    try {
      await Share.share({ message: `${athlete.name} · ${athlete.position || 'Athlete'} · ${school?.name || 'Southeast Georgia'} — on SouthGa+` });
    } catch { /* The share sheet can be dismissed. */ }
  };

  return (
    <ScrollView contentContainerStyle={s.page} showsVerticalScrollIndicator={false}>
      <BackLink label="BACK TO SCHOOLS" onPress={onBack} />
      <View style={s.headingRow}>
        <View style={s.flex}>
          <Text style={ui.eyebrow}>SOUTHGA+ ATHLETICS</Text>
          <Text style={ui.screenTitle}>Athletes, standings & records</Text>
          <Text style={s.subtitle}>Verified statistics, published athlete profiles, editorial rankings, and the region's record book in one place.</Text>
        </View>
        {canManage ? <ActionButton label={section === 'athletes' ? 'Add athlete' : section === 'standings' ? 'Update standing' : section === 'rankings' ? 'Add ranking' : 'Add athlete'} compact onPress={() => { if (section === 'athletes' || section === 'records') setShowAthleteForm(true); else if (section === 'standings') setShowStandingForm(true); else setShowRankingForm(true); }} /> : null}
      </View>
      <View style={s.tabs}>
        {([['athletes', 'Athletes'], ['standings', 'Standings'], ['rankings', 'Rankings'], ['records', 'Record book']] as const).map(([id, label]) => <Chip key={id} label={label} active={section === id} onPress={() => { setSection(id); setMessage(''); }} />)}
      </View>
      <Feedback message={message} />
      <Field label="SEARCH ATHLETICS" value={query} onChangeText={setQuery} placeholder="Athlete, school, team, or sport" autoCapitalize="none" />
      {section !== 'athletes' && section !== 'records' ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>
          <Chip label="All seasons" active={selectedSeasonId === 'all'} onPress={() => setSelectedSeasonId('all')} />
          {core.seasons.map((season) => <Chip key={season.id} label={season.name} active={selectedSeasonId === season.id} onPress={() => setSelectedSeasonId(season.id)} />)}
        </ScrollView>
      ) : null}

      {showAthleteForm ? <AthleteForm core={core} onCancel={() => setShowAthleteForm(false)} onSaved={() => afterChange('Athlete profile saved.')} /> : null}
      {showStandingForm ? <StandingForm core={core} onCancel={() => setShowStandingForm(false)} onSaved={() => afterChange('Standing saved.')} /> : null}
      {showRankingForm ? <RankingForm core={core} athletics={athletics} user={user} onCancel={() => setShowRankingForm(false)} onSaved={() => afterChange('Ranking saved.')} /> : null}

      {section === 'athletes' ? (
        filteredAthletes.length ? (
          <View style={[s.split, wide && s.splitWide]}>
            <View style={[s.listPane, wide && s.listPaneWide]}>
              <View style={s.listGap}>{filteredAthletes.map((athlete) => {
                const school = schoolById.get(athlete.school_id);
                const selected = selectedAthlete?.id === athlete.id;
                return (
                  <Pressable key={athlete.id} accessibilityRole="button" accessibilityState={{ selected }} onPress={() => { setSelectedAthleteId(athlete.id); setShowStatForm(false); }} style={[s.athleteCard, selected && s.athleteCardSelected]}>
                    {athlete.photo_approved && httpsImage(athlete.photo_url) ? <Image source={{ uri: athlete.photo_url! }} style={s.athletePhoto} /> : <View style={s.photoFallback}><Text style={s.photoInitial}>{initials(athlete.name)}</Text></View>}
                    <View style={s.flex}>
                      <Text style={s.cardTitle}>{athlete.name}</Text>
                      <Text style={s.meta}>{[athlete.position, athlete.class_year, school?.short_name || school?.name].filter(Boolean).join(' · ')}</Text>
                      <View style={s.chipRow}><Tag tone="success">VERIFIED PROFILE</Tag>{athlete.jersey_number ? <Tag>#{athlete.jersey_number}</Tag> : null}</View>
                    </View>
                  </Pressable>
                );
              })}</View>
            </View>
            <View style={[s.detailPane, wide && s.detailPaneWide]}>
              {selectedAthlete ? (() => {
                const school = schoolById.get(selectedAthlete.school_id);
                const sport = sportById.get(selectedAthlete.sport_id ?? '');
                const tint = safeColor(school?.primary_color, palette.accent);
                const seasonNames = [...new Set(selectedStats.map((stat) => stat.season_id).filter(Boolean) as string[])].sort();
                return (
                  <View style={s.detailStack}>
                    <View style={[s.spotlight, { borderColor: `${tint}88` }]}>
                      <View style={s.spotlightTop}>
                        {selectedAthlete.photo_approved && httpsImage(selectedAthlete.photo_url) ? <Image source={{ uri: selectedAthlete.photo_url! }} style={s.spotlightPhoto} /> : <View style={[s.spotlightPhotoFallback, { backgroundColor: `${tint}33`, borderColor: tint }]}><Text style={[s.spotlightInitial, { color: tint }]}>{initials(selectedAthlete.name)}</Text></View>}
                        <View style={s.flex}>
                          <Text style={s.spotlightKicker}>{school?.short_name || school?.name || 'SOUTHGA+'} · {sport?.name || 'ATHLETE'}</Text>
                          <Text style={s.spotlightName}>{selectedAthlete.name}</Text>
                          <Text style={s.spotlightMeta}>{[selectedAthlete.position, selectedAthlete.class_year, selectedAthlete.jersey_number ? `#${selectedAthlete.jersey_number}` : null].filter(Boolean).join(' · ') || 'Approved athlete profile'}</Text>
                          <View style={s.chipRow}><Tag tone="success">VERIFIED PROFILE</Tag><Tag>EDITORIAL SPOTLIGHT</Tag></View>
                        </View>
                      </View>
                      {selectedAthlete.bio ? <Text style={s.copy}>{selectedAthlete.bio}</Text> : null}
                      <View style={s.chipRow}><ActionButton label="Share spotlight" variant="secondary" compact onPress={() => void shareAthlete(selectedAthlete)} />{canManage ? <ActionButton label="Add statistic" variant="secondary" compact onPress={() => setShowStatForm((value) => !value)} /> : null}</View>
                    </View>
                    {selectedAthlete.awards.length ? <View style={s.awardWrap}>{selectedAthlete.awards.map((award) => <View key={award} style={s.awardChip}><Text style={s.awardText}>{award}</Text></View>)}</View> : null}
                    {showStatForm ? <StatForm athlete={selectedAthlete} core={core} onCancel={() => setShowStatForm(false)} onSaved={() => afterChange('Verified statistic saved.')} /> : null}
                    <View style={s.card}>
                      <SectionTitle title="Verified stat visuals" />
                      <Text style={s.meta}>Only verified, published records are shown. Bars compare within each stat category.</Text>
                      {selectedStats.length ? selectedStats.map((stat) => {
                        const max = Math.max(maxByStat.get(stat.stat_name) ?? stat.stat_value, 1);
                        const pct = Math.max(6, Math.min(100, Math.round((Math.abs(stat.stat_value) / max) * 100)));
                        return (
                          <View key={stat.id} style={s.statRow}>
                            <View style={s.statHeading}><Text style={s.statName}>{stat.stat_name}</Text><Text style={s.statValue}>{stat.stat_value.toLocaleString()}{stat.unit ? ` ${stat.unit}` : ''}</Text></View>
                            <View style={s.statTrack}><View style={[s.statFill, { width: `${pct}%`, backgroundColor: tint }]} /></View>
                            <Text style={s.meta}>{stat.verified ? 'VERIFIED' : 'UNVERIFIED'} · {stat.source}</Text>
                          </View>
                        );
                      }) : <Text style={s.meta}>No verified statistics have been published for this athlete yet.</Text>}
                    </View>
                    <View style={s.card}>
                      <SectionTitle title="Career timeline" />
                      {seasonNames.length ? seasonNames.map((seasonId) => {
                        const rows = selectedStats.filter((stat) => stat.season_id === seasonId);
                        return <View key={seasonId} style={s.timelineRow}><View style={s.timelineDot} /><View style={s.flex}><Text style={s.cardTitle}>{seasonById.get(seasonId)?.name || 'Season'}</Text><Text style={s.meta}>{rows.map((stat) => `${stat.stat_name}: ${stat.stat_value}${stat.unit ? ` ${stat.unit}` : ''}`).join(' · ')}</Text></View></View>;
                      }) : <Text style={s.meta}>Season history will appear as verified stat records are added.</Text>}
                    </View>
                  </View>
                );
              })() : null}
            </View>
          </View>
        ) : <EmptyState title="No approved athlete profiles yet" detail="Athlete profiles appear after school approval and publication. Private student contact data is never exposed." action={canManage ? 'Add athlete' : undefined} onAction={canManage ? () => setShowAthleteForm(true) : undefined} />
      ) : null}

      {section === 'standings' ? (
        standings.length ? (
          <View style={[s.listGap, wide && s.gridWide]}>
            {standings.map((row, index) => {
              const team = teamById.get(row.team_id);
              const school = schoolById.get(team?.school_id ?? '');
              const sport = sportById.get(team?.sport_id ?? '');
              return (
                <View key={row.id} style={[s.card, wide && s.gridCell]}>
                  <View style={s.rowBetween}><View style={s.flex}><Text style={s.rankLabel}>#{index + 1} · {seasonById.get(row.season_id)?.name || 'Season'}</Text><Text style={s.cardTitle}>{team ? teamTitle(team) : 'Team'}</Text><Text style={s.meta}>{school?.name || 'School'} · {sport?.name || 'Sport'}</Text></View><View style={s.recordBox}><Text style={s.recordValue}>{row.wins}-{row.losses}{row.ties ? `-${row.ties}` : ''}</Text><Text style={s.recordLabel}>OVERALL</Text></View></View>
                  <Text style={s.recordMeta}>District {row.district_wins}-{row.district_losses} · Points {row.points_for}-{row.points_against}</Text>
                  <View style={s.chipRow}><Tag tone={row.verified ? 'success' : 'warning'}>{row.verified ? 'VERIFIED RECORD' : 'UNVERIFIED'}</Tag>{!row.published ? <Tag tone="warning">NOT PUBLISHED</Tag> : null}</View>
                  <Text style={s.meta}>Source: {row.source_label}</Text>
                </View>
              );
            })}
          </View>
        ) : <EmptyState title="No verified standings yet" detail="Standings appear here after an authorized staff member enters and verifies a team record." action={canManage ? 'Update standing' : undefined} onAction={canManage ? () => setShowStandingForm(true) : undefined} />
      ) : null}

      {section === 'rankings' ? (
        rankings.length ? (
          <View style={s.detailStack}>
            {teamRankings.length ? <View style={s.listGap}><SectionTitle title={`Team rankings · ${teamRankings.length}`} />{teamRankings.map(renderRanking)}</View> : null}
            {athleteRankings.length ? <View style={s.listGap}><SectionTitle title={`Athlete rankings · ${athleteRankings.length}`} />{athleteRankings.map(renderRanking)}</View> : null}
          </View>
        ) : <EmptyState title="No editorial rankings yet" detail="Owner and editorial staff can publish rankings. They are clearly labeled as editorial analysis, separate from verified statistics." action={canManage ? 'Add ranking' : undefined} onAction={canManage ? () => setShowRankingForm(true) : undefined} />
      ) : null}

      {section === 'records' ? (
        <View style={s.detailStack}>
          <View style={s.card}>
            <SectionTitle title="Standing records" />
            {standings.length ? standings.slice(0, 8).map((row, index) => { const team = teamById.get(row.team_id); return <View key={row.id} style={s.recordRow}><Text style={s.rankLabel}>{index + 1}</Text><Text style={s.recordTeam}>{team ? teamTitle(team) : 'Team'}</Text><Text style={s.recordValueSmall}>{row.wins}-{row.losses}{row.ties ? `-${row.ties}` : ''}</Text></View>; }) : <Text style={s.meta}>Verified standings will populate the record book.</Text>}
          </View>
          <View style={s.card}>
            <SectionTitle title="Highest-scoring games" />
            {scoreRecords.highest.length ? scoreRecords.highest.map((game) => <Pressable key={game.id} accessibilityRole="button" onPress={() => onGame(game.id)} style={s.recordRow}><View style={s.flex}><Text style={s.recordTeam}>{teamTitle(game.away_team)} at {teamTitle(game.home_team)}</Text><Text style={s.meta}>{game.sport?.name || 'Game'} · {seasonById.get(game.season_id)?.name || 'Season'}</Text></View><Text style={s.recordValueSmall}>{game.away_score}-{game.home_score}</Text></Pressable>) : <Text style={s.meta}>Final games will populate scoring records.</Text>}
          </View>
          <View style={s.card}>
            <SectionTitle title="Largest margins of victory" />
            {scoreRecords.margins.length ? scoreRecords.margins.map((game) => <Pressable key={game.id} accessibilityRole="button" onPress={() => onGame(game.id)} style={s.recordRow}><View style={s.flex}><Text style={s.recordTeam}>{teamTitle(game.away_team)} at {teamTitle(game.home_team)}</Text><Text style={s.meta}>{game.sport?.name || 'Game'}</Text></View><Text style={s.recordValueSmall}>{Math.abs((game.home_score ?? 0) - (game.away_score ?? 0))} pts</Text></Pressable>) : <Text style={s.meta}>Final games will populate margin records.</Text>}
          </View>
          <View style={s.card}>
            <SectionTitle title="Stat leaders" />
            {statLeaders.length ? statLeaders.map((group) => <View key={group.name} style={s.statGroup}><Text style={s.statGroupTitle}>{group.name}</Text>{group.rows.map((stat, index) => { const athlete = athletics.athletes.find((item) => item.id === stat.athlete_id); return <View key={stat.id} style={s.recordRow}><Text style={s.rankLabel}>{index + 1}</Text><View style={s.flex}><Text style={s.recordTeam}>{athlete?.name || 'Athlete'}</Text><Text style={s.meta}>{schoolById.get(athlete?.school_id ?? '')?.short_name || 'School'} · {stat.source}</Text></View><Text style={s.recordValueSmall}>{stat.stat_value.toLocaleString()}{stat.unit ? ` ${stat.unit}` : ''}</Text></View>; })}</View>) : <Text style={s.meta}>Verified athlete statistics will populate stat leaders.</Text>}
          </View>
        </View>
      ) : null}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: { width: '100%', maxWidth: 1180, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 14, paddingBottom: 48, gap: 18 },
  flex: { flex: 1, minWidth: 0, gap: 4 },
  backLink: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  backText: { color: palette.accentHot, fontSize: 11, fontWeight: '800', letterSpacing: 0.9 },
  headingRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 12 },
  subtitle: { color: palette.muted, fontSize: 14, lineHeight: 21, maxWidth: 760 },
  copy: { color: palette.silver, fontSize: 14, lineHeight: 21 },
  meta: { color: palette.muted, fontSize: 12, lineHeight: 17 },
  feedback: { color: '#B9F2C9', backgroundColor: '#10291A', borderRadius: 14, padding: 13, fontSize: 13, lineHeight: 19, overflow: 'hidden' },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  chip: { minHeight: 42, paddingHorizontal: 15, borderRadius: 21, backgroundColor: palette.surface, justifyContent: 'center', borderWidth: 1, borderColor: palette.line },
  chipActive: { backgroundColor: palette.text, borderColor: palette.text },
  chipText: { color: palette.silver, fontSize: 13, fontWeight: '700' },
  chipTextActive: { color: '#000000', fontWeight: '800' },
  formCard: { backgroundColor: palette.surface, borderRadius: 20, padding: 16, gap: 12 },
  sectionHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 10 },
  fieldLabel: { color: palette.muted, fontSize: 11, fontWeight: '700', letterSpacing: 0.8 },
  formPair: { gap: 10 },
  card: { backgroundColor: palette.surface, borderRadius: 20, padding: 16, gap: 12 },
  cardTitle: { color: palette.text, fontSize: 16, fontWeight: '700' },
  split: { gap: 18 },
  splitWide: { flexDirection: 'row', alignItems: 'flex-start' },
  listPane: { gap: 12 },
  listPaneWide: { width: '35%' },
  detailPane: { flex: 1, minWidth: 0 },
  detailPaneWide: { width: '62%' },
  listGap: { gap: 12 },
  gridWide: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
  gridCell: { width: '48.8%' },
  athleteCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 18, backgroundColor: palette.surface, borderWidth: 1, borderColor: 'transparent' },
  athleteCardSelected: { borderColor: palette.accent },
  athletePhoto: { width: 52, height: 52, borderRadius: 26, backgroundColor: palette.surfaceRaised },
  photoFallback: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.surfaceRaised },
  photoInitial: { color: palette.text, fontSize: 16, fontWeight: '800' },
  detailStack: { gap: 14 },
  spotlight: { borderRadius: 24, padding: 18, backgroundColor: palette.surface, borderWidth: 1, gap: 14 },
  spotlightTop: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 14 },
  spotlightPhoto: { width: 86, height: 86, borderRadius: 43, backgroundColor: palette.surfaceRaised },
  spotlightPhotoFallback: { width: 86, height: 86, borderRadius: 43, alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
  spotlightInitial: { fontSize: 26, fontWeight: '900' },
  spotlightKicker: { color: palette.accentHot, fontSize: 10, fontWeight: '900', letterSpacing: 1.4 },
  spotlightName: { color: palette.text, fontSize: 27, lineHeight: 31, fontWeight: '900', letterSpacing: -0.5 },
  spotlightMeta: { color: palette.muted, fontSize: 13, lineHeight: 18 },
  awardWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  awardChip: { borderRadius: 99, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: '#2B2608' },
  awardText: { color: palette.gold, fontSize: 12, fontWeight: '700' },
  statRow: { gap: 5 },
  statHeading: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  statName: { color: palette.text, fontSize: 14, fontWeight: '700' },
  statValue: { color: palette.text, fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },
  statTrack: { height: 8, borderRadius: 4, backgroundColor: palette.surfaceRaised, overflow: 'hidden' },
  statFill: { height: '100%', borderRadius: 4 },
  timelineRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 5 },
  timelineDot: { width: 8, height: 8, borderRadius: 4, marginTop: 6, backgroundColor: palette.accent },
  rowBetween: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  rankLabel: { color: palette.accentHot, fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  recordBox: { alignItems: 'flex-end' },
  recordValue: { color: palette.text, fontSize: 24, fontWeight: '900', fontVariant: ['tabular-nums'] },
  recordLabel: { color: palette.muted, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  recordMeta: { color: palette.silver, fontSize: 13, lineHeight: 19 },
  rankingCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, backgroundColor: palette.surface, borderRadius: 20, padding: 16 },
  rankBadge: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.surfaceRaised },
  rankNumber: { color: palette.text, fontSize: 17, fontWeight: '800', fontVariant: ['tabular-nums'] },
  recordRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.line },
  recordTeam: { color: palette.text, fontSize: 14, fontWeight: '700', lineHeight: 19 },
  recordValueSmall: { color: palette.text, fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] },
  statGroup: { gap: 2, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.line },
  statGroupTitle: { color: palette.silver, fontSize: 13, fontWeight: '800', letterSpacing: 0.4 },
});
