import { Platform } from 'react-native';
import { ClipInput, ClipPlayer, clipBase, uploadClip, bucket } from './watch-clips';
import { demoMode } from './lib/demo-data';

import React, { useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { User } from '@supabase/supabase-js';
import { ActionButton, EmptyState, Field, SectionTitle, Tag, formatDate, palette, styles as ui } from './components';
import { Alert } from './lib/confirm';
import {
  editorialSlug,
  saveArticle,
  saveVideo,
  setArticleStatus,
  setVideoRightsStatus,
  setVideoStatus,
  setVideoVisibility,
} from './lib/data';
import type { EditorialData } from './lib/data';
import { supabase } from './lib/supabase';
import { SponsorSlot } from './showcase';
import type { Article, AuthorProfile, EditorialStatus, Video, VideoRightsStatus, VideoVisibility } from './types';

const staffRoles = ['owner', 'admin', 'editor'];
const categoryNames = (items: string[]) => [...new Set(items.filter(Boolean))].sort((a, b) => a.localeCompare(b));
const articleDate = (article: Article) => article.published_at || article.created_at;
const videoDate = (video: Video) => video.published_at || video.created_at;
const isPublicArticle = (article: Article) => article.status === 'published' && Date.parse(articleDate(article)) <= Date.now();
const isPublicVideo = (video: Video) => video.status === 'published' && video.visibility === 'public'
  && video.rights_status === 'authorized' && Date.parse(videoDate(video)) <= Date.now();
const safeImage = (url: string | null | undefined) => Boolean(url && /^https?:\/\//i.test(url));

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

function Feedback({ message, tone = 'success' }: { message: string; tone?: 'success' | 'error' }) {
  if (!message) return null;
  return <Text accessibilityRole={tone === 'error' ? 'alert' : undefined} style={[s.feedback, tone === 'error' && s.feedbackError]}>{message}</Text>;
}

function StoryCard({ article, author, onOpen, onAuthor }: {
  article: Article;
  author?: AuthorProfile;
  onOpen: () => void;
  onAuthor?: () => void;
}) {
  return (
    <View style={s.storyCard}>
      <View style={s.storyBody}>
        <View style={s.tagRow}>
          <Tag tone={article.is_breaking ? 'live' : 'neutral'}>{article.is_breaking ? 'BREAKING' : article.category.toUpperCase()}</Tag>
          {article.status !== 'published' ? <Tag tone="warning">{article.status.toUpperCase()}</Tag> : null}
        </View>
        <Pressable accessibilityRole="button" onPress={onOpen}>
          <Text style={s.storyTitle}>{article.title}</Text>
        </Pressable>
        {article.excerpt ? <Text numberOfLines={3} style={s.storyExcerpt}>{article.excerpt}</Text> : null}
        <View style={s.metaRow}>
          <Text style={s.meta}>{article.author_name || author?.display_name || 'SouthGa+ staff'}</Text>
          <Text style={s.metaDot}>·</Text>
          <Text style={s.meta}>{formatDate(articleDate(article)).replace(/,/g, '')}</Text>
        </View>
        <View style={s.actionRow}>
          <ActionButton label="Read story" compact onPress={onOpen} />
          {onAuthor && author ? <ActionButton label="Author" compact variant="quiet" onPress={onAuthor} /> : null}
        </View>
      </View>
      {safeImage(article.cover_url) ? <Image source={{ uri: article.cover_url! }} style={s.storyImage} resizeMode="cover" /> : <View style={s.storyImageFallback}><Text style={s.imageMark}>SG+</Text></View>}
    </View>
  );
}

function ArticleEditor({ article, user, authorName, onCancel, onSaved }: {
  article?: Article;
  user: User | null;
  authorName: string;
  onCancel: () => void;
  onSaved: (slug: string) => void | Promise<void>;
}) {
  const [title, setTitle] = useState(article?.title ?? '');
  const [slug, setSlug] = useState(article?.slug ?? '');
  const [slugTouched, setSlugTouched] = useState(Boolean(article));
  const [excerpt, setExcerpt] = useState(article?.excerpt ?? '');
  const [body, setBody] = useState(article?.body ?? '');
  const [coverUrl, setCoverUrl] = useState(article?.cover_url ?? '');
  const [category, setCategory] = useState(article?.category ?? 'Football');
  const [featured, setFeatured] = useState(article?.is_featured ?? false);
  const [breaking, setBreaking] = useState(article?.is_breaking ?? false);
  const [publishAt, setPublishAt] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const updateTitle = (value: string) => {
    setTitle(value);
    if (!slugTouched) setSlug(editorialSlug(value));
  };

  const save = async (action: 'save' | 'review' | 'approve' | 'publish' | 'schedule') => {
    if (!supabase || !user) { setMessage('Sign in with an editorial account to save stories.'); return; }
    if (title.trim().length < 3) { setMessage('Add a headline of at least 3 characters.'); return; }
    if (body.trim().length < 20) { setMessage('Add a story body of at least 20 characters.'); return; }
    const cleanCover = coverUrl.trim();
    if (cleanCover && !/^https:\/\//i.test(cleanCover)) { setMessage('Cover images must use a valid HTTPS address.'); return; }
    let nextStatus: EditorialStatus = article?.status ?? 'draft';
    let nextPublishedAt: string | null = article?.published_at ?? null;
    if (action === 'review') { nextStatus = 'review'; nextPublishedAt = null; }
    if (action === 'approve') { nextStatus = 'approved'; nextPublishedAt = null; }
    if (action === 'publish') { nextStatus = 'published'; nextPublishedAt = new Date().toISOString(); }
    if (action === 'schedule') {
      const parsed = new Date(publishAt);
      if (!publishAt.trim() || Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now()) {
        setMessage('Enter a future ISO date and time, for example 2027-01-08T19:30:00-05:00.');
        return;
      }
      nextStatus = 'scheduled';
      nextPublishedAt = parsed.toISOString();
    }
    setBusy(true);
    setMessage('');
    try {
      const savedSlug = editorialSlug(slug || title);
      const articleId = await saveArticle(supabase, {
        title: title.trim(),
        slug: savedSlug,
        excerpt: excerpt.trim() || null,
        body: body.trim(),
        cover_url: cleanCover || null,
        category: category.trim() || 'News',
        author_id: article?.author_id ?? user.id,
        author_name: article?.author_name || authorName || user.email?.split('@')[0] || 'SouthGa+ Staff',
        status: nextStatus,
        is_featured: featured,
        is_breaking: breaking,
      }, article?.id);
      if (nextStatus !== article?.status || nextPublishedAt !== article?.published_at) {
        await setArticleStatus(supabase, articleId, nextStatus, nextPublishedAt);
      }
      await onSaved(savedSlug);
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : 'The story could not be saved.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={s.editorShell}>
      <BackLink label="BACK TO NEWSROOM" onPress={onCancel} />
      <View style={s.heading}>
        <Text style={ui.eyebrow}>{article ? 'EDIT STORY' : 'NEW STORY'}</Text>
        <Text style={ui.screenTitle}>{article ? 'Edit newsroom story' : 'Draft a new story'}</Text>
        <Text style={s.copy}>Drafts stay private. Publishing makes the story available to the public and records the publication time.</Text>
      </View>
      <Feedback message={message} tone="error" />
      {article ? <View style={s.statusStrip}><Tag>{article.status.toUpperCase()}</Tag><Text style={s.meta}>{article.published_at ? `Published ${formatDate(article.published_at)}` : 'Not yet published'}</Text></View> : null}
      <View style={s.formCard}>
        <Field label="HEADLINE" value={title} onChangeText={updateTitle} maxLength={160} />
        <Field label="SLUG" value={slug} onChangeText={(value) => { setSlugTouched(true); setSlug(value); }} autoCapitalize="none" maxLength={120} />
        <Field label="CATEGORY" value={category} onChangeText={setCategory} autoCapitalize="words" maxLength={40} />
        <Field label="EXCERPT" value={excerpt} onChangeText={setExcerpt} multiline maxLength={400} />
        <Field label="STORY BODY" value={body} onChangeText={setBody} multiline maxLength={30000} />
        <Field label="COVER IMAGE URL · HTTPS" value={coverUrl} onChangeText={setCoverUrl} placeholder="https://…" autoCapitalize="none" maxLength={2000} />
        <View style={s.choiceRow}>
          <Chip label={featured ? 'Featured ✓' : 'Feature story'} active={featured} onPress={() => setFeatured((value) => !value)} />
          <Chip label={breaking ? 'Breaking ✓' : 'Breaking news'} active={breaking} onPress={() => setBreaking((value) => !value)} />
        </View>
        <Field label="SCHEDULE PUBLICATION · ISO WITH OFFSET" value={publishAt} onChangeText={setPublishAt} placeholder="2027-01-08T19:30:00-05:00" autoCapitalize="none" maxLength={40} />
        <View style={s.choiceRow}>
          <ActionButton label={busy ? 'Saving…' : 'Save changes'} variant="secondary" compact onPress={() => void save('save')} disabled={busy} />
          <ActionButton label="Submit for review" variant="secondary" compact onPress={() => void save('review')} disabled={busy} />
          <ActionButton label="Approve" variant="secondary" compact onPress={() => void save('approve')} disabled={busy} />
          <ActionButton label="Publish now" compact onPress={() => void save('publish')} disabled={busy} />
          <ActionButton label="Schedule" variant="secondary" compact onPress={() => void save('schedule')} disabled={busy} />
        </View>
      </View>
    </View>
  );
}

function VideoComposer({ user, onCancel, onSaved }: { user: User | null; onCancel: () => void; onSaved: () => void }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Highlights');
  const [file, setFile] = useState<File | null>(null);
  const [sourceUrl, setSourceUrl] = useState('');
  const [sourceLabel, setSourceLabel] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [duration, setDuration] = useState('');
  const [rights, setRights] = useState<VideoRightsStatus>('pending');
  const [visibility, setVisibility] = useState<VideoVisibility>('public');
  const [featured, setFeatured] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const submit = async () => {
    if (!supabase || !user) { setMessage('Sign in with an editorial account to add video.'); return; }
    if (title.trim().length < 3) { setMessage('Add a video title.'); return; }
    if (busy || demoMode) return;
    if (!file && !/^https:\/\//i.test(sourceUrl.trim())) { setMessage('Choose a video or paste an HTTPS link.'); return; }
    if (thumbnailUrl.trim() && !/^https:\/\//i.test(thumbnailUrl.trim())) { setMessage('Thumbnail URLs must use HTTPS.'); return; }
    const parsedDuration = duration.trim() ? Number(duration) : null;
    if (parsedDuration !== null && (!Number.isFinite(parsedDuration) || parsedDuration < 0)) { setMessage('Duration must be a non-negative number of seconds.'); return; }
    setBusy(true);
    setMessage('');
    let uploaded = '';
    try {
      if (file) uploaded = await uploadClip(file, user.id);
      await saveVideo(supabase, user.id, {
        title: title.trim(),
        slug: `${editorialSlug(title) || 'clip'}-${Date.now()}`,
        description: description.trim(),
        category: category.trim() || 'Highlights',
        thumbnail_url: thumbnailUrl.trim() || null,
        source_url: uploaded ? clipBase + uploaded : sourceUrl.trim(),
        source_label: sourceLabel.trim() || (uploaded ? 'SouthGa Watch' : 'External source'),
        duration_seconds: parsedDuration === null ? null : Math.round(parsedDuration),
        visibility,
        rights_status: rights,
        is_featured: featured,
      });
      onSaved();
    } catch (caught) {
      if (uploaded) await supabase.storage.from(bucket).remove([uploaded]).catch(()=>undefined);
      setMessage((caught as Error)?.message || 'Upload failed. Check your connection and retry.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={s.formCard}>
      <View style={s.sectionHeader}>
        <View style={s.flex}><Text style={s.cardTitle}>Add video to SouthGa Watch</Text><Text style={s.copy}>New videos start as drafts. Set rights to authorized, then publish from the video detail page.</Text></View>
        <ActionButton label="Cancel" variant="quiet" compact disabled={busy} onPress={onCancel} />
      </View>
      <Feedback message={message} tone="error" />
      <View pointerEvents={busy ? 'none' : 'auto'} style={{gap:12}}>
        <ClipInput file={file} fail={setMessage} change={next=>{setMessage('');setFile(next);if(next && !title)setTitle(next.name.replace(/\.[^.]+$/,'').replace(/[_-]+/g,' ').slice(0,160));}} />
        {!file && <Field label="OR USE AN HTTPS VIDEO LINK" value={sourceUrl} onChangeText={setSourceUrl} placeholder="https://…" autoCapitalize="none" maxLength={2000} />}
      </View>
      <Field label="TITLE" value={title} onChangeText={setTitle} maxLength={160} />
      <Field label="CATEGORY" value={category} onChangeText={setCategory} maxLength={40} />
      <Field label="DESCRIPTION" value={description} onChangeText={setDescription} multiline maxLength={2000} />
      {busy && <Text accessibilityLiveRegion="polite" style={s.copy}>{file ? 'Uploading video… Keep Watch open until your draft is saved.' : 'Saving draft…'}</Text>}
      <Field label="SOURCE LABEL" value={sourceLabel} onChangeText={setSourceLabel} placeholder="Official school stream" maxLength={100} />
      <Field label="THUMBNAIL URL · HTTPS" value={thumbnailUrl} onChangeText={setThumbnailUrl} placeholder="https://…" autoCapitalize="none" maxLength={2000} />
      <Field label="DURATION IN SECONDS" value={duration} onChangeText={setDuration} keyboardType="numeric" maxLength={7} />
      <Text style={s.fieldLabel}>RIGHTS STATUS</Text>
      <View style={s.choiceRow}>
        {(['pending', 'authorized', 'denied'] as const).map((value) => <Chip key={value} label={value.toUpperCase()} active={rights === value} onPress={() => setRights(value)} />)}
      </View>
      <Text style={s.fieldLabel}>VISIBILITY</Text>
      <View style={s.choiceRow}>
        {(['public', 'private'] as const).map((value) => <Chip key={value} label={value.toUpperCase()} active={visibility === value} onPress={() => setVisibility(value)} />)}
        <Chip label={featured ? 'FEATURED ✓' : 'FEATURE'} active={featured} onPress={() => setFeatured((value) => !value)} />
      </View>
      <ActionButton label={busy ? 'Saving…' : file ? 'Upload and save draft' : 'Save video draft'} onPress={() => void submit()} disabled={busy} />
    </View>
  );
}

export function NewsroomScreen({
  editorial, user, role, authorName, initialEditSlug, onArticle, onAuthor, onOpenAI, onBack, onChanged,
}: {
  editorial: EditorialData;
  user: User | null;
  role?: string | null;
  authorName: string;
  initialEditSlug?: string;
  onArticle: (slug: string) => void;
  onAuthor: (slug: string) => void;
  onOpenAI: () => void;
  onBack: () => void;
  onChanged: () => void | Promise<void>;
}) {
  const canManage = !demoMode && staffRoles.includes(role ?? '');
  const { width } = useWindowDimensions();
  const wide = width >= 860;
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [editingSlug, setEditingSlug] = useState(initialEditSlug);
  const [composing, setComposing] = useState(false);
  const [message, setMessage] = useState('');
  const editorArticle = editingSlug ? editorial.articles.find((article) => article.slug === editingSlug) : undefined;
  const publicArticles = useMemo(() => editorial.articles.filter(isPublicArticle), [editorial.articles]);
  const visible = useMemo(() => publicArticles.filter((article) => {
    if (category !== 'all' && article.category !== category) return false;
    const term = query.trim().toLocaleLowerCase();
    if (term && ![article.title, article.excerpt, article.body, article.category, article.author_name].some((value) => (value ?? '').toLocaleLowerCase().includes(term))) return false;
    return true;
  }), [category, publicArticles, query]);
  const categories = useMemo(() => categoryNames(publicArticles.map((article) => article.category)), [publicArticles]);
  const featuredArticle = visible.find((article) => article.is_featured) ?? visible[0];
  const rest = visible.filter((article) => article.id !== featuredArticle?.id);

  if (composing || editingSlug) {
    return (
      <ScrollView contentContainerStyle={s.page} showsVerticalScrollIndicator={false}>
        <ArticleEditor
          key={editorArticle?.id ?? 'new-story'}
          article={editorArticle}
          user={user}
          authorName={authorName}
          onCancel={() => { setComposing(false); setEditingSlug(undefined); }}
          onSaved={async (slug) => { setComposing(false); setEditingSlug(undefined); setMessage('Story saved.'); await onChanged(); if (slug) onArticle(slug); }}
        />
      </ScrollView>
    );
  }

  return (
    <View style={s.screen}>
      <ScrollView contentContainerStyle={s.page} showsVerticalScrollIndicator={false}>
        <BackLink label="BACK" onPress={onBack} />
        <View style={s.headingRow}>
          <View style={s.flex}>
            <Text style={ui.eyebrow}>SOUTHGA+ NEWSROOM</Text>
            <Text style={ui.screenTitle}>The regional sports desk</Text>
            <Text style={s.subtitle}>Breaking news, Friday-night coverage, features, and the people telling Southeast Georgia's stories.</Text>
          </View>
          {canManage ? <View style={s.headerActions}><ActionButton label="New story" compact onPress={() => setComposing(true)} /><ActionButton label="SouthGa AI" variant="secondary" compact onPress={onOpenAI} /></View> : null}
        </View>
        <Feedback message={message} />
        <Field label="SEARCH THE NEWSROOM" value={query} onChangeText={setQuery} placeholder="Team, school, headline, or category" autoCapitalize="none" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>
          <Chip label="All" active={category === 'all'} onPress={() => setCategory('all')} />
          {categories.map((item) => <Chip key={item} label={item} active={category === item} onPress={() => setCategory(item)} />)}
        </ScrollView>

        {featuredArticle ? (
          <View style={s.heroStory}>
            <View style={s.heroCopy}>
              <View style={s.tagRow}>
                <Tag tone={featuredArticle.is_breaking ? 'live' : 'neutral'}>{featuredArticle.is_breaking ? 'BREAKING' : featuredArticle.category.toUpperCase()}</Tag>
                {featuredArticle.is_featured ? <Tag tone="success">FEATURED</Tag> : null}
              </View>
              <Text style={s.heroTitle}>{featuredArticle.title}</Text>
              <Text style={s.heroExcerpt}>{featuredArticle.excerpt || 'Read the full story from the SouthGa+ newsroom.'}</Text>
              <Text style={s.meta}>{featuredArticle.author_name || 'SouthGa+ staff'} · {formatDate(articleDate(featuredArticle))}</Text>
              <View style={s.actionRow}>
                <ActionButton label="Read the lead story" onPress={() => onArticle(featuredArticle.slug)} />
                {canManage ? <ActionButton label="Edit" variant="secondary" compact onPress={() => setEditingSlug(featuredArticle.slug)} /> : null}
              </View>
            </View>
            {safeImage(featuredArticle.cover_url) ? <Image source={{ uri: featuredArticle.cover_url! }} style={s.heroImage} resizeMode="cover" /> : <View style={s.heroGraphic}><Text style={s.heroGraphicKicker}>SOUTHGA+</Text><Text style={s.heroGraphicTitle}>{featuredArticle.category.toUpperCase()}</Text><Text style={s.heroGraphicMark}>SG+</Text></View>}
          </View>
        ) : null}

        <View style={s.sectionBlock}>
          <SectionTitle title={featuredArticle ? 'Latest stories' : 'Stories'} />
          {rest.length ? (
            <View style={s.storyGrid}>
              {rest.map((article) => {
                const author = editorial.authors.find((item) => item.id === article.author_id);
                return <View key={article.id} style={[s.storyCell, wide && s.storyCellWide]}><StoryCard article={article} author={author} onOpen={() => onArticle(article.slug)} onAuthor={author ? () => onAuthor(author.slug) : undefined} /></View>;
              })}
            </View>
          ) : featuredArticle ? <Text style={s.emptyNote}>More stories will appear here as the newsroom publishes them.</Text> : (
            <EmptyState title="No stories published yet" detail="The newsroom is connected and ready. Published stories will appear here; drafts remain private to editorial staff." action={canManage ? 'Write the first story' : undefined} onAction={canManage ? () => setComposing(true) : undefined} />
          )}
        </View>

        {editorial.authors.length ? (
          <View style={s.sectionBlock}>
            <SectionTitle title="Newsroom staff" />
            <View style={s.authorStrip}>
              {editorial.authors.map((author) => (
                <Pressable key={author.id} accessibilityRole="button" onPress={() => onAuthor(author.slug)} style={s.authorCard}>
                  <View style={s.avatarFallback}><Text style={s.avatarText}>{author.display_name.slice(0, 1).toUpperCase()}</Text></View>
                  <View style={s.flex}><Text style={s.cardTitle}>{author.display_name}</Text><Text numberOfLines={2} style={s.meta}>{author.bio || 'SouthGa+ newsroom contributor'}</Text></View>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

export function ArticleScreen({ article, author, related, onBack, onAuthor, onArticle, onChanged, canManage }: {
  article: Article | undefined;
  author?: AuthorProfile;
  related: Article[];
  onBack: () => void;
  onAuthor: (slug: string) => void;
  onArticle: (slug: string) => void;
  onChanged: () => void;
  canManage: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const { width } = useWindowDimensions();
  const wide = width >= 860;
  if (!article) {
    return <ScrollView contentContainerStyle={s.page}><BackLink label="BACK" onPress={onBack} /><EmptyState title="Story unavailable" detail="This story may have been unpublished, moved, or removed." action="Back" onAction={onBack} /></ScrollView>;
  }
  const updateStatus = (status: EditorialStatus) => {
    if (!supabase) return;
    const restoring = status === 'draft' && article.status === 'archived';
    const title = status === 'published' ? 'Publish this story?' : status === 'archived' ? 'Take down this story?' : restoring ? 'Restore this story as a draft?' : `Move story to ${status}?`;
    const detail = status === 'archived'
      ? 'It will disappear from the public newsroom and remain available in the owner archive.'
      : restoring ? 'It will return as a private draft and will not appear in the public newsroom.' : 'This updates the story workflow.';
    Alert.alert(title, detail, [
      { text: 'Cancel', style: 'cancel' },
      { text: status === 'archived' ? 'Take down' : restoring ? 'Restore draft' : 'Confirm', style: status === 'archived' ? 'destructive' : 'default', onPress: () => {
        void (async () => {
          setBusy(true); setMessage('');
          try {
            if (status === 'published' && article.status === 'review') {
              await setArticleStatus(supabase, article.id, 'approved', null);
            }
            const publishedAt = status === 'published' ? new Date().toISOString() : status === 'archived' ? article.published_at : null;
            await setArticleStatus(supabase, article.id, status, publishedAt);
            setMessage(status === 'archived' ? 'Story taken down.' : 'Story status updated.');
            onChanged();
            if (status === 'archived') onBack();
          } catch (caught) { setMessage(caught instanceof Error ? caught.message : 'The story status could not be updated.'); }
          finally { setBusy(false); }
        })();
      } },
    ]);
  };
  const paragraphs = article.body.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean);
  return (
    <ScrollView contentContainerStyle={s.page} showsVerticalScrollIndicator={false}>
      <BackLink label="BACK" onPress={onBack} />
      <Feedback message={message} tone={message.toLowerCase().includes('could not') ? 'error' : 'success'} />
      <View style={s.tagRow}>
        <Tag tone={article.is_breaking ? 'live' : 'neutral'}>{article.is_breaking ? 'BREAKING' : article.category.toUpperCase()}</Tag>
        {article.status !== 'published' ? <Tag tone="warning">{article.status.toUpperCase()}</Tag> : null}
        {article.generated_ai_draft_id ? <Tag tone="warning">AI-ASSISTED · EDITOR REVIEWED</Tag> : null}
      </View>
      <Text style={s.detailTitle}>{article.title}</Text>
      {article.excerpt ? <Text style={s.detailDeck}>{article.excerpt}</Text> : null}
      <View style={s.metaRow}>
        <Text style={s.meta}>{article.author_name || author?.display_name || 'SouthGa+ staff'}</Text>
        <Text style={s.metaDot}>·</Text>
        <Text style={s.meta}>{formatDate(articleDate(article))}</Text>
      </View>
      {author ? <ActionButton label={`More from ${author.display_name}`} variant="quiet" compact onPress={() => onAuthor(author.slug)} /> : null}
      {safeImage(article.cover_url) ? <Image source={{ uri: article.cover_url! }} style={s.detailImage} resizeMode="cover" /> : null}
      <View style={s.articleBody}>{paragraphs.map((paragraph, index) => <Text key={index} style={s.bodyCopy}>{paragraph}</Text>)}</View>
      {canManage ? (
        <View style={s.staffPanel}>
          <Text style={s.cardTitle}>Editorial controls</Text>
          <Text style={s.copy}>Only owner, administrator, and editor accounts can change publication status.</Text>
          <View style={s.choiceRow}>
            {article.status === 'review' ? <>
              <ActionButton label="Approve" variant="secondary" compact onPress={() => updateStatus('approved')} disabled={busy} />
              <ActionButton label={busy ? 'Publishing…' : 'Approve & publish'} compact onPress={() => updateStatus('published')} disabled={busy} />
              <ActionButton label="Return to draft" variant="secondary" compact onPress={() => updateStatus('draft')} disabled={busy} />
            </> : null}
            {['approved', 'scheduled'].includes(article.status) ? <ActionButton label={busy ? 'Publishing…' : 'Publish now'} compact onPress={() => updateStatus('published')} disabled={busy} /> : null}
            {article.status === 'published' ? <ActionButton label="Take down" variant="danger" compact onPress={() => updateStatus('archived')} disabled={busy} /> : null}
            {article.status === 'archived' ? <ActionButton label="Restore as draft" variant="secondary" compact onPress={() => updateStatus('draft')} disabled={busy} /> : null}
          </View>
        </View>
      ) : null}
      {related.length ? (
        <View style={s.sectionBlock}>
          <SectionTitle title="More from the newsroom" />
          <View style={s.storyGrid}>{related.slice(0, 4).map((item) => <View key={item.id} style={[s.storyCell, wide && s.storyCellWide]}><StoryCard article={item} onOpen={() => onArticle(item.slug)} /></View>)}</View>
        </View>
      ) : null}
    </ScrollView>
  );
}

export function AuthorScreen({ author, articles, onBack, onArticle }: {
  author: AuthorProfile | undefined;
  articles: Article[];
  onBack: () => void;
  onArticle: (slug: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const { width } = useWindowDimensions();
  const wide = width >= 860;
  if (!author) {
    return <ScrollView contentContainerStyle={s.page}><BackLink label="BACK" onPress={onBack} /><EmptyState title="Author unavailable" detail="This author profile is not public or no longer exists." action="Back" onAction={onBack} /></ScrollView>;
  }
  const authored = articles.filter((article) => isPublicArticle(article) && (article.author_id === author.id || article.author_name === author.display_name));
  return (
    <ScrollView contentContainerStyle={s.page} showsVerticalScrollIndicator={false}>
      <BackLink label="BACK" onPress={onBack} />
      <View style={s.authorHero}>
        {safeImage(author.avatar_url) ? <Image source={{ uri: author.avatar_url! }} style={s.authorPhoto} /> : <View style={s.authorPhotoFallback}><Text style={s.authorInitial}>{author.display_name.slice(0, 1).toUpperCase()}</Text></View>}
        <View style={s.flex}>
          <Text style={ui.eyebrow}>SOUTHGA+ NEWSROOM</Text>
          <Text style={ui.screenTitle}>{author.display_name}</Text>
          <Text style={s.subtitle}>{author.bio || 'SouthGa+ newsroom contributor covering Southeast Georgia athletics.'}</Text>
        </View>
      </View>
      <SectionTitle title={`Published stories · ${authored.length}`} />
      {authored.length ? <View style={s.storyGrid}>{authored.map((article) => <View key={article.id} style={s.storyCell}><StoryCard article={article} onOpen={() => onArticle(article.slug)} /></View>)}</View> : <EmptyState title="No public stories yet" detail="Stories published by this author will appear here." />}
    </ScrollView>
  );
}

function VideoCard({ video, canManage, onOpen }: { video: Video; canManage: boolean; onOpen: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onOpen} style={({ pressed }) => [s.videoCard, pressed && s.pressed]}>
      {safeImage(video.thumbnail_url) ? <Image source={{ uri: video.thumbnail_url! }} style={s.videoImage} resizeMode="cover" /> : <View style={s.videoFallback}><Text style={s.videoPlay}>▶</Text></View>}
      <View style={s.videoCopy}>
        <View style={s.tagRow}>
          <Tag tone={video.status === 'published' && video.rights_status === 'authorized' ? 'success' : 'warning'}>{video.status === 'published' ? video.category.toUpperCase() : video.status.toUpperCase()}</Tag>
          {canManage && video.visibility !== 'public' ? <Tag>PRIVATE</Tag> : null}
          {video.rights_status !== 'authorized' ? <Tag tone="warning">RIGHTS {video.rights_status.toUpperCase()}</Tag> : null}
        </View>
        <Text style={s.storyTitle}>{video.title}</Text>
        <Text numberOfLines={2} style={s.copy}>{video.description || 'Open the video page for source details.'}</Text>
        <Text style={s.meta}>{video.duration_seconds ? `${Math.floor(video.duration_seconds / 60)}:${String(video.duration_seconds % 60).padStart(2, '0')} · ` : ''}{video.source_label} · {formatDate(videoDate(video))}</Text>
      </View>
    </Pressable>
  );
}

export function WatchScreen({ editorial, user, role, onVideo, onChanged, excludeSchoolIds, onSponsorContext }: {
  editorial: EditorialData;
  user: User | null;
  role?: string | null;
  onVideo: (slug: string) => void;
  onChanged: () => void;
  excludeSchoolIds: string[];
  onSponsorContext?: () => void;
}) {
  const canManage = !demoMode && staffRoles.includes(role ?? '');
  const { width } = useWindowDimensions();
  const wide = width >= 860;
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [composing, setComposing] = useState(false);
  const [message, setMessage] = useState('');
  const publicVideos = useMemo(() => editorial.videos.filter(isPublicVideo), [editorial.videos]);
  const visible = useMemo(() => publicVideos.filter((video) => {
    if (category !== 'all' && video.category !== category) return false;
    const term = query.trim().toLocaleLowerCase();
    if (term && ![video.title, video.description, video.category, video.source_label].some((value) => (value ?? '').toLocaleLowerCase().includes(term))) return false;
    return true;
  }), [category, publicVideos, query]);
  const categories = useMemo(() => categoryNames(publicVideos.map((video) => video.category)), [publicVideos]);
  const featured = visible.find((video) => video.is_featured) ?? visible[0];
  const rest = visible.filter((video) => video.id !== featured?.id);
  const historyIds = useMemo(() => new Set(editorial.watchHistory.map((item) => item.video_id)), [editorial.watchHistory]);
  const continueWatching = visible.filter((video) => historyIds.has(video.id)).slice(0, 4);

  return (
    <ScrollView contentContainerStyle={s.page} showsVerticalScrollIndicator={false}>
      <View style={s.headingRow}>
        <View style={s.flex}>
          <Text style={ui.eyebrow}>SOUTHGA WATCH</Text>
          <Text style={ui.screenTitle}>Highlights, interviews & replays</Text>
          <Text style={s.subtitle}>Watch highlights here or open an authorized broadcast link.</Text>
        </View>
        {canManage && !demoMode && !composing ? <ActionButton label="Add video" compact onPress={() => setComposing((value) => !value)} /> : null}
      </View>
      <Feedback message={message} />
      {composing ? <VideoComposer user={user} onCancel={() => setComposing(false)} onSaved={() => { setComposing(false); setMessage('Video draft saved. Open it to set rights and publish.'); onChanged(); }} /> : null}
      <Field label="SEARCH SOUTHGA WATCH" value={query} onChangeText={setQuery} placeholder="Highlights, interviews, school, or category" autoCapitalize="none" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>
        <Chip label="All" active={category === 'all'} onPress={() => setCategory('all')} />
        {categories.map((item) => <Chip key={item} label={item} active={category === item} onPress={() => setCategory(item)} />)}
      </ScrollView>
      {featured ? (
        <View style={s.heroVideo}>
          {safeImage(featured.thumbnail_url) ? <Image source={{ uri: featured.thumbnail_url! }} style={s.heroVideoImage} resizeMode="cover" /> : <View style={s.heroVideoFallback}><Text style={s.heroVideoPlay}>▶</Text><Text style={s.heroGraphicKicker}>SOUTHGA+ WATCH</Text></View>}
          <View style={s.heroCopy}>
            <View style={s.tagRow}><Tag tone="live">FEATURED VIDEO</Tag>{featured.rights_status === 'authorized' ? <Tag tone="success">AUTHORIZED SOURCE</Tag> : <Tag tone="warning">RIGHTS PENDING</Tag>}</View>
            <Text style={s.heroTitleSmall}>{featured.title}</Text>
            <Text style={s.copy}>{featured.description}</Text>
            <ActionButton label="Open video" onPress={() => onVideo(featured.slug)} />
          </View>
        </View>
      ) : null}
      {continueWatching.length ? (
        <View style={s.sectionBlock}>
          <SectionTitle title="Continue watching" />
          <View style={s.videoGrid}>{continueWatching.map((video) => <View key={video.id} style={[s.videoCell, wide && s.videoCellWide]}><VideoCard video={video} canManage={canManage} onOpen={() => onVideo(video.slug)} /></View>)}</View>
        </View>
      ) : null}
      <View style={s.sectionBlock}>
        <SectionTitle title={featured ? 'More on SouthGa Watch' : 'SouthGa Watch'} />
        {rest.length ? <View style={s.videoGrid}>{rest.map((video) => <View key={video.id} style={[s.videoCell, wide && s.videoCellWide]}><VideoCard video={video} canManage={canManage} onOpen={() => onVideo(video.slug)} /></View>)}</View> : featured ? <Text style={s.emptyNote}>More highlights, interviews, and recaps will appear here as they are published.</Text> : (
          <EmptyState title="No videos published yet" detail="Authorized highlights, interviews, recaps, and replays will appear here. Only rights-cleared public videos are shown." action={canManage ? 'Add the first video' : undefined} onAction={canManage ? () => setComposing(true) : undefined} />
        )}
      </View>
      <View onTouchStart={onSponsorContext}><SponsorSlot placement="watch" excludeSchoolIds={excludeSchoolIds} /></View>
    </ScrollView>
  );
}

export function VideoScreen({ video, canManage, onBack, onOpenMedia, onChanged }: {
  video: Video | undefined;
  canManage: boolean;
  onBack: () => void;
  onOpenMedia: (video: Video) => void;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  if (!video || (!canManage && !isPublicVideo(video))) {
    return <ScrollView contentContainerStyle={s.page}><BackLink label="BACK TO WATCH" onPress={onBack} /><EmptyState title="Video unavailable" detail="This video may be private, unpublished, taken down, or removed." action="Back to Watch" onAction={onBack} /></ScrollView>;
  }
  const update = async (operation: () => Promise<void>, success: string): Promise<boolean> => {
    setBusy(true); setMessage('');
    try { await operation(); setMessage(success); onChanged(); return true; }
    catch (caught) { setMessage(caught instanceof Error ? caught.message : 'The video could not be updated.'); return false; }
    finally { setBusy(false); }
  };
  const takeDown = () => {
    if (!supabase) return;
    Alert.alert('Take down this video?', 'It will disappear from public Watch and remain available in the owner archive.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Take down video', style: 'destructive', onPress: () => {
        void update(() => setVideoStatus(supabase!, video.id, 'archived', video.published_at), 'Video taken down.')
          .then((saved) => { if (saved) onBack(); });
      } },
    ]);
  };
  const authorized = video.rights_status === 'authorized' && /^https:\/\//i.test(video.source_url);
  return (
    <ScrollView contentContainerStyle={s.page} showsVerticalScrollIndicator={false}>
      <BackLink label="BACK TO WATCH" onPress={onBack} />
      <Feedback message={message} tone={message.toLowerCase().includes('could not') ? 'error' : 'success'} />
      {Platform.OS === 'web' && authorized && video.source_url.startsWith(clipBase) ? <ClipPlayer key={video.id} source={video.source_url} onPlay={()=>onOpenMedia(video)}/> : safeImage(video.thumbnail_url) ? <Image source={{ uri: video.thumbnail_url! }} style={s.detailVideoImage} resizeMode="cover" /> : <View style={s.heroVideoFallback}><Text style={s.heroVideoPlay}>▶</Text></View>}
      <View style={s.tagRow}>
        <Tag>{video.category.toUpperCase()}</Tag>
        {video.rights_status === 'authorized' ? <Tag tone="success">AUTHORIZED SOURCE</Tag> : <Tag tone="warning">RIGHTS {video.rights_status.toUpperCase()}</Tag>}
        {video.status !== 'published' ? <Tag tone="warning">{video.status.toUpperCase()}</Tag> : null}
        {video.visibility === 'private' ? <Tag>PRIVATE</Tag> : null}
      </View>
      <Text style={s.detailTitle}>{video.title}</Text>
      <Text style={s.detailDeck}>{video.description || 'Details for this SouthGa Watch video are not provided.'}</Text>
      {!(Platform.OS === 'web' && authorized && video.source_url.startsWith(clipBase)) && <View style={s.sourceNotice}>
        <Text style={s.cardTitle}>Source: {video.source_label}</Text>
        <Text style={s.copy}>{authorized ? 'Opens the authorized video source.' : 'Awaiting rights approval.'}</Text>
        <ActionButton label={authorized ? 'Open authorized source' : 'Source not authorized'} onPress={() => onOpenMedia(video)} disabled={!authorized || busy} />
      </View>}
      {canManage ? (
        <View style={s.staffPanel}>
          <Text style={s.cardTitle}>Video publishing controls</Text>
          <Text style={s.copy}>A video must have authorized rights before it can be approved or published. Changes are enforced by database rules.</Text>
          <Text style={s.meta}>Visibility: {video.visibility} · Status: {video.status} · Rights: {video.rights_status}</Text>
          <View style={s.choiceRow}>
            {video.rights_status !== 'authorized' ? <ActionButton label={busy ? 'Updating…' : 'Mark rights authorized'} variant="secondary" compact onPress={() => { if (supabase) void update(() => setVideoRightsStatus(supabase, video.id, 'authorized'), 'Rights marked authorized.'); }} disabled={busy} /> : null}
            <ActionButton label={video.visibility === 'public' ? 'Make private' : 'Make public'} variant="secondary" compact onPress={() => { if (supabase) void update(() => setVideoVisibility(supabase, video.id, video.visibility === 'public' ? 'private' : 'public'), 'Visibility updated.'); }} disabled={busy} />
            {video.status === 'draft' && <ActionButton label="Submit for review" compact disabled={busy} onPress={()=>void update(()=>setVideoStatus(supabase!,video.id,'review',null),'Submitted for review.')}/>}
            {video.status === 'review' && <ActionButton label="Approve video" compact disabled={busy || !authorized} onPress={()=>void update(()=>setVideoStatus(supabase!,video.id,'approved',null),'Approved for publication.')}/>}
            {['approved','scheduled'].includes(video.status) ? <ActionButton label={busy ? 'Publishing…' : 'Publish video'} compact onPress={() => { if (!supabase) return; if (video.rights_status !== 'authorized') { setMessage('Mark the video rights authorized before publishing.'); return; } void update(() => setVideoStatus(supabase!, video.id, 'published', null), 'Video published.'); }} disabled={busy} /> : null}
            {video.status === 'published' ? <ActionButton label="Take down" variant="danger" compact onPress={takeDown} disabled={busy} /> : null}
            {video.status === 'archived' ? <ActionButton label="Restore as draft" variant="secondary" compact onPress={() => { if (supabase) void update(() => setVideoStatus(supabase, video.id, 'draft', null), 'Video restored as a private draft.'); }} disabled={busy} /> : null}
          </View>
        </View>
      ) : null}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  page: { width: '100%', maxWidth: 1180, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 14, paddingBottom: 48, gap: 18 },
  flex: { flex: 1, minWidth: 0, gap: 4 },
  backLink: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  backText: { color: palette.accentHot, fontSize: 11, fontWeight: '800', letterSpacing: 0.9 },
  heading: { gap: 5 },
  headingRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 12 },
  headerActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  subtitle: { color: palette.muted, fontSize: 14, lineHeight: 21, maxWidth: 760 },
  copy: { color: palette.silver, fontSize: 14, lineHeight: 21 },
  emptyNote: { color: palette.muted, fontSize: 14, lineHeight: 21 },
  feedback: { color: '#B9F2C9', backgroundColor: '#10291A', borderRadius: 14, padding: 13, fontSize: 13, lineHeight: 19, overflow: 'hidden' },
  feedbackError: { color: '#FFC7C3', backgroundColor: palette.accentSoft },
  chipRow: { flexDirection: 'row', gap: 8, paddingRight: 8 },
  chip: { minHeight: 42, paddingHorizontal: 15, borderRadius: 21, backgroundColor: palette.surface, justifyContent: 'center', borderWidth: 1, borderColor: palette.line },
  chipActive: { backgroundColor: palette.text, borderColor: palette.text },
  chipText: { color: palette.silver, fontSize: 13, fontWeight: '700' },
  chipTextActive: { color: '#000000', fontWeight: '800' },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 7 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 7 },
  meta: { color: palette.muted, fontSize: 12, lineHeight: 17 },
  metaDot: { color: '#5A5A60', fontSize: 12 },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  heroStory: { overflow: 'hidden', borderRadius: 24, backgroundColor: palette.surface, borderWidth: 1, borderColor: '#303036' },
  heroCopy: { padding: 20, gap: 12 },
  heroTitle: { color: palette.text, fontSize: 32, lineHeight: 36, fontWeight: '800', letterSpacing: -0.8 },
  heroTitleSmall: { color: palette.text, fontSize: 25, lineHeight: 30, fontWeight: '800', letterSpacing: -0.4 },
  heroExcerpt: { color: palette.silver, fontSize: 15, lineHeight: 22 },
  heroImage: { width: '100%', height: 230, backgroundColor: palette.surfaceRaised },
  heroGraphic: { minHeight: 210, padding: 24, justifyContent: 'space-between', backgroundColor: '#141418', flexDirection: 'row', alignItems: 'flex-end' },
  heroGraphicKicker: { color: palette.accentHot, fontSize: 10, fontWeight: '900', letterSpacing: 2 },
  heroGraphicTitle: { color: palette.text, fontSize: 34, lineHeight: 36, fontWeight: '900', flex: 1, marginLeft: 18 },
  heroGraphicMark: { color: '#34343A', fontSize: 64, fontWeight: '900' },
  sectionBlock: { gap: 10 },
  storyGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 14 },
  storyCell: { width: '100%' },
  storyCellWide: { width: '48.8%' },
  storyCard: { backgroundColor: palette.surface, borderRadius: 20, overflow: 'hidden', borderWidth: 1, borderColor: '#2C2C31' },
  storyBody: { padding: 16, gap: 9 },
  storyTitle: { color: palette.text, fontSize: 18, lineHeight: 23, fontWeight: '700', letterSpacing: -0.2 },
  storyExcerpt: { color: palette.muted, fontSize: 13, lineHeight: 19 },
  storyImage: { width: '100%', height: 190, backgroundColor: palette.surfaceRaised },
  storyImageFallback: { height: 74, alignItems: 'center', justifyContent: 'center', backgroundColor: '#141418' },
  imageMark: { color: '#3C3C43', fontSize: 27, fontWeight: '900', letterSpacing: 2 },
  authorStrip: { gap: 10 },
  authorCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, backgroundColor: palette.surface },
  avatarFallback: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.surfaceRaised },
  avatarText: { color: palette.text, fontSize: 17, fontWeight: '800' },
  cardTitle: { color: palette.text, fontSize: 16, fontWeight: '700' },
  detailTitle: { color: palette.text, fontSize: 34, lineHeight: 39, fontWeight: '800', letterSpacing: -0.8, maxWidth: 920 },
  detailDeck: { color: palette.silver, fontSize: 17, lineHeight: 25, maxWidth: 840 },
  detailImage: { width: '100%', aspectRatio: 16 / 9, borderRadius: 22, backgroundColor: palette.surfaceRaised },
  articleBody: { maxWidth: 860, gap: 16, paddingTop: 4 },
  bodyCopy: { color: '#E5E5EA', fontSize: 17, lineHeight: 28 },
  staffPanel: { backgroundColor: palette.surface, borderRadius: 20, padding: 16, gap: 11, borderWidth: 1, borderColor: '#323238' },
  authorHero: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 16, padding: 20, borderRadius: 22, backgroundColor: palette.surface },
  authorPhoto: { width: 84, height: 84, borderRadius: 42, backgroundColor: palette.surfaceRaised },
  authorPhotoFallback: { width: 84, height: 84, borderRadius: 42, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.surfaceRaised },
  authorInitial: { color: palette.text, fontSize: 31, fontWeight: '800' },
  heroVideo: { overflow: 'hidden', borderRadius: 24, backgroundColor: palette.surface, borderWidth: 1, borderColor: '#303036' },
  heroVideoImage: { width: '100%', height: 230, backgroundColor: palette.surfaceRaised },
  heroVideoFallback: { minHeight: 210, alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#141418' },
  heroVideoPlay: { color: palette.accentHot, fontSize: 48, fontWeight: '800' },
  videoGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 14 },
  videoCell: { width: '100%' },
  videoCellWide: { width: '48.8%' },
  videoCard: { backgroundColor: palette.surface, borderRadius: 20, overflow: 'hidden', borderWidth: 1, borderColor: '#2C2C31' },
  videoImage: { width: '100%', aspectRatio: 16 / 9, backgroundColor: palette.surfaceRaised },
  videoFallback: { width: '100%', aspectRatio: 16 / 9, alignItems: 'center', justifyContent: 'center', backgroundColor: '#141418' },
  videoPlay: { color: palette.accentHot, fontSize: 38, fontWeight: '800' },
  videoCopy: { padding: 15, gap: 7 },
  pressed: { opacity: 0.8, transform: [{ scale: 0.985 }] },
  sourceNotice: { backgroundColor: palette.surface, borderRadius: 20, padding: 16, gap: 11 },
  detailVideoImage: { width: '100%', aspectRatio: 16 / 9, borderRadius: 22, backgroundColor: palette.surfaceRaised },
  formCard: { backgroundColor: palette.surface, borderRadius: 20, padding: 16, gap: 13 },
  editorShell: { gap: 17 },
  statusStrip: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  choiceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  fieldLabel: { color: palette.muted, fontSize: 11, fontWeight: '700', letterSpacing: 0.8 },
  sectionHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 10 },
});
