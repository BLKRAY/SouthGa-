import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import type { TextStyle, ViewStyle } from 'react-native';
import type { User } from '@supabase/supabase-js';
import { ActionButton, EmptyState, Field, LoadingState, ScrollPage, SectionTitle, Tag, formatDate, palette, styles as ui } from './components';
import { Alert } from './lib/confirm';
import { supabase } from './lib/supabase';
import {
  EDITORIAL_AI_TASKS,
  createArticleDraftFromAI,
  deleteEditorialVoicePreset,
  fetchEditorialAIConfiguration,
  fetchEditorialAIDrafts,
  fetchEditorialAIUsageReport,
  fetchEditorialVoicePresets,
  generateEditorialAIDraft,
  reviewEditorialAIDraft,
  saveEditorialVoicePreset,
  updateEditorialAIDraftSources,
} from './lib/editorial-ai';
import type {
  EditorialAIDraft,
  EditorialAISourceLink,
  EditorialAITask,
  EditorialAIUsageEntry,
  EditorialVoicePreset,
} from './lib/editorial-ai';

const staffRoles = ['owner', 'admin', 'editor'];
const taskName = (task: EditorialAITask) => EDITORIAL_AI_TASKS.find((item) => item.id === task)?.label ?? 'Editorial draft';
const todayIso = () => new Date().toISOString().slice(0, 10);
const daysAgoIso = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
const formatNumber = (value: number) => new Intl.NumberFormat('en-US').format(value);
const outcomeLabel = (outcome: string) => outcome.replaceAll('_', ' ');

function readSourceLink(label: string, url: string): { link?: EditorialAISourceLink; error?: string } {
  const cleanLabel = label.trim();
  const cleanUrl = url.trim();
  if (cleanLabel.length < 1 || cleanLabel.length > 100) return { error: 'Add a short source label (1 to 100 characters).' };
  if (!cleanUrl || cleanUrl.length > 2000) return { error: 'Enter an HTTPS source URL.' };
  try {
    const parsed = new URL(cleanUrl);
    if (parsed.protocol !== 'https:' || !parsed.hostname || /\s/.test(cleanUrl)) return { error: 'Source links must use valid HTTPS URLs.' };
  } catch {
    return { error: 'Source links must use valid HTTPS URLs.' };
  }
  return { link: { label: cleanLabel, url: cleanUrl } };
}

function TaskChip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: active }} onPress={onPress} style={[s.taskChip, active && s.taskChipActive]}>
      <Text style={[s.taskChipText, active && s.taskChipTextActive]}>{label}</Text>
    </Pressable>
  );
}

export function EditorialAIScreen({ user, role, onBack, onOpenArticleDraft }: {
  user: User;
  role?: string | null;
  onBack: () => void;
  onOpenArticleDraft: (slug: string) => void;
}) {
  const [task, setTask] = useState<EditorialAITask>('headline');
  const [sourceMaterial, setSourceMaterial] = useState('');
  const [direction, setDirection] = useState('');
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [configurationMessage, setConfigurationMessage] = useState('');
  const [drafts, setDrafts] = useState<EditorialAIDraft[]>([]);
  const [presets, setPresets] = useState<EditorialVoicePreset[]>([]);
  const [presetName, setPresetName] = useState('');
  const [selectedPresetId, setSelectedPresetId] = useState<string | undefined>();
  const [presetBusy, setPresetBusy] = useState(false);
  const [newLinks, setNewLinks] = useState<EditorialAISourceLink[]>([]);
  const [linkLabel, setLinkLabel] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkError, setLinkError] = useState('');
  const [draftSourceEditors, setDraftSourceEditors] = useState<Record<string, { open: boolean; label: string; url: string; error: string }>>({});
  const [usageRows, setUsageRows] = useState<EditorialAIUsageEntry[]>([]);
  const [usageFrom, setUsageFrom] = useState(() => daysAgoIso(30));
  const [usageTo, setUsageTo] = useState(() => todayIso());
  const [usageLoading, setUsageLoading] = useState(false);
  const [usageError, setUsageError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const authorized = staffRoles.includes(role ?? '');
  const isOwner = role === 'owner';

  const load = useCallback(async () => {
    if (!supabase || !authorized) {
      setConfigured(false);
      setConfigurationMessage('Sign in with an owner, editor, or administrator account to use this private workspace.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const status = await fetchEditorialAIConfiguration(supabase);
      setConfigured(status.configured);
      setConfigurationMessage(status.message);
    } catch (caught) {
      setConfigured(false);
      setConfigurationMessage(caught instanceof Error ? caught.message : 'The AI service status could not be loaded.');
    }
    try {
      setDrafts(await fetchEditorialAIDrafts(supabase));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Saved editorial drafts could not be loaded.');
    }
    try {
      setPresets(await fetchEditorialVoicePresets(supabase));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Editorial voice presets could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [authorized]);

  useEffect(() => { void load(); }, [load]);

  const loadUsage = useCallback(async (filters: { from: string; to: string }) => {
    if (!supabase || !isOwner) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(filters.from) || !/^\d{4}-\d{2}-\d{2}$/.test(filters.to)) {
      setUsageError('Use YYYY-MM-DD dates for the report range.');
      return;
    }
    if (filters.from > filters.to) {
      setUsageError('The start date must be on or before the end date.');
      return;
    }
    setUsageLoading(true);
    setUsageError('');
    try {
      setUsageRows(await fetchEditorialAIUsageReport(supabase, filters));
    } catch (caught) {
      setUsageError(caught instanceof Error ? caught.message : 'The AI usage report could not be loaded.');
    } finally {
      setUsageLoading(false);
    }
  }, [isOwner]);

  useEffect(() => {
    if (authorized && isOwner) void loadUsage({ from: daysAgoIso(30), to: todayIso() });
  }, [authorized, isOwner, loadUsage]);

  const usageSummary = useMemo(() => {
    const total = usageRows.length;
    const successes = usageRows.filter((row) => row.outcome === 'success').length;
    const promptTokens = usageRows.reduce((sum, row) => sum + row.prompt_tokens, 0);
    const completionTokens = usageRows.reduce((sum, row) => sum + row.completion_tokens, 0);
    const totalTokens = usageRows.reduce((sum, row) => sum + row.total_tokens, 0);
    const editors = new Set(usageRows.map((row) => row.user_id).filter(Boolean)).size;
    const taskMap = new Map<string, { count: number; tokens: number; failures: number }>();
    const providerMap = new Map<string, { count: number; tokens: number }>();
    for (const row of usageRows) {
      const taskEntry = taskMap.get(row.task) ?? { count: 0, tokens: 0, failures: 0 };
      taskEntry.count += 1;
      taskEntry.tokens += row.total_tokens;
      if (row.outcome !== 'success') taskEntry.failures += 1;
      taskMap.set(row.task, taskEntry);
      const key = `${row.provider} · ${row.model}`;
      const providerEntry = providerMap.get(key) ?? { count: 0, tokens: 0 };
      providerEntry.count += 1;
      providerEntry.tokens += row.total_tokens;
      providerMap.set(key, providerEntry);
    }
    return {
      total,
      successRate: total ? Math.round((successes / total) * 100) : 0,
      promptTokens,
      completionTokens,
      totalTokens,
      editors,
      tasks: [...taskMap.entries()].map(([name, value]) => ({ name, ...value })).sort((a, b) => b.count - a.count),
      providers: [...providerMap.entries()].map(([name, value]) => ({ name, ...value })).sort((a, b) => b.count - a.count),
      recent: usageRows.slice(0, 15),
    };
  }, [usageRows]);

  const generate = async () => {
    if (!supabase || !configured || busy) return;
    const material = sourceMaterial.trim();
    if (material.length < 10) {
      setError('Add at least 10 characters of supplied source material before generating a draft.');
      return;
    }
    setBusy(true); setError(''); setNotice('');
    try {
      const draft = await generateEditorialAIDraft(supabase, {
        task, sourceMaterial: material, direction: direction.trim(), sourceLinks: newLinks,
      });
      setDrafts((current) => [draft, ...current.filter((item) => item.id !== draft.id)].slice(0, 50));
      setSourceMaterial(''); setDirection(''); setNewLinks([]); setLinkLabel(''); setLinkUrl(''); setLinkError('');
      setNotice('AI-generated draft saved privately with its source links. It needs human editorial approval before it can enter the newsroom.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The AI draft could not be generated.');
      const errorText = caught instanceof Error ? caught.message.toLowerCase() : '';
      if (errorText.includes('configured') || errorText.includes('not connected') || errorText.includes('no ai provider is connected')) {
        setConfigured(false);
        setConfigurationMessage('Provider credentials are missing or invalid. Add AI_API_KEY in Supabase Edge Function secrets.');
      }
    } finally { setBusy(false); }
  };

  const addNewLink = () => {
    const parsed = readSourceLink(linkLabel, linkUrl);
    if (parsed.error || !parsed.link) { setLinkError(parsed.error ?? 'Enter a valid source link.'); return; }
    if (newLinks.length >= 12) { setLinkError('Attach no more than 12 source links to a draft.'); return; }
    setNewLinks((current) => [...current, parsed.link!]);
    setLinkLabel(''); setLinkUrl(''); setLinkError('');
  };

  const selectPreset = (preset: EditorialVoicePreset) => {
    setSelectedPresetId(preset.id);
    setPresetName(preset.name);
    setDirection(preset.direction);
    setNotice(`“${preset.name}” filled the editorial direction field. Supplied source material was not changed.`);
  };

  const savePreset = async () => {
    if (!supabase || !authorized || presetBusy) return;
    setPresetBusy(true); setError(''); setNotice('');
    try {
      const saved = await saveEditorialVoicePreset(supabase, user.id, { id: selectedPresetId, name: presetName, direction });
      setPresets(await fetchEditorialVoicePresets(supabase));
      setSelectedPresetId(saved.id); setPresetName(saved.name);
      setNotice(selectedPresetId ? 'Editorial voice preset renamed and updated.' : 'Editorial voice preset saved.');
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'The voice preset could not be saved.';
      setError(message.toLowerCase().includes('duplicate') ? 'A preset with that name already exists. Choose another name.' : message);
    } finally { setPresetBusy(false); }
  };

  const removePreset = () => {
    const selected = presets.find((preset) => preset.id === selectedPresetId);
    if (!supabase || !selected) return;
    Alert.alert('Delete this voice preset?', `“${selected.name}” will be removed from your reusable editorial presets.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete preset', style: 'destructive', onPress: () => {
        setPresetBusy(true); setError('');
        void deleteEditorialVoicePreset(supabase!, selected.id)
          .then(async () => {
            setPresets(await fetchEditorialVoicePresets(supabase!));
            setSelectedPresetId(undefined); setPresetName('');
            setNotice('Editorial voice preset deleted.');
          })
          .catch((caught) => setError(caught instanceof Error ? caught.message : 'The voice preset could not be deleted.'))
          .finally(() => setPresetBusy(false));
      } },
    ]);
  };

  const persistDraftLinks = async (draft: EditorialAIDraft, links: EditorialAISourceLink[]): Promise<boolean> => {
    if (!supabase) return false;
    setBusy(true); setError(''); setNotice('');
    try {
      await updateEditorialAIDraftSources(supabase, draft.id, links);
      setDrafts((current) => current.map((item) => item.id === draft.id ? { ...item, source_links: links } : item));
      setNotice('Draft source links updated privately.');
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The draft source links could not be updated.');
      return false;
    } finally { setBusy(false); }
  };

  const addDraftLink = async (draft: EditorialAIDraft) => {
    const editor = draftSourceEditors[draft.id];
    if (!editor) return;
    const parsed = readSourceLink(editor.label, editor.url);
    if (parsed.error || !parsed.link) {
      setDraftSourceEditors((current) => ({ ...current, [draft.id]: { ...editor, error: parsed.error ?? 'Enter a valid source link.' } }));
      return;
    }
    if (draft.source_links.length >= 12) {
      setDraftSourceEditors((current) => ({ ...current, [draft.id]: { ...editor, error: 'Attach no more than 12 source links to a draft.' } }));
      return;
    }
    const saved = await persistDraftLinks(draft, [...draft.source_links, parsed.link]);
    if (saved) setDraftSourceEditors((current) => ({ ...current, [draft.id]: { open: true, label: '', url: '', error: '' } }));
  };

  const removeDraftLink = async (draft: EditorialAIDraft, index: number) => {
    const editor = draftSourceEditors[draft.id];
    const saved = await persistDraftLinks(draft, draft.source_links.filter((_, itemIndex) => itemIndex !== index));
    if (saved && editor) setDraftSourceEditors((current) => ({ ...current, [draft.id]: { ...editor, error: '' } }));
  };

  const decide = (draft: EditorialAIDraft, decision: 'approved' | 'rejected') => {
    const label = decision === 'approved' ? 'Approve for editorial use?' : 'Reject this AI-generated draft?';
    const detail = decision === 'approved'
      ? 'A human editor is approving this draft for newsroom use. Publication still requires the existing newsroom review and approval workflow.'
      : 'This draft will remain private and cannot be turned into a newsroom story.';
    Alert.alert(label, detail, [
      { text: 'Cancel', style: 'cancel' },
      { text: decision === 'approved' ? 'Approve draft' : 'Reject draft', style: decision === 'rejected' ? 'destructive' : 'default', onPress: () => {
        const client = supabase;
        if (!client) return;
        setBusy(true); setError('');
        void reviewEditorialAIDraft(client, draft.id, decision)
          .then(async () => {
            setNotice(decision === 'approved' ? 'Human editorial approval recorded.' : 'AI draft rejected.');
            setDrafts(await fetchEditorialAIDrafts(client));
          })
          .catch((caught) => setError(caught instanceof Error ? caught.message : 'Editorial review could not be saved.'))
          .finally(() => setBusy(false));
      } },
    ]);
  };

  const openNewsroomDraft = async (draft: EditorialAIDraft) => {
    if (!supabase || busy) return;
    if (draft.status !== 'approved') {
      setError('A human editor must approve this AI-generated draft before it can enter the newsroom.');
      return;
    }
    setBusy(true); setError('');
    try {
      if (draft.article_id && draft.article_slug) {
        onOpenArticleDraft(draft.article_slug);
        return;
      }
      const article = await createArticleDraftFromAI(supabase, draft);
      setDrafts((current) => current.map((item) => item.id === draft.id ? { ...item, article_id: article.id, article_slug: article.slug } : item));
      onOpenArticleDraft(article.slug);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The newsroom draft could not be created.');
    } finally { setBusy(false); }
  };

  if (!authorized) {
    return <ScrollPage><ActionButton label="‹  Back" variant="quiet" compact onPress={onBack} /><EmptyState title="Editorial staff only" detail="SouthGa AI is private to owner, editor, and administrator accounts. The server checks this permission on every request." /></ScrollPage>;
  }

  return (
    <ScrollPage>
      <ActionButton label="‹  Back" variant="quiet" compact onPress={onBack} />
      <View style={s.heading}>
        <Text style={ui.eyebrow}>PRIVATE EDITORIAL WORKSPACE</Text>
        <Text style={ui.screenTitle}>SouthGa AI</Text>
        <Text style={ui.screenSubtitle}>Create starting points from supplied facts. Every output is labelled as AI-generated and remains private until a human editor approves it.</Text>
      </View>
      <View style={s.statusCard}>
        <View style={s.statusRow}>
          <Text style={s.cardTitle}>AI provider</Text>
          <Tag tone={configured ? 'success' : 'warning'}>{configured ? 'CONNECTED' : 'NOT CONNECTED'}</Tag>
        </View>
        <Text style={s.bodyCopy}>{configurationMessage || 'Checking server-side provider configuration…'}</Text>
        {!configured ? <Text style={s.meta}>Generation is disabled until the provider endpoint, API key, and model are configured as Supabase Edge Function secrets. No provider key is stored in this app.</Text> : null}
      </View>
      <View style={s.card}>
        <SectionTitle title="Create a private draft" />
        <Text style={s.fieldLabel}>EDITORIAL TASK</Text>
        <View style={s.taskGrid}>
          {EDITORIAL_AI_TASKS.map((item) => <TaskChip key={item.id} label={item.label} active={task === item.id} onPress={() => setTask(item.id)} />)}
        </View>
        <View style={s.presetBox}>
          <View style={s.presetHeader}>
            <Text style={s.fieldLabel}>EDITORIAL VOICE PRESETS</Text>
            <Text style={s.meta}>{presets.length} saved</Text>
          </View>
          <Text style={s.meta}>Choose a preset to fill the editorial direction field. Supplied source material stays unchanged, and every draft still needs human approval.</Text>
          {presets.length ? (
            <View style={s.presetChips}>
              {presets.map((preset) => (
                <Pressable key={preset.id} accessibilityRole="button" accessibilityState={{ selected: selectedPresetId === preset.id }} onPress={() => selectPreset(preset)} style={[s.presetChip, selectedPresetId === preset.id && s.presetChipActive]}>
                  <Text style={[s.presetChipText, selectedPresetId === preset.id && s.presetChipTextActive]}>{preset.name}</Text>
                </Pressable>
              ))}
            </View>
          ) : <Text style={s.meta}>No presets saved yet. Write a direction below and save it for reuse.</Text>}
          <Field label="PRESET NAME" value={presetName} onChangeText={setPresetName} placeholder="Friday night recap voice" maxLength={80} />
          <View style={s.presetActions}>
            <ActionButton label={presetBusy ? 'Saving…' : selectedPresetId ? 'Save / rename preset' : 'Save preset'} variant="secondary" compact onPress={() => void savePreset()} disabled={presetBusy || !presetName.trim() || !direction.trim()} />
            {selectedPresetId ? <ActionButton label="Delete preset" variant="danger" compact onPress={removePreset} disabled={presetBusy} /> : null}
            {selectedPresetId ? <ActionButton label="New preset" variant="quiet" compact onPress={() => { setSelectedPresetId(undefined); setPresetName(''); }} disabled={presetBusy} /> : null}
          </View>
        </View>
        <Field label="SUPPLIED VERIFIED SOURCE MATERIAL" value={sourceMaterial} onChangeText={setSourceMaterial} placeholder="Paste verified game data, scores, schedule details, statistics, or editorial notes…" multiline maxLength={8000} />
        <Field label="EDITORIAL DIRECTION · OPTIONAL" value={direction} onChangeText={setDirection} placeholder="Tone, audience, length, or organization…" multiline maxLength={1000} />
        <View style={s.sourceLinkBox}>
          <Text style={s.fieldLabel}>SOURCE LINKS · OPTIONAL</Text>
          <Text style={s.meta}>Add up to 12 private citations with a short label and an HTTPS link. Links are stored with the draft and are never treated as verified evidence.</Text>
          {newLinks.map((link, index) => (
            <View key={`${link.url}-${index}`} style={s.linkRow}>
              <View style={s.linkCopy}>
                <Text style={s.linkLabel}>{link.label}</Text>
                <Text selectable numberOfLines={2} style={s.linkUrl}>{link.url}</Text>
              </View>
              <Pressable accessibilityRole="button" onPress={() => setNewLinks((current) => current.filter((_, itemIndex) => itemIndex !== index))} style={s.removeLink}><Text style={s.removeText}>REMOVE</Text></Pressable>
            </View>
          ))}
          <View style={s.linkFields}>
            <Field label="SOURCE LABEL" value={linkLabel} onChangeText={setLinkLabel} placeholder="Official box score" maxLength={100} />
            <Field label="HTTPS SOURCE URL" value={linkUrl} onChangeText={setLinkUrl} placeholder="https://…" autoCapitalize="none" maxLength={2000} />
          </View>
          <ActionButton label="Add source link" variant="secondary" compact onPress={addNewLink} disabled={busy || !linkLabel.trim() || !linkUrl.trim()} />
          {linkError ? <Text accessibilityRole="alert" style={s.errorText}>{linkError}</Text> : null}
        </View>
        <Text style={s.meta}>For recaps, analysis, and rankings, supply the verified facts to use. The assistant must flag missing information instead of inventing it. Do not include private student or personal information.</Text>
        {error ? <Text accessibilityRole="alert" style={s.errorText}>{error}</Text> : null}
        {notice ? <Text accessibilityLiveRegion="polite" style={s.noticeText}>{notice}</Text> : null}
        <ActionButton label={busy ? 'Working…' : 'Generate AI draft'} onPress={() => void generate()} disabled={busy || configured !== true || sourceMaterial.trim().length < 10} />
        {busy ? <View style={s.busy}><ActivityIndicator color={palette.accent} /><Text style={s.meta}>Checking permissions and generating privately…</Text></View> : null}
      </View>
      <View>
        <SectionTitle title={`Private AI drafts · ${drafts.length}`} action="REFRESH" onAction={() => void load()} />
        {loading ? <LoadingState label="Loading private editorial drafts…" /> : error && drafts.length === 0 ? <EmptyState title="Drafts could not be loaded" detail={error} action="Retry" onAction={() => void load()} /> : drafts.length ? drafts.map((draft) => {
          const editor = draftSourceEditors[draft.id] ?? { open: false, label: '', url: '', error: '' };
          return (
            <View key={draft.id} style={s.draftCard}>
              <View style={s.statusRow}>
                <View style={s.draftHeading}><Text style={s.cardTitle}>{taskName(draft.task)}</Text><Text style={s.meta}>Created {formatDate(draft.created_at)}</Text></View>
                <Tag tone={draft.status === 'approved' ? 'success' : draft.status === 'pending_review' ? 'warning' : 'neutral'}>{draft.status === 'pending_review' ? 'NEEDS REVIEW' : draft.status.toUpperCase()}</Tag>
              </View>
              <Text style={s.generatedLabel}>{draft.status === 'pending_review' ? 'AI-GENERATED · HUMAN REVIEW REQUIRED' : draft.status === 'approved' ? 'AI-GENERATED · HUMAN APPROVAL RECORDED' : 'AI-GENERATED · REJECTED'}</Text>
              {draft.reviewed_at ? <Text style={s.meta}>Reviewed {formatDate(draft.reviewed_at)}</Text> : null}
              <Text selectable style={s.generatedContent}>{draft.generated_content}</Text>
              <Text style={s.sourceHeading}>SUPPLIED SOURCE MATERIAL</Text>
              <Text selectable style={s.sourceContent}>{draft.source_material}</Text>
              <Text style={s.sourceHeading}>SOURCE LINKS · CITATIONS ONLY, NOT VERIFIED EVIDENCE</Text>
              {draft.source_links.length ? draft.source_links.map((link, index) => (
                <View key={`${draft.id}-link-${index}`} style={s.linkRow}>
                  <View style={s.linkCopy}>
                    <Text style={s.linkLabel}>{link.label}</Text>
                    <Text selectable numberOfLines={2} style={s.linkUrl}>{link.url}</Text>
                  </View>
                  {draft.status === 'pending_review' && editor.open ? (
                    <Pressable accessibilityRole="button" onPress={() => void removeDraftLink(draft, index)} style={s.removeLink} disabled={busy}>
                      <Text style={s.removeText}>REMOVE</Text>
                    </Pressable>
                  ) : null}
                </View>
              )) : <Text style={s.meta}>No source links attached to this draft.</Text>}
              {draft.status === 'pending_review' ? (
                <View style={s.draftSourceEditor}>
                  <ActionButton
                    label={editor.open ? 'Close source link editor' : 'Add or remove source links'}
                    variant="quiet"
                    compact
                    onPress={() => setDraftSourceEditors((current) => ({ ...current, [draft.id]: { ...editor, open: !editor.open, error: '' } }))}
                    disabled={busy}
                  />
                  {editor.open ? (
                    <View style={s.draftSourceForm}>
                      <View style={s.linkFields}>
                        <Field label="SOURCE LABEL" value={editor.label} onChangeText={(value) => setDraftSourceEditors((current) => ({ ...current, [draft.id]: { ...editor, label: value, error: '' } }))} placeholder="Official box score" maxLength={100} />
                        <Field label="HTTPS SOURCE URL" value={editor.url} onChangeText={(value) => setDraftSourceEditors((current) => ({ ...current, [draft.id]: { ...editor, url: value, error: '' } }))} placeholder="https://…" autoCapitalize="none" maxLength={2000} />
                      </View>
                      {editor.error ? <Text accessibilityRole="alert" style={s.errorText}>{editor.error}</Text> : null}
                      <ActionButton label="Add source link to draft" variant="secondary" compact onPress={() => void addDraftLink(draft)} disabled={busy || !editor.label.trim() || !editor.url.trim()} />
                    </View>
                  ) : null}
                </View>
              ) : null}
              {draft.status === 'pending_review' ? <View style={s.actionRow}>
                <ActionButton label="Approve for editorial use" compact onPress={() => decide(draft, 'approved')} disabled={busy} />
                <ActionButton label="Reject" variant="danger" compact onPress={() => decide(draft, 'rejected')} disabled={busy} />
              </View> : null}
              {draft.status === 'approved' ? <ActionButton label={busy ? 'Opening…' : draft.article_id ? 'Open newsroom draft' : 'Create newsroom draft'} variant="secondary" compact onPress={() => void openNewsroomDraft(draft)} disabled={busy} /> : null}
              {draft.status === 'rejected' ? <Text style={s.meta}>Rejected drafts cannot be used to create newsroom content.</Text> : null}
            </View>
          );
        }) : <EmptyState title="No private drafts yet" detail="Choose a task, supply source material, and generate a draft. Drafts stay in this staff-only workspace until reviewed." />}
      </View>
      {isOwner ? (
        <View>
          <SectionTitle title="AI usage report" action={usageLoading ? 'LOADING…' : 'REFRESH'} onAction={() => void loadUsage({ from: usageFrom, to: usageTo })} />
          <View style={s.card}>
            <Text style={s.cardTitle}>Owner-only request and token report</Text>
            <Text style={s.bodyCopy}>Recorded request counts, task types, provider/model identifiers, outcomes, and provider-reported token totals. API keys and prompt text are never stored in this usage log.</Text>
            <View style={s.dateRow}>
              <View style={s.dateField}><Field label="FROM · YYYY-MM-DD" value={usageFrom} onChangeText={setUsageFrom} placeholder="2026-01-01" autoCapitalize="none" maxLength={10} /></View>
              <View style={s.dateField}><Field label="TO · YYYY-MM-DD" value={usageTo} onChangeText={setUsageTo} placeholder="2026-12-31" autoCapitalize="none" maxLength={10} /></View>
            </View>
            <ActionButton label={usageLoading ? 'Loading…' : 'Apply date filter'} variant="secondary" compact onPress={() => void loadUsage({ from: usageFrom, to: usageTo })} disabled={usageLoading} />
            {usageError ? <Text accessibilityRole="alert" style={s.errorText}>{usageError}</Text> : null}
            {usageLoading ? <LoadingState label="Loading the owner-only AI usage report…" /> : (
              <>
                <View style={s.metricGrid}>
                  <View style={s.metricCard}><Text style={s.metricValue}>{formatNumber(usageSummary.total)}</Text><Text style={s.metricLabel}>REQUESTS</Text></View>
                  <View style={s.metricCard}><Text style={s.metricValue}>{usageSummary.successRate}%</Text><Text style={s.metricLabel}>SUCCESS RATE</Text></View>
                  <View style={s.metricCard}><Text style={s.metricValue}>{formatNumber(usageSummary.totalTokens)}</Text><Text style={s.metricLabel}>TOTAL TOKENS</Text></View>
                  <View style={s.metricCard}><Text style={s.metricValue}>{formatNumber(usageSummary.editors)}</Text><Text style={s.metricLabel}>ACTIVE EDITORS</Text></View>
                </View>
                <Text style={s.meta}>Prompt tokens: {formatNumber(usageSummary.promptTokens)} · Completion tokens: {formatNumber(usageSummary.completionTokens)}</Text>
                {usageSummary.total ? (
                  <>
                    <Text style={s.sourceHeading}>REQUESTS BY TASK</Text>
                    {usageSummary.tasks.map((item) => (
                      <View key={item.name} style={s.breakdownRow}>
                        <View style={s.breakdownCopy}><Text style={s.breakdownLabel}>{taskName(item.name as EditorialAITask)}</Text><Text style={s.meta}>{item.failures ? `${item.failures} non-success · ` : ''}{formatNumber(item.tokens)} tokens</Text></View>
                        <Text style={s.breakdownValue}>{formatNumber(item.count)}</Text>
                      </View>
                    ))}
                    <Text style={s.sourceHeading}>PROVIDER & MODEL</Text>
                    {usageSummary.providers.map((item) => (
                      <View key={item.name} style={s.breakdownRow}>
                        <View style={s.breakdownCopy}><Text style={s.breakdownLabel}>{item.name}</Text><Text style={s.meta}>{formatNumber(item.tokens)} tokens</Text></View>
                        <Text style={s.breakdownValue}>{formatNumber(item.count)}</Text>
                      </View>
                    ))}
                    <Text style={s.sourceHeading}>RECENT ACTIVITY</Text>
                    {usageSummary.recent.map((entry) => (
                      <View key={entry.id} style={s.breakdownRow}>
                        <View style={s.breakdownCopy}>
                          <Text style={s.breakdownLabel}>{taskName(entry.task)} · {outcomeLabel(entry.outcome)}</Text>
                          <Text style={s.meta}>{formatDate(entry.request_at)} · {entry.provider} · {entry.model} · Editor {entry.user_id ? entry.user_id.slice(0, 8) : 'removed'}</Text>
                        </View>
                        <Text style={s.breakdownValue}>{formatNumber(entry.total_tokens)}</Text>
                      </View>
                    ))}
                  </>
                ) : <Text style={s.meta}>No AI requests were recorded in this date range.</Text>}
              </>
            )}
          </View>
        </View>
      ) : null}
    </ScrollPage>
  );
}

const t = (fontSize: number, color: string = palette.text, fontWeight: TextStyle['fontWeight'] = '400'): TextStyle => ({ fontSize, color, fontWeight });
const card: ViewStyle = { backgroundColor: palette.surface, borderRadius: 20, padding: 16, gap: 12 };
const inset: ViewStyle = { backgroundColor: palette.surfaceRaised, borderRadius: 14, padding: 12, gap: 10 };
const row: ViewStyle = { flexDirection: 'row', alignItems: 'center', gap: 10 };
const between: ViewStyle = { ...row, justifyContent: 'space-between' };
const wrap: ViewStyle = { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' };
const line: ViewStyle = { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#48484A' };
const chip: ViewStyle = { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 22, backgroundColor: palette.surfaceRaised };

export const editorialAIStyles = StyleSheet.create({
  heading: { gap: 2 },
  statusCard: card,
  statusRow: between,
  card,
  draftCard: { ...card, marginBottom: 12 },
  cardTitle: t(17, palette.text, '600'),
  bodyCopy: { ...t(15, palette.silver), lineHeight: 21 },
  meta: { ...t(12, palette.muted), lineHeight: 17 },
  fieldLabel: t(13, palette.muted, '600'),
  taskGrid: wrap,
  taskChip: chip,
  taskChipActive: { backgroundColor: palette.text },
  taskChipText: t(15, palette.silver, '600'),
  taskChipTextActive: { color: '#000000' },
  presetBox: { ...line, paddingTop: 16, gap: 10 },
  presetHeader: between,
  presetChips: wrap,
  presetChip: chip,
  presetChipActive: { backgroundColor: palette.text },
  presetChipText: t(15, palette.silver, '600'),
  presetChipTextActive: { color: '#000000' },
  presetActions: wrap,
  sourceLinkBox: { ...line, paddingTop: 16, gap: 10 },
  linkFields: { gap: 12 },
  linkRow: { ...inset, ...row },
  linkCopy: { flex: 1, minWidth: 0, gap: 2 },
  linkLabel: t(15, palette.text, '600'),
  linkUrl: t(12, palette.muted),
  removeLink: { minHeight: 44, minWidth: 60, alignItems: 'flex-end', justifyContent: 'center' },
  removeText: t(13, palette.accentHot, '600'),
  draftSourceEditor: { ...line, gap: 8, paddingTop: 8 },
  draftSourceForm: { gap: 12 },
  errorText: { ...t(13, palette.accentHot), lineHeight: 18 },
  noticeText: { ...t(13, palette.green), lineHeight: 18 },
  busy: { ...row, justifyContent: 'center' },
  draftHeading: { flex: 1, gap: 2 },
  generatedLabel: t(12, palette.gold, '600'),
  generatedContent: { ...t(17), lineHeight: 25 },
  sourceHeading: { ...t(13, palette.muted, '600'), marginTop: 4 },
  sourceContent: { ...t(13, palette.silver), lineHeight: 19, backgroundColor: palette.surfaceRaised, padding: 12, borderRadius: 14 },
  actionRow: wrap,
  dateRow: wrap,
  dateField: { flex: 1, minWidth: 140 },
  metricGrid: wrap,
  metricCard: { ...inset, flexGrow: 1, flexBasis: 130, minWidth: 130, gap: 2 },
  metricValue: { ...t(24, palette.text, '800'), fontVariant: ['tabular-nums'] },
  metricLabel: t(11, palette.muted, '600'),
  breakdownRow: { ...line, ...between, paddingVertical: 10 },
  breakdownCopy: { flex: 1, minWidth: 0, gap: 2 },
  breakdownLabel: { ...t(15, palette.text, '600'), textTransform: 'capitalize' },
  breakdownValue: { ...t(15, palette.silver, '700'), fontVariant: ['tabular-nums'] },
});

const s = editorialAIStyles;
