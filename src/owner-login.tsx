import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import type { User } from '@supabase/supabase-js';
import { ActionButton, Field, fonts, palette } from './components';
import { authRedirectUrl, supabase, supabaseConfigured } from './lib/supabase';

type Phase = 'form' | 'checking' | 'owner' | 'denied' | 'error';
type FormMode = 'signin' | 'reset' | 'reset-sent';

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error !== null && 'message' in error) {
    return String((error as { message: unknown }).message);
  }
  return 'Something went wrong. Please try again.';
}

function signInMessage(error: unknown): string {
  const message = messageOf(error);
  const lower = message.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'That email or password is incorrect. Check both and try again.';
  }
  if (lower.includes('email not confirmed')) {
    return 'This email address is not confirmed yet. Open the confirmation email, then sign in here.';
  }
  if (lower.includes('too many') || lower.includes('rate limit')) {
    return 'Too many sign-in attempts. Wait a minute, then try again.';
  }
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return 'Could not reach the server. Check your connection and try again.';
  }
  return message || 'Owner sign-in could not be completed.';
}

function OwnerBadge() {
  return (
    <View style={s.badgeWrap}>
      <View style={s.badge}>
        <Text style={s.badgeLetters}>SG</Text>
        <Text style={s.badgePlus}>+</Text>
      </View>
      <View style={s.badgePill}>
        <View style={s.badgeDot} />
        <Text style={s.badgePillText}>OWNER HQ</Text>
      </View>
    </View>
  );
}

export function OwnerHQGate({
  user,
  onBack,
  onSignOut,
  children,
}: {
  user: User | null;
  onBack: () => void;
  onSignOut: () => Promise<void>;
  children?: React.ReactNode;
}) {
  const { width } = useWindowDimensions();
  const wide = width >= 760;
  const [phase, setPhase] = useState<Phase>(user ? 'checking' : 'form');
  const [mode, setMode] = useState<FormMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [formError, setFormError] = useState('');
  const [verifyError, setVerifyError] = useState('');
  const [notice, setNotice] = useState('');

  const verify = useCallback(async () => {
    const client = supabase;
    if (!client) {
      setVerifyError('Supabase is not configured. Owner HQ needs an authenticated server connection.');
      setPhase('error');
      return;
    }
    setPhase('checking');
    setVerifyError('');
    try {
      const { data, error } = await client.rpc('is_owner');
      if (error) throw error;
      setPhase(data === true ? 'owner' : 'denied');
    } catch (caught) {
      setVerifyError(messageOf(caught));
      setPhase('error');
    }
  }, []);

  useEffect(() => {
    if (!user) {
      setPhase('form');
      setMode('signin');
      setPassword('');
      setFormError('');
      setVerifyError('');
      setNotice('');
      setBusy(false);
      return;
    }
    void verify();
  }, [user?.id, verify]);

  const signIn = async () => {
    const client = supabase;
    if (!client) {
      setFormError('Supabase is not configured yet. Add the project URL and publishable key first.');
      return;
    }
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !normalizedEmail.includes('@')) {
      setFormError('Enter the owner email address.');
      return;
    }
    if (!password) {
      setFormError('Enter the owner password.');
      return;
    }
    setBusy(true);
    setFormError('');
    setNotice('');
    try {
      const { error } = await client.auth.signInWithPassword({ email: normalizedEmail, password });
      if (error) throw error;
      setPassword('');
      setPhase('checking');
    } catch (caught) {
      setFormError(signInMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const sendReset = async () => {
    const client = supabase;
    if (!client) {
      setFormError('Supabase is not configured yet. Add the project URL and publishable key first.');
      return;
    }
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !normalizedEmail.includes('@')) {
      setFormError('Enter the owner email address.');
      return;
    }
    setBusy(true);
    setFormError('');
    try {
      const { error } = await client.auth.resetPasswordForEmail(normalizedEmail, { redirectTo: authRedirectUrl });
      if (error) throw error;
      setMode('reset-sent');
    } catch (caught) {
      setFormError(signInMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const switchAccount = async () => {
    if (switching) return;
    setSwitching(true);
    setFormError('');
    try {
      await onSignOut();
      setEmail('');
      setPassword('');
      setMode('signin');
      setNotice('You have been signed out. Sign in with the owner account.');
    } catch (caught) {
      setFormError(messageOf(caught));
    } finally {
      setSwitching(false);
    }
  };

  if (phase === 'owner' && user && children) {
    return <>{children}</>;
  }

  const showBack = (
    <Pressable accessibilityRole="button" onPress={onBack} hitSlop={8} style={s.backLink}>
      <Text style={s.backLinkText}>‹  BACK TO SOUTHGA+</Text>
    </Pressable>
  );

  const brandTop = (
    <View style={s.brandTop}>
      <Text style={s.brandWord}>SOUTHGA<Text style={s.brandPlus}>+</Text></Text>
      <View style={s.restrictedPill}>
        <View style={s.restrictedDot} />
        <Text style={s.restrictedText}>RESTRICTED ACCESS</Text>
      </View>
    </View>
  );

  const errorBox = formError ? (
    <View accessibilityRole="alert" style={s.errorBox}>
      <Text style={s.errorText}>{formError}</Text>
    </View>
  ) : null;

  const renderForm = () => {
    if (mode === 'reset-sent') {
      return (
        <View style={s.card}>
          <OwnerBadge />
          <Text style={s.eyebrow}>ACCOUNT RECOVERY</Text>
          <Text style={s.title}>Check your email</Text>
          <Text style={s.copy}>
            If {email.trim().toLowerCase()} belongs to the owner account, a secure reset link is on its way. Open it on this device, choose a new password, then return here to sign in.
          </Text>
          <ActionButton label="Back to sign in" onPress={() => { setMode('signin'); setFormError(''); setNotice(''); }} />
        </View>
      );
    }

    if (mode === 'reset') {
      return (
        <View style={s.card}>
          <OwnerBadge />
          <Text style={s.eyebrow}>SECURE RECOVERY</Text>
          <Text style={s.title}>Reset owner password</Text>
          <Text style={s.copy}>Enter the email address of the designated owner account. We will send a secure link to choose a new password.</Text>
          {errorBox}
          <View style={s.fields}>
            <Field
              label="OWNER EMAIL"
              value={email}
              onChangeText={setEmail}
              placeholder="owner@example.com"
              keyboardType="email-address"
              autoCapitalize="none"
              maxLength={160}
            />
            <ActionButton label={busy ? 'Sending…' : 'Send reset link'} onPress={() => void sendReset()} disabled={busy} />
            <Pressable accessibilityRole="button" onPress={() => { setMode('signin'); setFormError(''); }} style={s.textLink}>
              <Text style={s.textLinkText}>←  BACK TO SIGN IN</Text>
            </Pressable>
          </View>
        </View>
      );
    }

    return (
      <View style={s.card}>
        <OwnerBadge />
        <Text style={s.eyebrow}>SOUTHGA+ · OWNER CONSOLE</Text>
        <Text style={s.title}>Owner HQ</Text>
        <Text style={s.copy}>
          Sign in with the designated owner account. Your session is verified against the server before any owner controls load.
        </Text>
        {errorBox}
        {notice ? (
          <View style={s.noticeBox}>
            <Text style={s.noticeText}>{notice}</Text>
          </View>
        ) : null}
        <View style={s.fields}>
          <Field
            label="OWNER EMAIL"
            value={email}
            onChangeText={setEmail}
            placeholder="owner@example.com"
            keyboardType="email-address"
            autoCapitalize="none"
            maxLength={160}
          />
          <Field
            label="PASSWORD"
            value={password}
            onChangeText={setPassword}
            placeholder="Your owner password"
            secureTextEntry
            autoCapitalize="none"
            maxLength={200}
          />
          <ActionButton label={busy ? 'Signing in…' : 'Enter Owner HQ'} onPress={() => void signIn()} disabled={busy} />
          <View style={s.linkRow}>
            <Pressable accessibilityRole="button" onPress={() => { setMode('reset'); setFormError(''); setNotice(''); }} hitSlop={8}>
              <Text style={s.textLinkText}>FORGOT PASSWORD?</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => { setPassword(''); setFormError(''); setNotice(''); }} hitSlop={8}>
              <Text style={s.textLinkText}>CLEAR</Text>
            </Pressable>
          </View>
        </View>
        <View style={s.securityNote}>
          <View style={s.securityDot} />
          <Text style={s.securityText}>
            Owner HQ uses server-side role checks. Signing in with any other account will not unlock owner controls.
          </Text>
        </View>
        {!supabaseConfigured ? (
          <View style={s.errorBox}>
            <Text style={s.errorText}>Supabase is not configured. Owner HQ cannot sign in yet.</Text>
          </View>
        ) : null}
      </View>
    );
  };

  const renderChecking = () => (
    <View style={s.card} accessibilityRole="progressbar" accessibilityLabel="Verifying owner access">
      <OwnerBadge />
      <Text style={s.eyebrow}>SERVER VERIFICATION</Text>
      <Text style={s.title}>Verifying owner access</Text>
      <Text style={s.copy}>Confirming this session against the designated owner account before loading the control center.</Text>
      <View style={s.checkingRow}>
        <ActivityIndicator color={palette.accentHot} />
        <Text style={s.checkingText}>Checking owner permissions…</Text>
      </View>
      <Pressable accessibilityRole="button" onPress={onBack} style={s.textLink}>
        <Text style={s.textLinkText}>CANCEL AND RETURN TO SOUTHGA+</Text>
      </Pressable>
    </View>
  );

  const renderDenied = () => (
    <View style={s.card}>
      <OwnerBadge />
      <Text style={s.eyebrow}>ACCESS NOT GRANTED</Text>
      <Text style={s.title}>Not the owner account</Text>
      <Text style={s.copy}>
        {user?.email ? `${user.email} is signed in, but it is not the designated owner account.` : 'This account is not the designated owner account.'}
        {' '}Owner controls stay locked for every other account, including admins and editors.
      </Text>
      {errorBox}
      <View style={s.buttonStack}>
        <ActionButton
          label={switching ? 'Signing out…' : 'Use a different account'}
          onPress={() => void switchAccount()}
          disabled={switching}
        />
        <ActionButton label="Back to SouthGa+" variant="secondary" onPress={onBack} />
      </View>
    </View>
  );

  const renderError = () => (
    <View style={s.card}>
      <OwnerBadge />
      <Text style={s.eyebrow}>VERIFICATION UNAVAILABLE</Text>
      <Text style={s.title}>Couldn’t verify owner access</Text>
      <Text style={s.copy}>Owner HQ could not reach the server to confirm permissions. No owner controls were loaded.</Text>
      <View accessibilityRole="alert" style={s.errorBox}>
        <Text style={s.errorText}>{verifyError || 'The permission check failed. Try again.'}</Text>
      </View>
      <View style={s.buttonStack}>
        <ActionButton label="Try again" onPress={() => void verify()} />
        <ActionButton
          label={switching ? 'Signing out…' : 'Sign out and use another account'}
          variant="secondary"
          onPress={() => void switchAccount()}
          disabled={switching}
        />
        <ActionButton label="Back to SouthGa+" variant="quiet" onPress={onBack} />
      </View>
    </View>
  );

  return (
    <View style={s.root}>
      <View pointerEvents="none" style={s.auraTop} />
      <View pointerEvents="none" style={s.auraBottom} />
      <View pointerEvents="none" style={s.gridLine} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.flex}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[s.scroll, wide && s.scrollWide]}
        >
          <View style={s.topRow}>
            {showBack}
            {brandTop}
          </View>
          <View style={[s.shell, wide && s.shellWide]}>
            {phase === 'checking' ? renderChecking()
              : phase === 'denied' ? renderDenied()
                : phase === 'error' ? renderError()
                  : renderForm()}
          </View>
          <Text style={s.footer}>EVERY SCHOOL. EVERY SPORT. EVERY STORY.</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  root: { flex: 1, backgroundColor: '#05070C', overflow: 'hidden' },
  auraTop: { position: 'absolute', width: 560, height: 560, borderRadius: 280, backgroundColor: '#ED25481F', top: -300, right: -180 },
  auraBottom: { position: 'absolute', width: 640, height: 640, borderRadius: 320, backgroundColor: '#4D5EFF16', bottom: -420, left: -240 },
  gridLine: { position: 'absolute', top: 0, bottom: 0, left: '50%', width: 1, backgroundColor: '#FFFFFF0A' },
  scroll: { flexGrow: 1, paddingHorizontal: 18, paddingTop: Platform.OS === 'web' ? 20 : 12, paddingBottom: 28 },
  scrollWide: { paddingHorizontal: 36, paddingTop: 28 },
  topRow: {
    width: '100%',
    maxWidth: 1120,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 22,
  },
  backLink: { minHeight: 44, justifyContent: 'center', paddingRight: 8 },
  backLinkText: { color: palette.silver, fontSize: 11, fontWeight: '800', letterSpacing: 1, fontFamily: fonts.mono },
  brandTop: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1, justifyContent: 'flex-end' },
  brandWord: { color: palette.text, fontSize: 15, fontWeight: '900', letterSpacing: 1.2, fontFamily: fonts.display },
  brandPlus: { color: palette.accent, fontSize: 13, fontWeight: '900' },
  restrictedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: '#5A2C36',
    backgroundColor: '#1C0F14',
  },
  restrictedDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: palette.accentHot },
  restrictedText: { color: '#F1B9C1', fontSize: 8, fontWeight: '900', letterSpacing: 1.2, fontFamily: fonts.mono },
  shell: { width: '100%', maxWidth: 468, alignSelf: 'center', flexGrow: 1, justifyContent: 'center' },
  shellWide: { maxWidth: 500 },
  card: {
    width: '100%',
    backgroundColor: '#0B1220',
    borderRadius: 28,
    borderWidth: 1,
    borderColor: '#2A3B55',
    paddingHorizontal: 24,
    paddingVertical: 26,
    gap: 14,
    shadowColor: '#000000',
    shadowOpacity: 0.45,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: 16 },
  },
  badgeWrap: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 2 },
  badge: {
    width: 52,
    height: 52,
    borderRadius: 17,
    backgroundColor: '#D70015',
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: '#FF6B7E',
  },
  badgeLetters: { color: '#FFFFFF', fontSize: 20, fontWeight: '900', letterSpacing: -0.4, fontFamily: fonts.display },
  badgePlus: { color: '#FFE5E7', fontSize: 11, fontWeight: '900', marginTop: -4, marginLeft: 1 },
  badgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: '#334661',
    backgroundColor: '#111C2D',
  },
  badgeDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: palette.green },
  badgePillText: { color: '#DCE6F5', fontSize: 8, fontWeight: '900', letterSpacing: 1.3, fontFamily: fonts.mono },
  eyebrow: { color: palette.accentHot, fontSize: 9, fontWeight: '900', letterSpacing: 1.7, fontFamily: fonts.mono },
  title: { color: palette.text, fontSize: 34, fontWeight: '900', letterSpacing: -0.9, lineHeight: 38, fontFamily: fonts.display },
  copy: { color: '#9EADC2', fontSize: 14, lineHeight: 21, fontFamily: fonts.body },
  fields: { gap: 13, marginTop: 2 },
  linkRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 2 },
  textLink: { alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center', paddingVertical: 4 },
  textLinkText: { color: '#CBD6E6', fontSize: 10, fontWeight: '900', letterSpacing: 1.1, fontFamily: fonts.mono },
  errorBox: { paddingHorizontal: 14, paddingVertical: 12, borderRadius: 14, backgroundColor: '#2A1118', borderWidth: 1, borderColor: '#6A2B39' },
  errorText: { color: '#FFC9D1', fontSize: 13, lineHeight: 19, fontFamily: fonts.body },
  noticeBox: { paddingHorizontal: 14, paddingVertical: 12, borderRadius: 14, backgroundColor: '#0F221A', borderWidth: 1, borderColor: '#25553E' },
  noticeText: { color: '#BEEBD0', fontSize: 13, lineHeight: 19, fontFamily: fonts.body },
  securityNote: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingTop: 2 },
  securityDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: palette.green, marginTop: 5 },
  securityText: { color: '#7F90A7', fontSize: 11, lineHeight: 17, flex: 1, fontFamily: fonts.body },
  checkingRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  checkingText: { color: palette.silver, fontSize: 13, fontWeight: '600', fontFamily: fonts.body },
  buttonStack: { gap: 10, marginTop: 2 },
  footer: {
    marginTop: 26,
    textAlign: 'center',
    color: '#5D6E86',
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 1.6,
    fontFamily: fonts.mono,
  },
});
