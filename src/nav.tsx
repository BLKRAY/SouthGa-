import React from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
const icons = {home:'home',scores:'stats-chart',schools:'school',watch:'play-circle',profile:'person-circle'} as const;
import { ActivityIndicator, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { User } from '@supabase/supabase-js';
import { fonts, palette, styles as ui } from './components';

export type Tab = 'home' | 'scores' | 'schools' | 'watch' | 'profile';

export const NAV_TABS: Array<{ id: Tab; label: string; glyph: string }> = [
  { id: 'home', label: 'HOME', glyph: '⌂' },
  { id: 'scores', label: 'SCORES', glyph: '▦' },
  { id: 'schools', label: 'SCHOOLS', glyph: '◈' },
  { id: 'watch', label: 'WATCH', glyph: '▷' },
  { id: 'profile', label: 'PROFILE', glyph: '◉' },
];

export function Header({ onRefresh, refreshing, user, onProfile, desktop, activeTab, onTab, unreadAlerts, onAlerts, onSearch, ticker, tickerTone = 'live', onTicker }: {
  onRefresh: () => void;
  refreshing: boolean;
  user: User | null;
  onProfile: () => void;
  desktop: boolean;
  activeTab: Tab;
  onTab: (tab: Tab) => void;
  unreadAlerts: number;
  onAlerts: () => void;
  onSearch: () => void;
  ticker?: string;
  tickerTone?: 'live' | 'breaking';
  onTicker?: () => void;
}) {
  const { width: windowWidth } = useWindowDimensions();
  const compact = windowWidth < 390;
  const tiny = windowWidth < 350;
  return (
    <View style={[navStyles.topBar, desktop && navStyles.topBarDesktop]}>
      <View style={[navStyles.headerInner, compact && navStyles.headerInnerCompact]}>
        <Pressable accessibilityRole="button" accessibilityLabel="SouthGa+ home" onPress={() => onTab('home')} style={navStyles.brandBlock}>
          <View style={navStyles.brandBadge}>
            <Text style={navStyles.brandBadgeText}>SG</Text>
            <Text style={navStyles.brandBadgePlus}>+</Text>
          </View>
          <View style={navStyles.brandText}>
            <Text numberOfLines={1} ellipsizeMode="tail" style={ui.wordmark}>SOUTHGA<Text style={ui.wordmarkPlus}>+</Text></Text>
            {!compact ? <Text numberOfLines={1} style={ui.brandLine}>{desktop ? 'THE REGIONAL SPORTS NETWORK' : 'SOUTHEAST GEORGIA'}</Text> : null}
          </View>
        </Pressable>

        {desktop ? (
          <View style={navStyles.desktopNav}>
            {NAV_TABS.map((tab) => (
              <Pressable
                key={tab.id}
                accessibilityRole="tab"
                accessibilityState={{ selected: activeTab === tab.id }}
                onPress={() => onTab(tab.id)}
                style={[navStyles.desktopNavItem, activeTab === tab.id && navStyles.desktopNavItemActive]}
              >
                <Text style={[navStyles.desktopNavText, activeTab === tab.id && navStyles.desktopNavTextActive]}>{tab.label}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        <View style={[ui.headerRight, compact && navStyles.headerRightCompact]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Search SouthGa+"
            onPress={onSearch}
            style={[navStyles.iconButton, compact && navStyles.iconButtonCompact]}
          >
            <Ionicons name="search" size={20} color={palette.text}/>
          </Pressable>
          {desktop ? (
            <View style={navStyles.liveSignal}>
              <View style={navStyles.liveSignalDot} />
              <Text style={navStyles.liveSignalText}>REGIONAL</Text>
            </View>
          ) : null}
          {user ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Alerts inbox${unreadAlerts ? `, ${unreadAlerts} unread` : ''}`}
              onPress={onAlerts}
              style={[navStyles.alertButton, compact && navStyles.iconButtonCompact]}
            >
              <Ionicons name="notifications-outline" size={20} color={palette.text}/>
              {unreadAlerts > 0 ? (
                <View style={navStyles.alertBadge}><Text style={navStyles.alertBadgeText}>{unreadAlerts > 9 ? '9+' : String(unreadAlerts)}</Text></View>
              ) : null}
            </Pressable>
          ) : null}
          {!tiny ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Refresh scores, directory, and athletics"
              onPress={onRefresh}
              style={[navStyles.iconButton, compact && navStyles.iconButtonCompact]}
            >
              {refreshing ? <ActivityIndicator color={palette.silver} size="small" /> : <Ionicons name="refresh" size={19} color={palette.text}/>}
            </Pressable>
          ) : null}
          <Pressable accessibilityRole="button" accessibilityLabel="Profile" onPress={onProfile} style={[navStyles.profileDot, desktop && navStyles.profileChipDesktop, compact && navStyles.iconButtonCompact]}>
            <Text style={navStyles.profileDotText}>{user ? (user.email?.[0] ?? 'U').toUpperCase() : '↗'}</Text>
            {desktop ? <Text style={navStyles.profileChipText}>{user ? 'ACCOUNT' : 'SIGN IN'}</Text> : null}
          </Pressable>
        </View>
      </View>
      {ticker ? (
        <Pressable accessibilityRole="button" onPress={onTicker} style={[navStyles.ticker, compact && navStyles.tickerCompact, tickerTone === 'breaking' && navStyles.tickerBreaking]}>
          <View style={[navStyles.tickerDot, tickerTone === 'breaking' && navStyles.tickerDotBreaking]} />
          <Text numberOfLines={1} style={navStyles.tickerText}>{ticker}</Text>
          <Text style={navStyles.tickerArrow}>›</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function TabBar({ active, onSelect }: { active: Tab; onSelect: (tab: Tab) => void }) {
  return (
    <View style={navStyles.tabBar}>
      {NAV_TABS.map((tab) => (
        <Pressable
          key={tab.id}
          accessibilityRole="tab"
          accessibilityState={{ selected: active === tab.id }}
          onPress={() => onSelect(tab.id)}
          style={({ pressed }) => [navStyles.tabButton, pressed && navStyles.tabButtonPressed]}
        >
          {active === tab.id ? <View style={navStyles.tabIndicator} /> : null}
          <View style={[navStyles.tabIconWrap, active === tab.id && navStyles.tabIconWrapActive]}>
            <Ionicons name={icons[tab.id]} size={22} color={active === tab.id ? palette.accentHot : palette.muted}/>
          </View>
          <Text style={[navStyles.tabLabel, active === tab.id && navStyles.tabLabelActive]}>{tab.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const navStyles = StyleSheet.create({
  topBar: { borderBottomWidth: 1, borderBottomColor: '#141C2A', backgroundColor: 'rgba(4,6,10,0.94)', zIndex: 5 },
  topBarDesktop: { paddingHorizontal: 12 },
  headerInner: { minHeight: 58, width: '100%', maxWidth: 1240, alignSelf: 'center', paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  headerInnerCompact: { paddingHorizontal: 12, gap: 6 },
  brandBlock: { flexDirection: 'row', alignItems: 'center', gap: 9, flexShrink: 1, minWidth: 0 },
  brandText: { flexShrink: 1, minWidth: 0 },
  brandBadge: { width: 34, height: 34, borderRadius: 10, backgroundColor: palette.accent, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 1 },
  brandBadgeText: { color: '#FFFFFF', fontSize: 16, fontWeight: '900', letterSpacing: -0.4, fontFamily: fonts.display },
  brandBadgePlus: { color: '#FFE5E7', fontSize: 10, fontWeight: '900', marginTop: -6 },
  desktopNav: { flexDirection: 'row', alignItems: 'center', gap: 2, backgroundColor: '#0A101A', borderWidth: 1, borderColor: '#1D2A3E', borderRadius: 14, padding: 4 },
  desktopNavItem: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10 },
  desktopNavItemActive: { backgroundColor: '#27151C' },
  desktopNavText: { color: '#8C9BB1', fontSize: 9, fontWeight: '900', letterSpacing: 1, fontFamily: fonts.mono },
  desktopNavTextActive: { color: '#FFFFFF' },
  liveSignal: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 11, paddingVertical: 8, borderRadius: 99, backgroundColor: '#17121B', borderWidth: 1, borderColor: '#3A2029' },
  liveSignalDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: palette.accent },
  liveSignalText: { color: '#E9D9DE', fontSize: 8, fontWeight: '900', letterSpacing: 1, fontFamily: fonts.mono },
  iconButton: { width: 36, height: 36, borderRadius: 11, borderWidth: 1, borderColor: '#243247', alignItems: 'center', justifyContent: 'center', backgroundColor: '#0B111B' },
  iconButtonCompact: { width: 34, height: 34, borderRadius: 10 },
  headerRightCompact: { gap: 6 },
  iconGlyph: { color: palette.silver, fontSize: 22, marginTop: -3 },
  profileDot: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#172131', borderWidth: 1, borderColor: '#33455F', alignItems: 'center', justifyContent: 'center' },
  profileChipDesktop: { width: 'auto', paddingHorizontal: 13, flexDirection: 'row', gap: 7, borderRadius: 99 },
  profileDotText: { color: palette.text, fontSize: 13, fontWeight: '900' },
  profileChipText: { color: palette.silver, fontSize: 8, fontWeight: '900', letterSpacing: 1, fontFamily: fonts.mono },
  alertButton: { width: 36, height: 36, borderRadius: 11, borderWidth: 1, borderColor: '#33455F', alignItems: 'center', justifyContent: 'center', backgroundColor: '#101927', position: 'relative' },
  alertGlyph: { color: palette.silver, fontSize: 18, fontWeight: '900', fontFamily: fonts.mono },
  alertBadge: { position: 'absolute', top: -5, right: -5, minWidth: 17, height: 17, borderRadius: 9, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.accent },
  alertBadgeText: { color: '#FFFFFF', fontSize: 8, fontWeight: '900' },
  ticker: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 7, borderTopWidth: 1, borderTopColor: '#172131', backgroundColor: '#0A0F18' },
  tickerCompact: { paddingHorizontal: 12 },
  tickerBreaking: { backgroundColor: '#1B0D12', borderTopColor: '#3D1C24' },
  tickerDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: palette.accentHot },
  tickerDotBreaking: { backgroundColor: '#FF8B82' },
  tickerText: { color: '#E6EDF7', fontSize: 10, fontWeight: '800', letterSpacing: 0.5, flex: 1, fontFamily: fonts.mono },
  tickerArrow: { color: palette.accentHot, fontSize: 18, fontWeight: '800', marginTop: -2 },
  tabBar: { minHeight: 64, paddingTop: 7, paddingBottom: 8, borderTopWidth: 1, borderTopColor: '#141C2A', backgroundColor: '#070C14', flexDirection: 'row', justifyContent: 'space-around' },
  tabButton: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, position: 'relative' },
  tabButtonPressed: { opacity: 0.72, transform: [{ scale: 0.97 }] },
  tabIndicator: { position: 'absolute', top: -7, width: 28, height: 3, borderRadius: 2, backgroundColor: palette.accent },
  tabIconWrap: { width: 34, height: 26, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  tabIconWrapActive: { backgroundColor: '#2B1118', borderWidth: 1, borderColor: '#6B2D39' },
  tabGlyph: { color: '#6D7D94', fontSize: 16, fontWeight: '700' },
  tabGlyphActive: { color: palette.accentHot },
  tabLabel: { color: palette.muted, fontSize: 10, fontWeight: '900', letterSpacing: 0.7, fontFamily: fonts.mono },
  tabLabelActive: { color: palette.text },
});
