import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { TextStyle, ViewStyle } from 'react-native';
import type { User } from '@supabase/supabase-js';
import { ActionButton, EmptyState, Field, LoadingState, ScrollPage, SectionTitle, Tag, formatDate, palette, styles as ui, teamTitle } from './components';
import { Alert } from './lib/confirm';
import {
  blockCommunityAuthor,
  castCommunityVote,
  createCommunityPoll,
  fetchRegionalCommunityData,
  moderateCommunityItem,
  publishCommunityAnnouncement,
  reportCommunityContent,
  resolveCommunityReport,
  submitCommunityComment,
  submitCommunityPost,
  toggleCommunityCheer,
  unblockCommunityAuthor,
} from './lib/data';
import type { CoreData, RegionalCommunityData } from './lib/data';
import { supabase } from './lib/supabase';
import type { CommunityComment, CommunityPoll, CommunityPost, Game, School } from './types';
import { isCurrentLiveGame, liveUpdateLabel } from './lib/live-status';

type CommunityTab = 'fan' | 'history' | 'community' | 'safety';
type ReportReason = 'inappropriate' | 'bullying' | 'harassment' | 'personal_information' | 'spam' | 'other';
const REPORT_REASONS: Array<{ value: ReportReason; label: string }> = [
  { value: 'inappropriate', label: 'Inappropriate' },
  { value: 'bullying', label: 'Bullying' },
  { value: 'harassment', label: 'Harassment' },
  { value: 'personal_information', label: 'Private info' },
  { value: 'spam', label: 'Spam' },
  { value: 'other', label: 'Other' },
];

function ChoiceChip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: active }} onPress={onPress} style={[s.chip, active && s.chipActive]}>
      <Text style={[s.chipText, active && s.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

function Message({ tone = 'default', children }: { tone?: 'default' | 'error'; children: React.ReactNode }) {
  return <Text accessibilityRole={tone === 'error' ? 'alert' : undefined} style={[s.message, tone === 'error' && s.errorMessage]}>{children}</Text>;
}

function RegionalGameRow({ game, schoolId }: { game: Game; schoolId: string }) {
  const home = game.home_team?.school_id === schoolId;
  const own = home ? game.home_score : game.away_score;
  const other = home ? game.away_score : game.home_score;
  const opponent = home ? game.away_team : game.home_team;
  const final = game.status === 'final' && own !== null && other !== null;
  const result = final ? (own > other ? 'W' : own < other ? 'L' : 'T') : null;
  const date = new Date(game.game_date);
  return (
    <View style={s.gameRow}>
      <View style={s.gameDateBlock}>
        <Text style={s.gameDate}>{Number.isNaN(date.getTime()) ? 'TBD' : new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(date)}</Text>
        <Text style={s.gameDateSub}>{Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(date)}</Text>
      </View>
      <View style={s.gameDetails}>
        <Text style={s.gameOpponent} numberOfLines={1}>{opponent ? teamTitle(opponent) : 'Opponent TBD'}</Text>
        <Text style={s.gameMeta} numberOfLines={1}>{game.status === 'final' ? 'Final' : game.status === 'live' ? (isCurrentLiveGame(game) ? 'Live' : `Last reported live${game.updated_at ? ` · ${liveUpdateLabel(game.updated_at)}` : ''}`) : 'Scheduled'}{game.venue ? ` · ${game.venue}` : ''}</Text>
      </View>
      <View style={s.gameResultBlock}>
        {own !== null || other !== null ? <Text style={s.gameScore}>{own ?? '—'}–{other ?? '—'}</Text> : null}
        {result ? <Text style={[s.resultBadge, result === 'W' ? s.winText : result === 'L' ? s.lossText : undefined]}>{result === 'W' ? 'WIN' : result === 'L' ? 'LOSS' : 'TIE'}</Text> : null}
      </View>
    </View>
  );
}

function CommunityActions({ targetType, cheerCount, cheering, onCheer, onReport, onBlock }: {
  targetType: 'post' | 'comment'; cheerCount: number; cheering: boolean; onCheer: () => void; onReport: () => void; onBlock: () => void;
}) {
  return (
    <View style={s.actionLine}>
      <Pressable accessibilityRole="button" onPress={onCheer} style={s.textAction}>
        <Text style={[s.textActionLabel, cheering && s.selectedAction]}>{cheering ? 'Cheered' : 'Cheer'} · {cheerCount}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={onReport} style={s.textAction}><Text style={s.textActionLabel}>Report</Text></Pressable>
      <Pressable accessibilityRole="button" onPress={onBlock} style={s.textAction}><Text style={s.textActionLabel}>Hide member</Text></Pressable>
      <Text style={s.smallMeta}>{targetType}</Text>
    </View>
  );
}

export function RegionalHistoryCommunityScreen({
  core, user, role, initialSchoolId, followedSchools, onBack, onSignIn, onToggleSchool,
}: {
  core: CoreData; user: User | null; role?: string | null; initialSchoolId?: string; followedSchools: Set<string>;
  onBack: () => void; onSignIn: () => void; onToggleSchool: (school: School) => void;
}) {
  const [schoolId, setSchoolId] = useState(initialSchoolId ?? core.schools[0]?.id ?? '');
  const [activeTab, setActiveTab] = useState<CommunityTab>('fan');
  const [seasonId, setSeasonId] = useState('all');
  const [snapshot, setSnapshot] = useState<RegionalCommunityData | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [postTitle, setPostTitle] = useState('');
  const [postBody, setPostBody] = useState('');
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptionOne, setPollOptionOne] = useState('');
  const [pollOptionTwo, setPollOptionTwo] = useState('');
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [selectedVotes, setSelectedVotes] = useState<Record<string, string>>({});
  const [reportTarget, setReportTarget] = useState<{ type: 'post' | 'comment'; id: string } | null>(null);
  const [reportReason, setReportReason] = useState<ReportReason>('inappropriate');
  const [reportDetails, setReportDetails] = useState('');
  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [announcementBody, setAnnouncementBody] = useState('');
  const { width } = useWindowDimensions();
  const wide = width >= 980;

  useEffect(() => {
    if (!schoolId && core.schools.length) setSchoolId(core.schools[0].id);
  }, [core.schools, schoolId]);

  const canModerate = role === 'owner' || role === 'admin' || role === 'editor' || role === 'moderator';
  const canManageAnnouncements = role === 'owner' || role === 'admin' || role === 'editor';
  const school = core.schools.find((item) => item.id === schoolId);

  const load = useCallback(async (showSpinner = true) => {
    if (!supabase || !schoolId) {
      setSnapshot(null);
      setLoading(false);
      return;
    }
    if (showSpinner) setLoading(true);
    try {
      const next = await fetchRegionalCommunityData(supabase, schoolId, user?.id, canModerate, school?.region);
      setSnapshot(next);
      setError('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load regional history and community.');
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, [schoolId, school?.region, user?.id, canModerate]);

  useEffect(() => { void load(); }, [load]);

  const schoolGames = useMemo(() => core.games.filter((game) =>
    game.home_team?.school_id === schoolId || game.away_team?.school_id === schoolId,
  ), [core.games, schoolId]);
  const seasonGames = useMemo(() => schoolGames.filter((game) => seasonId === 'all' || game.season_id === seasonId), [schoolGames, seasonId]);
  const finalGames = seasonGames.filter((game) => game.status === 'final' && game.home_score !== null && game.away_score !== null);
  const won = finalGames.filter((game) => {
    const own = game.home_team?.school_id === schoolId ? game.home_score : game.away_score;
    const opponent = game.home_team?.school_id === schoolId ? game.away_score : game.home_score;
    return own !== null && opponent !== null && own > opponent;
  }).length;
  const lost = finalGames.filter((game) => {
    const own = game.home_team?.school_id === schoolId ? game.home_score : game.away_score;
    const opponent = game.home_team?.school_id === schoolId ? game.away_score : game.home_score;
    return own !== null && opponent !== null && own < opponent;
  }).length;
  const tied = finalGames.length - won - lost;
  const rivalries = useMemo(() => {
    const totals = new Map<string, { school: School; wins: number; losses: number; ties: number; games: Game[] }>();
    for (const game of schoolGames) {
      if (game.status !== 'final' || game.home_score === null || game.away_score === null) continue;
      const home = game.home_team?.school_id === schoolId;
      const opponentTeam = home ? game.away_team : game.home_team;
      const opponentSchool = opponentTeam?.school;
      if (!opponentSchool) continue;
      const row = totals.get(opponentSchool.id) ?? { school: opponentSchool, wins: 0, losses: 0, ties: 0, games: [] };
      const ownScore = home ? game.home_score : game.away_score;
      const rivalScore = home ? game.away_score : game.home_score;
      if (ownScore > rivalScore) row.wins += 1;
      else if (ownScore < rivalScore) row.losses += 1;
      else row.ties += 1;
      row.games.push(game);
      totals.set(opponentSchool.id, row);
    }
    return [...totals.values()].sort((left, right) => right.games.length - left.games.length || left.school.name.localeCompare(right.school.name));
  }, [schoolGames, schoolId]);

  const runAction = async (operation: () => Promise<void>, success: string): Promise<boolean> => {
    if (busy) return false;
    setBusy(true); setMessage('');
    let succeeded = false;
    try {
      await operation();
      setMessage(success);
      succeeded = true;
      await load(false);
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : 'That action could not be completed.');
    } finally { setBusy(false); }
    return succeeded;
  };

  const cheerExists = (type: 'post' | 'comment', id: string) => (snapshot?.reactions ?? []).some((reaction) =>
    reaction.reaction_type === 'cheer' && (type === 'post' ? reaction.post_id === id : reaction.comment_id === id),
  );
  const votedOption = (pollId: string) => snapshot?.votes.find((vote) => vote.poll_id === pollId)?.option_id;

  const openBlockPrompt = (targetType: 'post' | 'comment', targetId: string) => {
    if (!user) return onSignIn();
    Alert.alert('Hide this member?', 'Their community posts and replies will be hidden from your view. You can undo this in Safety.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Hide member', style: 'destructive', onPress: () => { void runAction(() => blockCommunityAuthor(supabase!, targetType, targetId), 'Member hidden from your community view.'); } },
    ]);
  };
  const openReport = (type: 'post' | 'comment', id: string) => {
    if (!user) return onSignIn();
    setReportTarget((current) => current?.id === id ? null : { type, id });
    setReportReason('inappropriate');
    setReportDetails('');
  };
  const submitReport = () => {
    if (!reportTarget || !supabase) return;
    void runAction(
      () => reportCommunityContent(supabase!, reportTarget.type, reportTarget.id, reportReason, reportDetails),
      'Report sent to the moderation team.',
    ).then((succeeded) => { if (succeeded) setReportTarget(null); });
  };
  const submitPost = () => {
    if (!user) return onSignIn();
    if (postTitle.trim().length < 3 || postBody.trim().length < 8) { setMessage('Add a title (3+ characters) and a post (8+ characters).'); return; }
    if (!supabase) return;
    void runAction(() => submitCommunityPost(supabase!, user.id, schoolId, postTitle, postBody), 'Post submitted. It will appear after a safety review.')
      .then((succeeded) => { if (succeeded) { setPostTitle(''); setPostBody(''); } });
  };
  const submitComment = (postId: string) => {
    if (!user) return onSignIn();
    const body = commentDrafts[postId] ?? '';
    if (body.trim().length < 2) { setMessage('Write a reply before submitting.'); return; }
    if (!supabase) return;
    void runAction(() => submitCommunityComment(supabase!, user.id, postId, body), 'Reply submitted for safety review.')
      .then((succeeded) => { if (succeeded) setCommentDrafts((current) => ({ ...current, [postId]: '' })); });
  };
  const submitPoll = () => {
    if (!user) return onSignIn();
    if (pollQuestion.trim().length < 5 || pollOptionOne.trim().length < 1 || pollOptionTwo.trim().length < 1) { setMessage('Add a question and two answer choices.'); return; }
    if (pollOptionOne.trim().toLocaleLowerCase() === pollOptionTwo.trim().toLocaleLowerCase()) { setMessage('Poll choices must be different.'); return; }
    if (!supabase) return;
    void runAction(() => createCommunityPoll(supabase!, schoolId, pollQuestion, [pollOptionOne, pollOptionTwo]), 'Poll submitted for safety review.')
      .then((succeeded) => { if (succeeded) { setPollQuestion(''); setPollOptionOne(''); setPollOptionTwo(''); } });
  };
  const submitAnnouncement = () => {
    if (!user || !supabase) return;
    if (announcementTitle.trim().length < 3 || announcementBody.trim().length < 8) { setMessage('Add an announcement title and message.'); return; }
    void runAction(() => publishCommunityAnnouncement(supabase!, user.id, schoolId, announcementTitle, announcementBody), 'Announcement published to this school page.')
      .then((succeeded) => { if (succeeded) { setAnnouncementTitle(''); setAnnouncementBody(''); } });
  };

  const reportForm = (type: 'post' | 'comment', id: string) => reportTarget?.id === id && reportTarget.type === type ? (
    <View style={s.reportForm}>
      <Text style={s.miniLabel}>WHY ARE YOU REPORTING THIS?</Text>
      <View style={s.reportChips}>{REPORT_REASONS.map((item) => <ChoiceChip key={item.value} label={item.label} active={reportReason === item.value} onPress={() => setReportReason(item.value)} />)}</View>
      <Field label="OPTIONAL DETAILS · DO NOT REPEAT PRIVATE INFORMATION" value={reportDetails} onChangeText={setReportDetails} placeholder="Add context for moderators" multiline maxLength={500} />
      <ActionButton label={busy ? 'Sending…' : 'Send report'} onPress={submitReport} disabled={busy} compact />
    </View>
  ) : null;

  const renderComment = (comment: CommunityComment) => (
    <View key={comment.id} style={s.comment}>
      <Text style={s.commentBody}>{comment.body}</Text>
      <Text style={s.smallMeta}>{formatDate(comment.created_at)}</Text>
      <CommunityActions
        targetType="comment" cheerCount={comment.reactions_count} cheering={cheerExists('comment', comment.id)}
        onCheer={() => user && supabase ? void runAction(() => toggleCommunityCheer(supabase!, user.id, 'comment', comment.id, cheerExists('comment', comment.id)), 'Reaction updated.') : onSignIn()}
        onReport={() => openReport('comment', comment.id)} onBlock={() => openBlockPrompt('comment', comment.id)}
      />
      {reportForm('comment', comment.id)}
    </View>
  );

  const renderPost = (post: CommunityPost) => {
    const comments = (snapshot?.comments ?? []).filter((comment) => comment.post_id === post.id);
    return (
      <View key={post.id} style={[ui.card, s.cardGap]}>
        <Text style={s.postTitle}>{post.title}</Text>
        <Text style={s.postBody}>{post.body}</Text>
        <Text style={s.smallMeta}>{formatDate(post.created_at)} · {comments.length} {comments.length === 1 ? 'reply' : 'replies'}</Text>
        <CommunityActions
          targetType="post" cheerCount={post.reactions_count} cheering={cheerExists('post', post.id)}
          onCheer={() => user && supabase ? void runAction(() => toggleCommunityCheer(supabase!, user.id, 'post', post.id, cheerExists('post', post.id)), 'Reaction updated.') : onSignIn()}
          onReport={() => openReport('post', post.id)} onBlock={() => openBlockPrompt('post', post.id)}
        />
        {reportForm('post', post.id)}
        {comments.map(renderComment)}
        <View style={s.replyForm}>
          <Field label="GAME-DAY REPLY · REVIEWED BEFORE PUBLICATION" value={commentDrafts[post.id] ?? ''} onChangeText={(value) => setCommentDrafts((current) => ({ ...current, [post.id]: value }))} placeholder="Keep it respectful and school-focused" multiline maxLength={800} />
          <ActionButton label={busy ? 'Submitting…' : 'Add reply'} variant="secondary" onPress={() => submitComment(post.id)} disabled={busy} compact />
        </View>
      </View>
    );
  };

  const renderPoll = (poll: CommunityPoll) => {
    const options = (snapshot?.pollOptions ?? []).filter((option) => option.poll_id === poll.id);
    const alreadyVoted = votedOption(poll.id);
    const selected = alreadyVoted ?? selectedVotes[poll.id];
    const canVote = poll.status === 'published' && !alreadyVoted && !!user;
    return (
      <View key={poll.id} style={[ui.card, s.cardGap]}>
        <View style={s.pollHeader}>
          <Text style={s.postTitle}>{poll.question}</Text>
          <Tag tone={poll.status === 'closed' ? 'neutral' : 'success'}>{poll.status === 'closed' ? 'CLOSED' : 'POLL'}</Tag>
        </View>
        <Text style={s.smallMeta}>{poll.vote_count} {poll.vote_count === 1 ? 'vote' : 'votes'}{poll.ends_at ? ` · Ends ${formatDate(poll.ends_at)}` : ''}</Text>
        {options.map((option) => {
          const percent = poll.vote_count ? Math.round((option.vote_count / poll.vote_count) * 100) : 0;
          return (
            <Pressable key={option.id} accessibilityRole="button" accessibilityState={{ selected: selected === option.id }} onPress={() => canVote && setSelectedVotes((current) => ({ ...current, [poll.id]: option.id }))} style={[s.pollOption, selected === option.id && s.pollOptionSelected]}>
              <View style={s.pollOptionTop}><Text style={s.pollOptionLabel}>{option.label}</Text>{alreadyVoted || poll.status === 'closed' ? <Text style={s.pollPercent}>{percent}% · {option.vote_count}</Text> : null}</View>
            </Pressable>
          );
        })}
        {alreadyVoted ? <Text style={s.smallMeta}>Your vote is recorded.</Text> : canVote ? <ActionButton label="Cast vote" variant="secondary" compact disabled={busy || !selected} onPress={() => selected && supabase ? void runAction(() => castCommunityVote(supabase!, user!.id, poll.id, selected), 'Vote recorded.') : undefined} /> : !user && poll.status === 'published' ? <ActionButton label="Sign in to vote" variant="quiet" compact onPress={onSignIn} /> : null}
      </View>
    );
  };

  if (!core.schools.length) {
    return <ScrollPage><ActionButton label="Back to schools" variant="quiet" onPress={onBack} compact /><EmptyState title="School pages are loading" detail="Regional history and fan pages will be available when the school directory loads." /></ScrollPage>;
  }

  return (
    <ScrollPage>
      <Pressable accessibilityRole="button" onPress={onBack} style={s.backLink}><Text style={s.backText}>‹  BACK TO SCHOOLS</Text></Pressable>
      <Text style={ui.eyebrow}>SOUTHEAST GEORGIA · HISTORY & COMMUNITY</Text>
      <Text style={ui.screenTitle}>Regional history</Text>
      <Text style={ui.screenSubtitle}>Verified achievements, published schedules, school fan pages, and moderated game-day conversation.</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipWrap}>
        {core.schools.map((item) => <ChoiceChip key={item.id} label={item.short_name || item.name} active={item.id === schoolId} onPress={() => { setSchoolId(item.id); setSeasonId('all'); setActiveTab('fan'); }} />)}
      </ScrollView>
      {school ? (
        <View style={s.schoolBanner}>
          <View style={s.schoolBannerText}>
            <Text style={s.schoolName}>{school.short_name || school.name}</Text>
            <Text style={s.schoolCity}>{school.city ? `${school.city}, Georgia` : 'Southeast Georgia'}</Text>
          </View>
          <ActionButton label={followedSchools.has(school.id) ? 'Following ✓' : 'Follow school +'} variant="secondary" compact onPress={() => user ? onToggleSchool(school) : onSignIn()} />
        </View>
      ) : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipWrap}>
        {([
          { id: 'fan', label: 'Fan page' }, { id: 'history', label: 'History & records' }, { id: 'community', label: 'Community' },
          { id: 'safety', label: canModerate ? 'Safety & moderation' : 'Safety' },
        ] as Array<{ id: CommunityTab; label: string }>).map((item) => <ChoiceChip key={item.id} label={item.label} active={activeTab === item.id} onPress={() => setActiveTab(item.id)} />)}
      </ScrollView>
      {error ? <Message tone="error">{error}</Message> : null}
      {message ? <Message>{message}</Message> : null}
      <View style={s.refreshRow}>
        <Text style={s.safetyCaption}>Published records only · No historical results are invented</Text>
        <Pressable accessibilityRole="button" onPress={() => void load()}><Text style={s.refreshText}>{loading ? 'Loading…' : 'Refresh'}</Text></Pressable>
      </View>
      {loading && !snapshot ? <LoadingState label="Loading published records and the school community…" /> : null}

      {activeTab === 'fan' ? (
        <View style={s.sectionStack}>
          <View>
            <SectionTitle title="School announcements" />
            {snapshot?.announcements.length ? snapshot.announcements.map((announcement) => (
              <View key={announcement.id} style={[ui.card, s.cardGap]}>
                <Tag tone="warning">SCHOOL UPDATE</Tag>
                <Text style={s.postTitle}>{announcement.title}</Text>
                <Text style={s.postBody}>{announcement.body}</Text>
                <Text style={s.smallMeta}>Posted {formatDate(announcement.starts_at)}</Text>
              </View>
            )) : <EmptyState title="No current announcements" detail="Official school updates will appear here when staff publish them." />}
          </View>
          <View>
            <SectionTitle title="Recent school conversation" action="OPEN COMMUNITY" onAction={() => setActiveTab('community')} />
            <View style={wide ? s.gridRow : s.listStack}>
              {snapshot?.posts.slice(0, 3).map((post) => <View key={`fan-post-${post.id}`} style={wide ? s.gridCell : undefined}>{renderPost(post)}</View>)}
            </View>
            {!snapshot?.posts.length ? <EmptyState title="Start the first conversation" detail="No fan posts have been approved for this school yet." action="Open community" onAction={() => setActiveTab('community')} /> : null}
          </View>
          <View>
            <SectionTitle title="Achievements & playoff brackets" action="VIEW HISTORY" onAction={() => setActiveTab('history')} />
            {snapshot?.championships.length ? snapshot.championships.slice(0, 2).map((item) => (
              <View key={item.id} style={[ui.card, s.cardGap]}>
                <Tag tone="success">VERIFIED · {item.source_label}</Tag>
                <Text style={s.postTitle}>{item.title}</Text>
                <Text style={s.smallMeta}>{item.season_label}</Text>
              </View>
            )) : <Text style={s.emptyInline}>No verified school achievements have been published.</Text>}
          </View>
        </View>
      ) : null}

      {activeTab === 'history' ? (
        <View style={s.sectionStack}>
          <View style={s.recordSummary}>
            <View><Text style={s.recordNumber}>{won}–{lost}–{tied}</Text><Text style={s.recordLabel}>PUBLISHED FINAL RECORD</Text></View>
            <Text style={s.smallMeta}>{finalGames.length} final {finalGames.length === 1 ? 'game' : 'games'} in this selection</Text>
          </View>
          <View style={s.filterBlock}>
            <Text style={s.miniLabel}>SEASON ARCHIVE</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipWrap}>
              <ChoiceChip label="All available seasons" active={seasonId === 'all'} onPress={() => setSeasonId('all')} />
              {core.seasons.map((season) => <ChoiceChip key={season.id} label={season.name} active={seasonId === season.id} onPress={() => setSeasonId(season.id)} />)}
            </ScrollView>
          </View>
          <View>
            <SectionTitle title="Historical schedules & results" />
            {seasonGames.length ? seasonGames.map((game) => <RegionalGameRow key={game.id} game={game} schoolId={schoolId} />) : <EmptyState title="No published schedules yet" detail="Schedules and results appear here after authorized staff publish the games." />}
          </View>
          <View>
            <SectionTitle title="Rivalry history · head to head" />
            {rivalries.length ? rivalries.map((rival) => (
              <View key={rival.school.id} style={[ui.card, s.cardGap]}>
                <Text style={s.postTitle}>{school?.short_name || school?.name} vs. {rival.school.short_name || rival.school.name}</Text>
                <Text style={s.rivalRecord}>{rival.wins} wins · {rival.losses} losses · {rival.ties} ties</Text>
                {rival.games.map((game) => <RegionalGameRow key={game.id} game={game} schoolId={schoolId} />)}
              </View>
            )) : <EmptyState title="No published head-to-head results" detail="Rivalry summaries use only final published games with both scores recorded." />}
          </View>
          <View>
            <SectionTitle title="Verified school achievements" />
            {snapshot?.championships.length ? snapshot.championships.map((item) => (
              <View key={item.id} style={[ui.card, s.cardGap]}>
                <Tag tone="success">VERIFIED · {item.source_label}</Tag>
                <Text style={s.postTitle}>{item.title}</Text>
                <Text style={s.smallMeta}>{item.season_label}{item.sport_id ? ` · ${core.sports.find((sport) => sport.id === item.sport_id)?.name ?? 'Sport'}` : ''}</Text>
                {item.description ? <Text style={s.postBody}>{item.description}</Text> : null}
                {item.verified_at ? <Text style={s.smallMeta}>Verified {formatDate(item.verified_at)}</Text> : null}
              </View>
            )) : <EmptyState title="No verified achievements published" detail="School honors appear only after staff add a source and publish a verified record." />}
          </View>
          <View>
            <SectionTitle title="Regional tournament brackets" />
            {snapshot?.brackets.length ? snapshot.brackets.map((bracket) => {
              const season = core.seasons.find((item) => item.id === bracket.season_id);
              const sport = core.sports.find((item) => item.id === bracket.sport_id);
              const rounds = typeof bracket.rounds === 'string' ? bracket.rounds : JSON.stringify(bracket.rounds, null, 2);
              return (
                <View key={bracket.id} style={[ui.card, s.cardGap]}>
                  <Tag tone="success">VERIFIED · {bracket.source_label}</Tag>
                  <Text style={s.postTitle}>{bracket.title}</Text>
                  <Text style={s.smallMeta}>{[sport?.name, season?.name].filter(Boolean).join(' · ') || 'Regional tournament'}</Text>
                  <Text style={s.bracketText}>{rounds?.slice(0, 1400) || 'No bracket rounds published.'}</Text>
                </View>
              );
            }) : <EmptyState title="No playoff brackets published" detail="Tournament brackets will appear when verified records are available." />}
          </View>
        </View>
      ) : null}

      {activeTab === 'community' ? (
        <View style={s.sectionStack}>
          <View style={s.safetyNote}>
            <Text style={s.safetyTitle}>A safer game-day space</Text>
            <Text style={s.safetyText}>Posts, replies, and polls go through a review before they appear. Keep conversation school- and sports-focused. Never share phone numbers, email addresses, home locations, or other private information. Private messaging is not available.</Text>
          </View>
          {!user ? <View style={s.signInCard}><Text style={s.bodyText}>Sign in to post, reply, vote, react, report, or block a member.</Text><ActionButton label="Sign in" onPress={onSignIn} compact /></View> : null}
          {user ? <View style={[ui.card, s.formStack]}>
            <Text style={s.postTitle}>Start a school conversation</Text>
            <Field label="POST TITLE" value={postTitle} onChangeText={setPostTitle} placeholder="A respectful, school-focused topic" maxLength={120} />
            <Field label="POST" value={postBody} onChangeText={setPostBody} placeholder="Share a game-day thought or school sports discussion" multiline maxLength={1500} />
            <ActionButton label={busy ? 'Submitting…' : 'Submit for review'} onPress={submitPost} disabled={busy} />
          </View> : null}
          {user ? <View style={[ui.card, s.formStack]}>
            <Text style={s.postTitle}>Create a fan poll</Text>
            <Field label="QUESTION" value={pollQuestion} onChangeText={setPollQuestion} placeholder="What would you like the community to vote on?" maxLength={180} />
            <Field label="CHOICE ONE" value={pollOptionOne} onChangeText={setPollOptionOne} placeholder="First answer" maxLength={100} />
            <Field label="CHOICE TWO" value={pollOptionTwo} onChangeText={setPollOptionTwo} placeholder="Second answer" maxLength={100} />
            <ActionButton label={busy ? 'Submitting…' : 'Submit poll for review'} variant="secondary" onPress={submitPoll} disabled={busy} />
          </View> : null}
          {canManageAnnouncements && user ? <View style={[ui.card, s.formStack]}>
            <Text style={s.postTitle}>Publish a school announcement</Text>
            <Field label="ANNOUNCEMENT TITLE" value={announcementTitle} onChangeText={setAnnouncementTitle} placeholder="Official school or game-day update" maxLength={140} />
            <Field label="MESSAGE" value={announcementBody} onChangeText={setAnnouncementBody} placeholder="Share a confirmed update for this school" multiline maxLength={3000} />
            <ActionButton label={busy ? 'Publishing…' : 'Publish announcement'} variant="secondary" onPress={submitAnnouncement} disabled={busy} />
          </View> : null}
          <View>
            <SectionTitle title="Published fan posts" />
            <View style={wide ? s.gridRow : s.listStack}>
              {snapshot?.posts.length ? snapshot.posts.map((post) => <View key={`community-post-${post.id}`} style={wide ? s.gridCell : undefined}>{renderPost(post)}</View>) : <EmptyState title="No approved fan posts yet" detail="New submissions are private until a moderator reviews them." />}
            </View>
          </View>
          <View>
            <SectionTitle title="Published polls" />
            {snapshot?.polls.length ? snapshot.polls.map(renderPoll) : <EmptyState title="No published polls yet" detail="Approved school polls will appear here. One vote is allowed per member for each poll." />}
          </View>
          {user && !canModerate && snapshot?.ownPosts.length ? <View>
            <SectionTitle title="Your submissions" />
            {snapshot.ownPosts.map((post) => <View key={post.id} style={[ui.card, s.cardGap]}><View style={s.pollHeader}><Text style={s.postTitle}>{post.title}</Text><Tag tone={post.status === 'published' ? 'success' : 'warning'}>{(post.status ?? 'pending').toUpperCase()}</Tag></View><Text style={s.smallMeta}>{formatDate(post.created_at)}</Text></View>)}
          </View> : null}
        </View>
      ) : null}

      {activeTab === 'safety' ? (
        <View style={s.sectionStack}>
          <View style={s.safetyNote}>
            <Text style={s.safetyTitle}>Community safety</Text>
            <Text style={s.safetyText}>Reports are private to you and authorized moderators. Blocking hides that member’s posts and replies from your view. If you are a minor, involve a trusted adult when something feels unsafe; do not post identifying or contact information.</Text>
          </View>
          {user ? <View>
            {!canModerate ? <>
              <SectionTitle title="Your reports" />
              {snapshot?.reports.length ? snapshot.reports.map((report) => <View key={report.id} style={[ui.card, s.cardGap]}><View style={s.pollHeader}><Text style={s.postTitle}>{REPORT_REASONS.find((item) => item.value === report.reason)?.label ?? 'Community report'}</Text><Tag tone={report.status === 'open' ? 'warning' : 'neutral'}>{report.status.toUpperCase()}</Tag></View><Text style={s.smallMeta}>Sent {formatDate(report.created_at)}{report.reviewed_at ? ` · Reviewed ${formatDate(report.reviewed_at)}` : ''}</Text></View>) : <EmptyState title="No reports sent" detail="You can report a post or reply if it appears unsafe or inappropriate." />}
            </> : null}
            <SectionTitle title="Hidden members" />
            {snapshot?.blocks.length ? snapshot.blocks.map((block) => <View key={block.id} style={[ui.card, s.blockRow]}><View><Text style={s.postTitle}>Member hidden</Text><Text style={s.smallMeta}>Since {formatDate(block.created_at)}</Text></View><ActionButton label="Unhide" variant="quiet" compact disabled={busy} onPress={() => supabase ? void runAction(() => unblockCommunityAuthor(supabase!, block.id), 'Member unhidden.') : undefined} /></View>) : <EmptyState title="No members hidden" detail="Members you hide will no longer appear in your community feed." />}
          </View> : <View style={ui.card}><Text style={s.bodyText}>Sign in to manage your reports and hidden members.</Text><ActionButton label="Sign in" onPress={onSignIn} compact /></View>}
          {canModerate ? <View>
            <SectionTitle title="Moderation queue" />
            {snapshot?.moderationQueue.length ? snapshot.moderationQueue.map((item) => (
              <View key={`${item.content_type}-${item.content_id}`} style={[ui.card, s.moderationCard]}>
                <View style={s.pollHeader}><Tag tone="warning">PENDING {item.content_type.toUpperCase()}</Tag><Text style={s.smallMeta}>{core.schools.find((entry) => entry.id === item.school_id)?.short_name || core.schools.find((entry) => entry.id === item.school_id)?.name || 'School'}</Text></View>
                <Text style={s.postTitle}>{item.title}</Text><Text style={s.postBody}>{item.body}</Text><Text style={s.smallMeta}>{formatDate(item.created_at)}</Text>
                <View style={s.modActions}>
                  <ActionButton label="Approve" compact onPress={() => supabase ? void runAction(() => moderateCommunityItem(supabase!, item.content_type, item.content_id, 'approve'), 'Item approved and published.') : undefined} disabled={busy} />
                  <ActionButton label="Reject" variant="danger" compact onPress={() => supabase ? void runAction(() => moderateCommunityItem(supabase!, item.content_type, item.content_id, 'reject'), 'Submission rejected.') : undefined} disabled={busy} />
                  {item.content_type === 'poll' ? <ActionButton label="Close poll" variant="secondary" compact onPress={() => supabase ? void runAction(() => moderateCommunityItem(supabase!, 'poll', item.content_id, 'close'), 'Poll closed.') : undefined} disabled={busy} /> : null}
                </View>
              </View>
            )) : <EmptyState title="Queue is clear" detail="New posts, replies, and polls will wait here until reviewed." />}
            <SectionTitle title="Open reports" />
            {snapshot?.reportsQueue.length ? snapshot.reportsQueue.map((report) => (
              <View key={report.report_id} style={[ui.card, s.moderationCard]}>
                <View style={s.pollHeader}><Tag tone="warning">{REPORT_REASONS.find((item) => item.value === report.reason)?.label ?? report.reason}</Tag><Text style={s.smallMeta}>{report.content_type.toUpperCase()} · {formatDate(report.created_at)}</Text></View>
                <Text style={s.postTitle}>{report.target_title}</Text><Text style={s.postBody}>{report.target_body}</Text>{report.details ? <Text style={s.smallMeta}>Reporter context: {report.details}</Text> : null}
                <View style={s.modActions}>
                  <ActionButton label="Dismiss report" variant="quiet" compact onPress={() => supabase ? void runAction(() => resolveCommunityReport(supabase!, report.report_id, 'dismiss'), 'Report dismissed.') : undefined} disabled={busy} />
                  <ActionButton label="Review" variant="secondary" compact onPress={() => supabase ? void runAction(() => resolveCommunityReport(supabase!, report.report_id, 'review'), 'Report marked reviewed.') : undefined} disabled={busy} />
                  <ActionButton label="Hide content" variant="danger" compact onPress={() => supabase ? void runAction(() => resolveCommunityReport(supabase!, report.report_id, 'hide_reported_content'), 'Reported content hidden and recorded.') : undefined} disabled={busy} />
                </View>
              </View>
            )) : <EmptyState title="No open reports" detail="Member reports appear here for moderator review." />}
          </View> : null}
        </View>
      ) : null}
      {busy ? <View style={s.busyRow}><ActivityIndicator color={palette.accent} /></View> : null}
    </ScrollPage>
  );
}

const t = (fontSize: number, color: string = palette.text, fontWeight: TextStyle['fontWeight'] = '400'): TextStyle => ({ fontSize, color, fontWeight });
const card: ViewStyle = { backgroundColor: palette.surface, borderRadius: 20, padding: 16, gap: 10 };
const row: ViewStyle = { flexDirection: 'row', alignItems: 'center', gap: 10 };
const between: ViewStyle = { ...row, justifyContent: 'space-between' };
const line: ViewStyle = { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#48484A' };

export const communityStyles = StyleSheet.create({
  backLink: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  backText: t(15, palette.accentHot, '600'),
  chipWrap: { flexDirection: 'row', gap: 8 },
  reportChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 22, backgroundColor: palette.surfaceRaised },
  chipActive: { backgroundColor: palette.text },
  chipText: t(15, palette.silver, '600'),
  chipTextActive: { color: '#000000' },
  schoolBanner: { ...card, ...row, flexWrap: 'wrap' },
  schoolBannerText: { flex: 1, minWidth: 140, gap: 2 },
  schoolName: t(24, palette.text, '800'),
  schoolCity: t(13, palette.muted),
  refreshRow: between,
  refreshText: { ...t(15, palette.accentHot, '600'), paddingVertical: 12, paddingLeft: 8 },
  safetyCaption: { ...t(12, palette.muted), flex: 1 },
  sectionStack: { gap: 24 },
  listStack: { gap: 12 },
  gridRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
  gridCell: { width: '48.8%', marginBottom: 12 },
  cardGap: { marginBottom: 12, gap: 10 },
  emptyInline: t(13, palette.muted),
  recordSummary: { ...card, ...between, flexWrap: 'wrap' },
  recordNumber: { ...t(34, palette.text, '800'), fontVariant: ['tabular-nums'] },
  recordLabel: t(11, palette.muted, '600'),
  filterBlock: { gap: 8 },
  miniLabel: t(12, palette.muted, '600'),
  gameRow: { ...row, minHeight: 60, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#48484A' },
  gameDateBlock: { width: 68 },
  gameDate: t(13, palette.silver, '600'),
  gameDateSub: { ...t(11, palette.muted), marginTop: 2 },
  gameDetails: { flex: 1, minWidth: 0, gap: 2 },
  gameOpponent: t(15, palette.text, '600'),
  gameMeta: t(12, palette.muted),
  gameResultBlock: { maxWidth: 110, alignItems: 'flex-end' },
  gameScore: { ...t(13, palette.silver, '700'), textAlign: 'right', fontVariant: ['tabular-nums'] },
  resultBadge: { fontSize: 12, fontWeight: '700', marginTop: 2 },
  winText: { color: palette.green },
  lossText: { color: palette.accentHot },
  rivalRecord: t(15, palette.silver, '600'),
  postTitle: { ...t(17, palette.text, '600'), lineHeight: 22, flexShrink: 1 },
  postBody: { ...t(15, palette.silver), lineHeight: 22 },
  smallMeta: { ...t(12, palette.muted), lineHeight: 17 },
  bracketText: { ...t(12, palette.muted), lineHeight: 17, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },
  safetyNote: { ...card, gap: 6 },
  safetyTitle: t(17, palette.text, '600'),
  safetyText: { ...t(13, palette.muted), lineHeight: 19 },
  signInCard: card,
  bodyText: { ...t(15, palette.muted), lineHeight: 21 },
  formStack: { gap: 14 },
  pollHeader: between,
  pollOption: { minHeight: 48, justifyContent: 'center', padding: 14, borderRadius: 14, borderWidth: 1, borderColor: 'transparent', backgroundColor: palette.surfaceRaised },
  pollOptionSelected: { borderColor: palette.accent, backgroundColor: palette.accentSoft },
  pollOptionTop: between,
  pollOptionLabel: { ...t(15, palette.text, '600'), flex: 1 },
  pollPercent: t(13, palette.silver, '600'),
  actionLine: { ...line, ...row, flexWrap: 'wrap', gap: 20 },
  textAction: { minHeight: 44, justifyContent: 'center' },
  textActionLabel: t(13, palette.muted, '600'),
  selectedAction: { color: palette.green },
  comment: { marginTop: 8, paddingLeft: 12, borderLeftWidth: 2, borderLeftColor: '#48484A', gap: 6 },
  commentBody: { ...t(15, palette.silver), lineHeight: 21 },
  replyForm: { ...line, paddingTop: 12, gap: 10 },
  reportForm: { padding: 12, borderRadius: 14, backgroundColor: palette.surfaceRaised, gap: 10 },
  message: { ...t(13, '#B9F2C9'), lineHeight: 18, padding: 14, borderRadius: 14, backgroundColor: '#10291A' },
  errorMessage: { color: '#FFC7C3', backgroundColor: palette.accentSoft },
  blockRow: { ...between, marginBottom: 8 },
  moderationCard: { gap: 10, marginBottom: 12 },
  modActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  busyRow: { ...row, justifyContent: 'center', paddingVertical: 8 },
});

const s = communityStyles;
