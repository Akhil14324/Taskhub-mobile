import { useCallback, useEffect, useMemo, useState } from 'react';
import { openTab } from '../navigation/navigationRef';
import { View, Text, StyleSheet, ScrollView, TextInput, ActivityIndicator } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import Animated, { FadeInDown, FadeIn, LinearTransition } from 'react-native-reanimated';
import { useColors } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useChat } from '../context/ChatContext';
import api from '../api/client';
import { spacing, radius, fontSize } from '../theme/theme';
import AnimatedPressable from '../components/AnimatedPressable';
import BottomSheet from '../components/BottomSheet';
import { BrandedRefresh } from '../components/BrandedRefreshControl';
import PersonSheet from '../components/org/PersonSheet';
import PersonEditorSheet from '../components/org/PersonEditorSheet';
import BusinessEditorSheet from '../components/org/BusinessEditorSheet';
import QuickAddSheet from '../components/todos/QuickAddSheet';
import { Avatar, Chip, IconButton, accent, tint } from '../components/kit';
import useDirectory, { filterPeople, invalidateDirectory } from '../hooks/useDirectory';
import { showToast } from '../utils/events';
import { businessIcon, designationIcon } from '../utils/orgMeta';
import { glass } from '../theme/glass';
import { firstName } from '../utils/names';
import DocumentsPanel from '../components/documents/DocumentsPanel';

// Accountants and heads are always on show; everyone else sits in the expandable list.
const KEY_DESIGNATIONS = ['head', 'accountant'];


export default function OrganizationScreen() {
  const colors = useColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const { user, refreshUser } = useAuth();
  const { onlineUsers } = useChat();
  const { people: directory } = useDirectory();

  const [structure, setStructure] = useState(null);
  const [portalPeople, setPortalPeople] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const [expanded, setExpanded] = useState({});
  const [selected, setSelected] = useState(null);
  const [editing, setEditing] = useState(undefined); // undefined = closed, null = create, object = edit
  const [addMemberFor, setAddMemberFor] = useState(null);
  const [bizEditor, setBizEditor] = useState(undefined); // undefined = closed, null = create, object = edit
  const [todoFor, setTodoFor] = useState(null);
  const [query, setQuery] = useState('');

  const portal = !!structure?.me?.portal;
  const canEditBiz = !!structure?.me?.can_edit_businesses;

  const load = useCallback(async () => {
    try {
      const res = await api.get('/org/structure', { __skipOops: true });
      setStructure(res.data);
      if (res.data.me?.portal) {
        const p = await api.get('/org/people', { __skipOops: true });
        setPortalPeople(p.data.people || []);
      }
    } catch (err) {
      showToast({ message: err.response?.data?.error || 'Could not load the organisation', tone: 'error' });
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const afterChange = useCallback(() => {
    invalidateDirectory();
    load();
    refreshUser?.();
  }, [load, refreshUser]);

  // Everyone with all their business positions, for the person sheet.
  const peopleById = useMemo(() => {
    const map = new Map();
    if (!structure) return map;
    const add = (p, membership) => {
      const existing = map.get(p.id) || { ...p, memberships: [] };
      if (membership) existing.memberships.push(membership);
      map.set(p.id, existing);
    };
    structure.leaders.forEach((p) => add(p));
    structure.businesses.forEach((b) => b.members.forEach((m) => add(m, {
      business_id: b.id,
      business_name: b.name,
      business_color: b.color,
      designation: m.designation,
      designation_label: m.designation_label,
      title: m.membership_title,
    })));
    structure.unplaced.forEach((p) => add(p));
    portalPeople.forEach((p) => {
      const existing = map.get(p.id);
      map.set(p.id, { ...(existing || {}), ...p, display_title: p.display_title || existing?.display_title });
    });
    return map;
  }, [structure, portalPeople]);

  const openPerson = (p) => setSelected(peopleById.get(p.id) || p);
  const portalRecord = (id) => portalPeople.find((p) => p.id === id);
  const canManage = (id) => portal && !!portalRecord(id)?.can_manage;

  const searchResults = query.trim() ? filterPeople(directory, query.trim(), { limit: 20 }) : [];

  if (!structure) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <View style={styles.header}><IconButton icon="chevron-back" onPress={() => navigation.goBack()} /></View>
        <View style={styles.center}><ActivityIndicator color={colors.brand[600]} /></View>
      </View>
    );
  }


  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <IconButton icon="chevron-back" onPress={() => navigation.goBack()} />
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Organisation</Text>
          <Text style={styles.subtitle}>{portal ? 'You can add people and place them in businesses' : 'Who is who across VGrand'}</Text>
        </View>
        {portal && (
          <AnimatedPressable {...glass('accent')} style={styles.addBtn} onPress={() => setEditing(null)} haptic="medium">
            <Ionicons name="person-add" size={16} color={colors.white} />
            <Text style={styles.addBtnText}>Person</Text>
          </AnimatedPressable>
        )}
      </View>

      <View {...glass('card')} style={styles.searchBox}>
        <Ionicons name="search" size={16} color={colors.gray[400]} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Find someone by name or @username"
          placeholderTextColor={colors.gray[400]}
          style={styles.searchInput}
        />
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: 60 + insets.bottom }]}
        refreshControl={<BrandedRefresh refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
      >
        {query.trim() ? (
          <View>
            {searchResults.map((p) => (
              <AnimatedPressable key={p.id} style={styles.searchRow} onPress={() => openPerson(p)} haptic="light">
                <Avatar name={p.name} uri={p.profile_picture} size={40} online={onlineUsers.has(p.id)} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.personName}>{p.name}</Text>
                  <Text style={styles.personTitle}>@{p.username}{p.display_title ? ` · ${p.display_title}` : ''}</Text>
                </View>
              </AnimatedPressable>
            ))}
            {searchResults.length === 0 && <Text style={styles.muted}>No one matches “{query}”.</Text>}
          </View>
        ) : (
          <>
            {/* The leadership circle: everyone who looks after all the businesses, with no titles. */}
            {structure.leaders.length > 0 && (
              <Animated.View entering={FadeInDown.duration(320)} style={{ alignItems: 'center' }}>
                <View {...glass('card')} style={styles.circle}>
                  <View style={styles.tierBadge}>
                    <Ionicons name="radio-button-on" size={12} color={colors.brand[700]} />
                    <Text style={[styles.tierLabel, { color: colors.brand[700] }]}>Leadership circle</Text>
                  </View>
                  <Text style={styles.circleNote}>Looks after every business below</Text>
                  <View style={styles.tierRow}>
                    {structure.leaders.map((l) => (
                      <AnimatedPressable key={l.id} onPress={() => openPerson(l)} haptic="light" style={styles.leaderCard}>
                        <Avatar name={l.name} uri={l.profile_picture} size={50} online={onlineUsers.has(l.id)} />
                        <Text style={styles.leaderName} numberOfLines={1}>{l.name}</Text>
                        {l.id === user?.id && <Text style={styles.youTag}>You</Text>}
                      </AnimatedPressable>
                    ))}
                  </View>
                </View>
              </Animated.View>
            )}

            {structure.leaders.length > 0 && <View style={styles.connector} />}
            <View style={styles.branch} />

            {/* Businesses */}
            <View style={styles.sectionRow}>
              <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>Businesses</Text>
              {canEditBiz && (
                <AnimatedPressable {...glass('inset')} style={styles.addBizBtn} onPress={() => setBizEditor(null)} haptic="light">
                  <Ionicons name="add" size={16} color={colors.brand[600]} />
                  <Text style={styles.addBizText}>Business</Text>
                </AnimatedPressable>
              )}
            </View>
            {structure.businesses.map((b, i) => {
              const open = !!expanded[b.id];
              const groups = structure.designations
                .map((d) => ({ ...d, members: b.members.filter((m) => m.designation === d.key && !KEY_DESIGNATIONS.includes(d.key)) }))
                .filter((g) => g.members.length);
              const iManage = portal || (user?.manages_business_ids || []).includes(b.id);
              const keyPeople = b.members.filter((m) => KEY_DESIGNATIONS.includes(m.designation));
              return (
                <Animated.View key={b.id} entering={FadeInDown.delay(200 + i * 70).duration(300)} layout={LinearTransition}>
                  <View {...glass('card')} style={styles.bizCard}>
                    <AnimatedPressable onPress={() => setExpanded((e) => ({ ...e, [b.id]: !open }))} haptic="light">
                      <View style={styles.bizHeader}>
                        <View style={[styles.bizIcon, { backgroundColor: tint(accent(), 0.14) }]}>
                          <Ionicons name={businessIcon(b.type)} size={20} color={accent()} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.bizName}>{b.name}</Text>
                          <Text style={styles.bizStats}>
                            {b.members.length} people · {b.open_tasks} open
                            {b.overdue_tasks ? ` · ` : ''}
                            {b.overdue_tasks ? <Text style={{ color: colors.red[600] }}>{b.overdue_tasks} overdue</Text> : null}
                          </Text>
                        </View>
                        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.gray[400]} />
                      </View>
                    </AnimatedPressable>

                    {/* Heads and accountants are always visible */}
                    <View style={styles.headsRow}>
                      {b.heads.length === 0 && <Text style={styles.muted}>No lead yet</Text>}
                      {keyPeople.map((h) => (
                        <AnimatedPressable key={h.id} style={styles.headChip} onPress={() => openPerson(h)} haptic="light">
                          <Avatar name={h.name} uri={h.profile_picture} size={26} online={onlineUsers.has(h.id)} />
                          <View>
                            <Text style={styles.headName} numberOfLines={1}>{h.name}</Text>
                            <View style={styles.roleLine}>
                              <Ionicons name={designationIcon(h.designation)} size={10} color={colors.gray[500]} />
                              <Text style={styles.headRole}>{h.membership_title || h.designation_label}</Text>
                            </View>
                          </View>
                        </AnimatedPressable>
                      ))}
                    </View>

                    {open && (
                      <Animated.View entering={FadeIn.duration(200)}>
                        {groups.map((g) => (
                          <View key={g.key} style={{ marginTop: spacing.md }}>
                            <View style={styles.roleLine}>
                              <Ionicons name={designationIcon(g.key)} size={12} color={colors.gray[500]} />
                              <Text style={styles.groupLabel}>{g.label}s · {g.members.length}</Text>
                            </View>
                            <View style={styles.memberGrid}>
                              {g.members.map((m) => (
                                <AnimatedPressable key={m.id} style={styles.member} onPress={() => openPerson(m)} haptic="light">
                                  <Avatar name={m.name} uri={m.profile_picture} size={38} online={onlineUsers.has(m.id)} />
                                  <Text style={styles.memberName} numberOfLines={1}>{firstName(m.name)}</Text>
                                  {!!m.membership_title && <Text style={styles.memberTitle} numberOfLines={1}>{m.membership_title}</Text>}
                                </AnimatedPressable>
                              ))}
                            </View>
                          </View>
                        ))}
                        {groups.length === 0 && <Text style={[styles.muted, { marginTop: spacing.md }]}>No team members yet.</Text>}
                        <View style={styles.bizActions}>
                          <Chip small icon="clipboard" label="Tasks" onPress={() => openTab('Todos', { business_id: b.id })} />
                          {iManage && <Chip small icon="person-add" label="Add member" onPress={() => setAddMemberFor(b)} />}
                          {canEditBiz && <Chip small icon="create-outline" label="Edit" onPress={() => setBizEditor(b)} />}
                        </View>
                      </Animated.View>
                    )}
                  </View>
                </Animated.View>
              );
            })}

            {portal && structure.unplaced.length > 0 && (
              <View style={{ marginTop: spacing.xl }}>
                <Text style={styles.sectionTitle}>Waiting to be placed · {structure.unplaced.length}</Text>
                <Text style={styles.muted}>New sign-ups land here. Tap to give them a business and position.</Text>
                {structure.unplaced.map((p) => (
                  <AnimatedPressable key={p.id} style={styles.searchRow} onPress={() => setEditing(portalRecord(p.id) || p)} haptic="light">
                    <Avatar name={p.name} uri={p.profile_picture} size={40} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.personName}>{p.name}</Text>
                      <Text style={styles.personTitle}>@{p.username}</Text>
                    </View>
                    <View {...glass('accent')} style={styles.placeBtn}><Text style={styles.placeText}>Place</Text></View>
                  </AnimatedPressable>
                ))}
              </View>
            )}

            {portal && <DocumentsPanel />}
          </>
        )}
      </ScrollView>

      <PersonSheet
        person={selected}
        onClose={() => setSelected(null)}
        canManage={selected ? canManage(selected.id) : false}
        onEdit={(p) => setEditing(portalRecord(p.id) || p)}
        onChanged={afterChange}
        onAddTodo={(p) => setTodoFor(p)}
        businesses={structure.businesses}
      />
      <PersonEditorSheet
        visible={editing !== undefined}
        onClose={() => setEditing(undefined)}
        person={editing || null}
        businesses={structure.businesses}
        catalog={structure}
        myLevel={structure.me?.level ?? 99}
        onSaved={afterChange}
      />
      <BusinessEditorSheet
        visible={bizEditor !== undefined}
        business={bizEditor || null}
        onClose={() => setBizEditor(undefined)}
        onSaved={afterChange}
      />
      <AddMemberSheet
        business={addMemberFor}
        designations={structure.designations}
        myLevel={structure.me?.level ?? 99}
        portal={portal}
        onClose={() => setAddMemberFor(null)}
        onDone={afterChange}
      />
      <QuickAddSheet
        visible={!!todoFor}
        onClose={() => setTodoFor(null)}
        defaults={{}}
        initialText={todoFor ? `@${todoFor.username} ` : ''}
      />
    </View>
  );
}

function AddMemberSheet({ business, designations, myLevel, portal, onClose, onDone }) {
  const colors = useColors();
  const { people } = useDirectory();
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState([]); // people chosen so far
  const [designation, setDesignation] = useState('member');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (business) {
      setQuery('');
      setPicked([]);
      setDesignation('member');
    }
  }, [business]);

  const existing = new Set((business?.members || []).map((m) => m.id));
  const candidates = people.filter((p) => !existing.has(p.id));
  const results = filterPeople(candidates, query, { limit: 40 });
  const allowed = designations.filter((d) => portal || d.level > myLevel);
  const isPicked = (id) => picked.some((p) => p.id === id);
  const toggle = (p) => setPicked((prev) => (prev.some((x) => x.id === p.id) ? prev.filter((x) => x.id !== p.id) : [...prev, p]));

  const save = async () => {
    if (!picked.length) return;
    setSaving(true);
    try {
      await api.post(`/org/businesses/${business.id}/members`, { user_ids: picked.map((p) => p.id), designation });
      showToast({ message: picked.length === 1 ? `${firstName(picked[0].name)} added to ${business.name}` : `${picked.length} people added to ${business.name}`, tone: 'success' });
      onClose();
      onDone?.();
    } catch (err) {
      showToast({ message: err.response?.data?.error || 'Could not add', tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet visible={!!business} onClose={onClose} maxHeight={680} avoidKeyboard>
      {business && (
        <View style={{ paddingHorizontal: spacing.sm, flexShrink: 1 }}>
          <Text style={{ fontSize: fontSize.lg, fontWeight: '800', color: colors.gray[900] }}>Add people to {business.name}</Text>
          <Text style={{ fontSize: fontSize.sm, color: colors.gray[500], marginTop: 2 }}>Anyone can be in any number of businesses.</Text>
          <TextInput
            autoFocus
            value={query}
            onChangeText={setQuery}
            placeholder="Search people"
            placeholderTextColor={colors.gray[400]}
            style={{ marginTop: spacing.md, backgroundColor: colors.gray[100], borderRadius: radius.lg, paddingHorizontal: spacing.md, paddingVertical: 11, fontSize: fontSize.base, color: colors.gray[900], outlineStyle: 'none' }}
          />
          <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm }}>
            <Chip small icon="people" label={`Everyone (${candidates.length})`} onPress={() => setPicked(candidates)} />
            {picked.length > 0 && <Chip small icon="close" label="Clear" onPress={() => setPicked([])} />}
          </View>
          <ScrollView style={{ flexShrink: 1, marginTop: spacing.sm, maxHeight: 280 }} keyboardShouldPersistTaps="handled">
            {results.map((p) => (
              <AnimatedPressable key={p.id} onPress={() => toggle(p)} haptic="light" style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm }}>
                <Avatar name={p.name} uri={p.profile_picture} size={34} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: fontSize.base, fontWeight: '600', color: colors.gray[900] }}>{p.name}</Text>
                  <Text style={{ fontSize: fontSize.xs, color: colors.gray[500] }}>@{p.username}</Text>
                </View>
                <Ionicons name={isPicked(p.id) ? 'checkbox' : 'square-outline'} size={22} color={isPicked(p.id) ? colors.brand[600] : colors.gray[400]} />
              </AnimatedPressable>
            ))}
            {results.length === 0 && <Text style={{ color: colors.gray[500], paddingVertical: spacing.md }}>Everyone is already here.</Text>}
          </ScrollView>
          {picked.length > 0 && (
            <>
              <Text style={{ fontSize: fontSize.xs, fontWeight: '700', color: colors.gray[500], marginTop: spacing.md, marginBottom: spacing.sm }}>POSITION</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
                {allowed.map((d) => (
                  <Chip key={d.key} icon={designationIcon(d.key)} label={d.label} active={designation === d.key} onPress={() => setDesignation(d.key)} />
                ))}
              </View>
              <AnimatedPressable
                onPress={save}
                disabled={saving}
                haptic="medium"
                style={{ marginTop: spacing.lg, marginBottom: spacing.md, paddingVertical: 14, borderRadius: radius.lg, alignItems: 'center', backgroundColor: colors.brand[600], opacity: saving ? 0.6 : 1 }}
              >
                <Text style={{ color: '#fff', fontWeight: '700', fontSize: fontSize.md }}>{saving ? 'Adding...' : `Add ${picked.length} ${picked.length === 1 ? 'person' : 'people'}`}</Text>
              </AnimatedPressable>
            </>
          )}
        </View>
      )}
    </BottomSheet>
  );
}

const createStyles = (colors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.page },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.sm, paddingVertical: spacing.sm },
  title: { fontSize: fontSize.xxl, fontWeight: '800', color: colors.gray[900] },
  subtitle: { fontSize: fontSize.sm, color: colors.gray[500] },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.brand[600], paddingHorizontal: 14, paddingVertical: 9, borderRadius: radius.full, marginRight: spacing.sm },
  addBtnText: { color: colors.white, fontWeight: '700', fontSize: fontSize.sm },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.gray[200],
  },
  searchInput: { flex: 1, paddingVertical: 10, fontSize: fontSize.base, color: colors.gray[900], outlineStyle: 'none' },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  connector: { width: 2, height: 22, backgroundColor: colors.gray[300], alignSelf: 'center' },
  branch: { height: 2, backgroundColor: colors.gray[300], marginHorizontal: spacing.xxxl, marginBottom: spacing.lg, borderRadius: 1 },
  circle: { alignItems: 'center', alignSelf: 'stretch', paddingVertical: spacing.lg, paddingHorizontal: spacing.md, borderRadius: 36, backgroundColor: colors.white },
  circleNote: { fontSize: 12, color: colors.gray[500], marginTop: 4, marginBottom: spacing.md },
  tierBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.full, marginBottom: spacing.sm },
  tierLabel: { fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.6 },
  tierRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.md },
  leaderCard: {
    width: 150,
    alignItems: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.xl,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.brand[200],
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  leaderName: { fontSize: fontSize.base, fontWeight: '800', color: colors.gray[900], marginTop: spacing.sm },
  leaderTitle: { fontSize: fontSize.xs, color: colors.gray[500], marginTop: 1 },
  youTag: { fontSize: 10, fontWeight: '800', color: colors.brand[600], marginTop: 3 },
  sectionTitle: { fontSize: fontSize.lg, fontWeight: '800', color: colors.gray[900], marginBottom: spacing.sm },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.sm },
  addBizBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.full, backgroundColor: colors.brand[50] },
  addBizText: { fontSize: fontSize.sm, fontWeight: '700', color: colors.brand[600] },
  roleLine: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  bizCard: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.gray[200],
  },
  bizHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  bizIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  bizName: { fontSize: fontSize.md, fontWeight: '800', color: colors.gray[900] },
  bizStats: { fontSize: fontSize.xs, color: colors.gray[500], marginTop: 2 },
  headsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md },
  headChip: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 5, paddingLeft: 5, paddingRight: 12, borderRadius: radius.full, backgroundColor: colors.gray[100] },
  headName: { fontSize: fontSize.sm, fontWeight: '700', color: colors.gray[900], maxWidth: 140 },
  headRole: { fontSize: 10, color: colors.gray[500] },
  groupLabel: { fontSize: 11, fontWeight: '800', color: colors.gray[500], textTransform: 'uppercase', letterSpacing: 0.5 },
  memberGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, marginTop: spacing.sm },
  member: { width: 64, alignItems: 'center' },
  memberName: { fontSize: 11, fontWeight: '600', color: colors.gray[800], marginTop: 4, maxWidth: 64 },
  memberTitle: { fontSize: 9, color: colors.gray[500], maxWidth: 64 },
  bizActions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  personName: { fontSize: fontSize.base, fontWeight: '700', color: colors.gray[900] },
  personTitle: { fontSize: fontSize.xs, color: colors.gray[500], marginTop: 1 },
  muted: { fontSize: fontSize.sm, color: colors.gray[400] },
  placeBtn: { backgroundColor: colors.brand[600], paddingHorizontal: 14, paddingVertical: 7, borderRadius: radius.full },
  placeText: { color: colors.white, fontWeight: '700', fontSize: fontSize.sm },
});
