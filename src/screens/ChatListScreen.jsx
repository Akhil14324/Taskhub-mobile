import { memo, useEffect, useState, useMemo, useCallback } from 'react';
import { View, Text, FlatList, StyleSheet, TextInput, Alert, ScrollView } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Swipeable } from 'react-native-gesture-handler';
import { useAuth } from '../context/AuthContext';
import { useChat } from '../context/ChatContext';
import { useColors } from '../context/ThemeContext';
import { useLang } from '../context/LanguageContext';
import { spacing, radius, fontSize } from '../theme/theme';
import { Screen } from '../components/UI';
import Modal from '../components/Modal';
import AnimatedPressable from '../components/AnimatedPressable';
import { SkeletonList } from '../components/Skeleton';
import SmartImage from '../components/SmartImage';
import { FadeInItem } from '../components/StaggeredFadeIn';
import { BrandedRefresh } from '../components/BrandedRefreshControl';
import api from '../api/client';
import { glass } from '../theme/glass';
import { SlideGroup, SlideItem } from '../components/SlideGroup';
import { firstName } from '../utils/names';

function formatChatTime(dateStr, t) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '';
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const msgDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diffDays = Math.round((today - msgDay) / (1000 * 60 * 60 * 24));
  if (diffDays === 0) {
    return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  }
  if (diffDays === 1) return t('yesterday');
  if (diffDays < 7) {
    return d.toLocaleDateString('en-US', { weekday: 'short' });
  }
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit' });
}

const TOUCH = typeof window === 'undefined' || !window.matchMedia
  || window.matchMedia('(pointer: coarse)').matches || window.matchMedia('(hover: none)').matches;

const ConversationItem = memo(function ConversationItem({ item, userId, colors, styles, t, getDynamic, isOnline, onPress, onShowOptions, onDelete }) {
  const isGroup = item.type === 'group';
  const title = isGroup
    ? getDynamic(item.name)
    : getDynamic(item.participants?.find((p) => String(p.id) !== String(userId))?.name) || t('unknown');
  const lastMsg = item.last_message;
  const senderPrefix = isGroup && lastMsg && !lastMsg.deleted_at && lastMsg.sender_id
    ? (() => {
        const sender = item.participants?.find((p) => String(p.id) === String(lastMsg.sender_id));
        const name = sender ? getDynamic(sender.name) : '';
        return name ? `${firstName(name)}: ` : '';
      })()
    : '';
  const otherPerson = !isGroup ? item.participants?.find((p) => String(p.id) !== String(userId)) : null;
  const unread = item.unread_count > 0;
  const mine = !!lastMsg && !lastMsg.deleted_at && String(lastMsg.sender_id) === String(userId);
  const preview = lastMsg
    ? lastMsg.deleted_at
      ? t('messageDeleted')
      : `${senderPrefix}${getDynamic(lastMsg.body) || t('attachment')}`
    : t('noMessagesYet');

  const renderRightActions = useCallback(() => (
    <AnimatedPressable
      style={styles.deleteAction}
      haptic="medium"
      onPress={() => {
        Alert.alert(
          t('deleteChat'),
          '',
          [
            { text: t('cancel'), style: 'cancel' },
            {
              text: t('delete'),
              style: 'destructive',
              onPress: () => onDelete(item.id),
            },
          ]
        );
      }}
    >
      <Ionicons name="trash" size={22} color={colors.white} />
    </AnimatedPressable>
  ), [styles, t, colors, onDelete, item.id]);

  const row = (
      <AnimatedPressable
        style={styles.convItem}
        haptic="light"
        onPress={() => onPress(item.id)}
        onLongPress={() => onShowOptions(item)}
        delayLongPress={350}
        // Right-click on a computer opens the same options as a long press on a phone.
        onContextMenu={(e) => { e?.preventDefault?.(); onShowOptions(item); }}
      >
        <View style={styles.avatar}>
          {isGroup ? (
            <Ionicons name="people" size={22} color={colors.indigo[600]} />
          ) : otherPerson?.profile_picture ? (
            <SmartImage source={otherPerson.profile_picture} style={styles.avatarImg} />
          ) : (
            <Text style={styles.avatarText}>{title?.charAt(0)?.toUpperCase() || '?'}</Text>
          )}
          {isOnline && <View style={styles.onlineDot} />}
        </View>
        <View style={styles.convContent}>
          <View style={styles.convHeader}>
            <View style={styles.titleRow}>
              <Text style={[styles.convTitle, unread && styles.convTitleUnread]} numberOfLines={1}>{title}</Text>
            </View>
            {lastMsg && (
              <Text style={[styles.convTime, unread && styles.convTimeUnread]} numberOfLines={1}>
                {formatChatTime(lastMsg.created_at, t)}
              </Text>
            )}
          </View>
          <View style={styles.previewRow}>
            <View style={styles.previewLeft}>
              {mine && <Ionicons name="checkmark" size={16} color={colors.gray[400]} style={{ marginRight: 3, marginTop: 2 }} />}
              <Text style={[styles.convPreview, unread && styles.convPreviewUnread]} numberOfLines={1}>{preview}</Text>
            </View>
            {unread && (
              <View style={styles.unreadBadge}>
                <Text style={styles.unreadText}>{item.unread_count > 99 ? '99+' : item.unread_count}</Text>
              </View>
            )}
          </View>
        </View>
      </AnimatedPressable>
  );
  // With a mouse, the swipe wrapper read a click with the slightest movement as the start of a swipe and
  // swallowed it, so the chat did not open. Swipe-to-delete stays on touch screens only.
  if (!TOUCH) return row;
  return (
    <Swipeable renderRightActions={renderRightActions} overshootRight={false}>
      {row}
    </Swipeable>
  );
});

export default function ChatListScreen({ onOpen, activeId, onCollapse } = {}) {
  const { user } = useAuth();
  const { conversations, fetchConversations, totalUnread, onlineUsers, createConversation, deleteConversation, markRead } = useChat();
  const colors = useColors();
  const { t, lang, translateDynamic, getDynamic } = useLang();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const [refreshing, setRefreshing] = useState(false);
  const [showNewModal, setShowNewModal] = useState(false);
  const [users, setUsers] = useState([]);
  const [selected, setSelected] = useState([]);
  const [chatType, setChatType] = useState('direct');
  const [groupName, setGroupName] = useState('');
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState('users');
  const [loading, setLoading] = useState(true);

  const styles = useMemo(() => createStyles(colors), [colors]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      await fetchConversations();
      if (mounted) setLoading(false);
    })();
    return () => { mounted = false; };
  }, [fetchConversations]);

  // Translate conversation titles and last messages when in Telugu
  useEffect(() => {
    if (lang !== 'te' || conversations.length === 0) return;
    const texts = [];
    conversations.forEach((conv) => {
      if (conv.type === 'group' && conv.name) texts.push(conv.name);
      conv.participants?.forEach((p) => { if (p.name) texts.push(p.name); });
      if (conv.last_message?.body) texts.push(conv.last_message.body);
    });
    users.forEach((u) => { if (u.name) texts.push(u.name); });
    const unique = [...new Set(texts)];
    if (unique.length > 0) translateDynamic(unique);
  }, [conversations, users, lang, translateDynamic]);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchConversations();
    setRefreshing(false);
  };

  const fetchUsers = useCallback(async () => {
    try {
      const res = await api.get('/chat/users', { __skipOops: true });
      setUsers(res.data.users || []);
    } catch {
      // ignore
    }
  }, []);
  // The Users tab lists everyone, not only people there is already a chat with.
  useEffect(() => { fetchUsers(); }, [fetchUsers]);

  const [find, setFind] = useState('');
  const [opening, setOpening] = useState(null);

  const isAdmin = ['admin', 'super_admin'].includes(user?.role);

  const openNewModal = () => {
    setSelected([]);
    setChatType('direct');
    setGroupName('');
    setSearch('');
    fetchUsers();
    setShowNewModal(true);
  };

  const toggleSelect = (userId) => {
    setSelected((prev) => {
      if (prev.includes(userId)) return prev.filter((id) => id !== userId);
      if (chatType === 'direct') return [userId];
      return [...prev, userId];
    });
  };

  const handleCreate = async () => {
    const recipients = selected.filter((id) => String(id) !== String(user?.id));
    if (recipients.length === 0) return;
    if (chatType === 'direct' && recipients.length !== 1) return;
    if (chatType === 'group' && !isAdmin) return;
    if (chatType === 'group' && !groupName.trim()) return;
    if (chatType === 'group' && recipients.length < 2) return;
    try {
      const conv = await createConversation(chatType, recipients, groupName.trim() || undefined);
      setShowNewModal(false);
      if (onOpen) onOpen(conv.id); else navigation.navigate('ChatThread', { conversationId: conv.id });
    } catch (err) {
      Alert.alert(t('somethingWentWrong'), err.response?.data?.error || t('failedCreateConversation'));
    }
  };

  const handleMarkConversationRead = useCallback(async (conversationId) => {
    const conv = conversations.find((c) => c.id === conversationId);
    const lastMsg = conv?.last_message;
    if (lastMsg && conv?.unread_count > 0) {
      try {
        await markRead(conversationId, lastMsg.id);
        await fetchConversations();
      } catch {
        // ignore
      }
    }
  }, [conversations, markRead, fetchConversations]);

  const showChatOptions = useCallback((item) => {
    const options = [
      { text: t('cancel'), style: 'cancel' },
    ];
    if (item.unread_count > 0) {
      options.unshift({
        text: t('markAsRead'),
        onPress: () => handleMarkConversationRead(item.id),
      });
    }
    options.unshift({
      text: t('delete'),
      style: 'destructive',
      onPress: () => {
        Alert.alert(
          t('deleteChat'),
          '',
          [
            { text: t('cancel'), style: 'cancel' },
            {
              text: t('delete'),
              style: 'destructive',
              onPress: async () => {
                try {
                  await deleteConversation(item.id);
                } catch {
                  // ignore
                }
              },
            },
          ]
        );
      },
    });
    Alert.alert(t('chatOptions'), '', options);
  }, [t, handleMarkConversationRead, deleteConversation]);

  const filteredUsers = users.filter((u) =>
    u.name?.toLowerCase().includes(search.toLowerCase()) ||
    u.username?.toLowerCase().includes(search.toLowerCase())
  );

  const tabs = useMemo(
    () => [
      { key: 'users', type: 'direct', label: t('users') },
      { key: 'groups', type: 'group', label: t('groups') },
    ],
    [t]
  );
  const needle = find.trim().toLowerCase();
  const filteredConversations = useMemo(
    () => conversations.filter((c) => {
      if (c.type !== tabs.find((tab) => tab.key === activeTab).type) return false;
      if (!needle) return true;
      const names = c.type === 'group' ? [c.name] : (c.participants || []).filter((p) => String(p.id) !== String(user?.id)).flatMap((p) => [p.name, p.username]);
      return names.some((n) => n?.toLowerCase().includes(needle));
    }),
    [conversations, activeTab, tabs, needle, user?.id]
  );
  // People without a chat in the list yet (or whose chat was removed): one tap opens it.
  const otherPeople = useMemo(() => {
    if (activeTab !== 'users') return [];
    const have = new Set(conversations.filter((c) => c.type === 'direct')
      .flatMap((c) => (c.participants || []).map((p) => String(p.id))));
    return users.filter((u) => String(u.id) !== String(user?.id) && !have.has(String(u.id))
      && (!needle || u.name?.toLowerCase().includes(needle) || u.username?.toLowerCase().includes(needle)));
  }, [activeTab, conversations, users, user?.id, needle]);
  // Unread messages waiting on each tab, so a group message is noticed while Users is open.
  const unreadOf = (type) => conversations.reduce((n, c) => n + (c.type === type ? c.unread_count || 0 : 0), 0);

  const handleDeleteConversation = useCallback(async (conversationId) => {
    try { await deleteConversation(conversationId); } catch { /* ignore */ }
  }, [deleteConversation]);

  const handlePressConversation = useCallback((conversationId) => {
    if (onOpen) onOpen(conversationId);
    else navigation.navigate('ChatThread', { conversationId });
  }, [navigation, onOpen]);

  const startWith = async (person) => {
    if (opening) return;
    setOpening(person.id);
    try {
      const conv = await createConversation('direct', [person.id]);
      setFind('');
      handlePressConversation(conv.id);
    } catch (err) {
      Alert.alert(t('somethingWentWrong'), err.response?.data?.error || t('failedCreateConversation'));
    } finally {
      setOpening(null);
    }
  };

  const renderItem = useCallback(({ item, index }) => {
    const isGroup = item.type === 'group';
    const otherParticipant = !isGroup ? item.participants?.find((p) => String(p.id) !== String(user.id)) : null;
    const isOnline = !!(otherParticipant && onlineUsers.has(otherParticipant.id));
    return (
      <FadeInItem index={index}>
        <View style={activeId != null && String(activeId) === String(item.id) ? { backgroundColor: colors.brand[50] } : null}>
        <ConversationItem
          item={item}
          userId={user.id}
          colors={colors}
          styles={styles}
          t={t}
          getDynamic={getDynamic}
          isOnline={isOnline}
          onPress={handlePressConversation}
          onShowOptions={showChatOptions}
          onDelete={handleDeleteConversation}
        />
        </View>
      </FadeInItem>
    );
  }, [user.id, colors, styles, t, getDynamic, onlineUsers, handlePressConversation, showChatOptions, handleDeleteConversation, activeId]);

  if (loading) return (
    <Screen style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>{t('chat')}</Text>
      </View>
      <SkeletonList count={8} type="conversation" />
    </Screen>
  );

  return (
    <Screen style={styles.container} bottomOffset={56}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>{t('chat')}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
          {!!onCollapse && (
            <AnimatedPressable onPress={onCollapse} style={styles.newBtn} haptic="light" accessibilityLabel="Hide conversations" dataSet={{ tip: 'Hide conversations' }}>
              <Ionicons name="chevron-back" size={22} color={colors.gray[500]} />
            </AnimatedPressable>
          )}
          <AnimatedPressable onPress={openNewModal} style={styles.newBtn} haptic="light">
            <Ionicons name="create-outline" size={22} color={colors.brand[600]} />
          </AnimatedPressable>
        </View>
      </View>
      <SlideGroup style={styles.tabRow} pillStyle={{ borderRadius: radius.full }}>
        {tabs.map((tab) => (
          <SlideItem key={tab.key} active={activeTab === tab.key}>
            <AnimatedPressable
              onPress={() => setActiveTab(tab.key)}
              water
              style={styles.tab}
              haptic="light"
            >
              <Text style={[styles.tabText, activeTab === tab.key && styles.tabTextActive]}>
                {tab.label}{unreadOf(tab.type) ? ` (${unreadOf(tab.type) > 99 ? '99+' : unreadOf(tab.type)})` : ''}
              </Text>
            </AnimatedPressable>
          </SlideItem>
        ))}
      </SlideGroup>
      <TextInput
        style={styles.findInput}
        value={find}
        onChangeText={setFind}
        placeholder={t('searchUsers')}
        placeholderTextColor={colors.gray[400]}
        accessibilityLabel="Search chats and people"
      />
      <FlatList
        data={filteredConversations}
        keyExtractor={(item) => item.id.toString()}
        renderItem={renderItem}
        extraData={lang}
        style={{ flex: 1 }}
        refreshControl={<BrandedRefresh refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerStyle={filteredConversations.length === 0 && !otherPeople.length ? styles.emptyContainer : { paddingBottom: 90 + insets.bottom }}
        initialNumToRender={12}
        maxToRenderPerBatch={8}
        windowSize={10}
        removeClippedSubviews
        ListFooterComponent={(
          <View>
            {otherPeople.length > 0 && (
              <View>
                <Text style={styles.peopleHead}>Start a chat</Text>
                {otherPeople.map((p) => (
                  <AnimatedPressable key={p.id} onPress={() => startWith(p)} style={styles.convItem} accessibilityLabel={`Chat with ${p.name}`}>
                    <View style={styles.avatar}>
                      {p.profile_picture ? <SmartImage source={p.profile_picture} style={styles.avatarImg} /> : <Text style={styles.avatarText}>{p.name?.charAt(0)?.toUpperCase() || '?'}</Text>}
                      {onlineUsers.has(p.id) && <View style={styles.onlineDot} />}
                    </View>
                    <View style={styles.convContent}>
                      <Text style={styles.convTitle} numberOfLines={1}>{getDynamic(p.name)}</Text>
                      <Text style={styles.convPreview} numberOfLines={1}>{opening === p.id ? 'Opening...' : `@${p.username}`}</Text>
                    </View>
                  </AnimatedPressable>
                ))}
              </View>
            )}
            {filteredConversations.length > 0 && (
              <Text style={{ textAlign: 'center', fontSize: fontSize.xs, color: colors.gray[400], paddingVertical: spacing.lg }}>Messages are deleted after 30 days</Text>
            )}
          </View>
        )}
        ListEmptyComponent={otherPeople.length ? null : 
          <View style={styles.emptyState}>
            <Ionicons name="chatbubbles-outline" size={48} color={colors.gray[300]} />
            <Text style={styles.emptyText}>{t('noConversations')}</Text>
            <AnimatedPressable onPress={openNewModal} style={styles.emptyBtn} haptic="light">
              <Text style={styles.emptyBtnText}>{t('startAChat')}</Text>
            </AnimatedPressable>
          </View>
        }
      />
      <Modal open={showNewModal} onClose={() => setShowNewModal(false)} title={t('newConversation')}>
        <View style={styles.modalContent}>
          <View style={styles.typeRow}>
            <AnimatedPressable
              style={[styles.typeBtn, chatType === 'direct' && styles.typeBtnActive]}
              onPress={() => { setChatType('direct'); setSelected([]); }}
              haptic="light"
            >
              <Ionicons name="person" size={16} color={chatType === 'direct' ? colors.white : colors.gray[600]} />
              <Text style={[styles.typeBtnText, chatType === 'direct' && styles.typeBtnTextActive]}>{t('direct')}</Text>
            </AnimatedPressable>
            {isAdmin && (
              <AnimatedPressable
                style={[styles.typeBtn, chatType === 'group' && styles.typeBtnActive]}
                onPress={() => { setChatType('group'); setSelected([]); }}
                haptic="light"
              >
                <Ionicons name="people" size={16} color={chatType === 'group' ? colors.white : colors.gray[600]} />
                <Text style={[styles.typeBtnText, chatType === 'group' && styles.typeBtnTextActive]}>{t('group')}</Text>
              </AnimatedPressable>
            )}
          </View>

          {chatType === 'group' && (
            <TextInput
              style={styles.groupNameInput}
              value={groupName}
              onChangeText={setGroupName}
              placeholder={t('groupName')}
              placeholderTextColor={colors.gray[400]}
            />
          )}

          <TextInput
            style={styles.searchInput}
            value={search}
            onChangeText={setSearch}
            placeholder={t('searchUsers')}
            placeholderTextColor={colors.gray[400]}
          />

          <ScrollView style={styles.userList} showsVerticalScrollIndicator={false}>
            {filteredUsers.map((item) => (
              <AnimatedPressable
                key={item.id.toString()}
                style={[styles.userItem, selected.includes(item.id) && styles.userItemSelected]}
                onPress={() => toggleSelect(item.id)}
                haptic="light"
              >
                <View style={styles.userAvatar}>
                  <Text style={styles.userAvatarText}>{item.name?.charAt(0)?.toUpperCase() || '?'}</Text>
                </View>
                <View style={styles.userInfo}>
                  <Text style={styles.userName}>{getDynamic(item.name)}</Text>
                  <Text style={styles.userEmail}>{item.username}</Text>
                </View>
                {selected.includes(item.id) && (
                  <Ionicons name="checkmark" size={20} color={colors.brand[600]} />
                )}
              </AnimatedPressable>
            ))}
          </ScrollView>

          <View style={styles.modalActions}>
            <AnimatedPressable
              style={styles.cancelBtn}
              onPress={() => setShowNewModal(false)}
              haptic="light"
            >
              <Text style={styles.cancelBtnText}>{t('cancel')}</Text>
            </AnimatedPressable>
            <AnimatedPressable
              style={[styles.createBtn, selected.length === 0 && styles.createBtnDisabled]}
              onPress={handleCreate}
              disabled={selected.length === 0}
              haptic="light"
            >
              <Text style={styles.createBtnText}>
                {chatType === 'group' ? t('createGroup') : t('startChat')}
              </Text>
            </AnimatedPressable>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const createStyles = (colors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.white },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.gray[200],
  },
  headerTitle: { fontSize: fontSize.xl, fontWeight: '700', color: colors.gray[900] },
  newBtn: { padding: spacing.xs },
  tabRow: {
    flexDirection: 'row',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.gray[200],
  },
  tab: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.full,
  },
  tabActive: {},
  tabText: { fontSize: fontSize.sm, fontWeight: '500', color: colors.gray[600] },
  tabTextActive: { color: colors.brand[700], fontWeight: '700' },
  convItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.gray[200],
    backgroundColor: colors.white,
  },
  deleteAction: {
    backgroundColor: colors.red[500],
    justifyContent: 'center',
    alignItems: 'center',
    width: 72,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.brand[100],
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  avatarText: { fontSize: fontSize.lg, fontWeight: '600', color: colors.brand[700] },
  onlineDot: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.green[500],
    borderWidth: 2,
    borderColor: colors.white,
  },
  convContent: { flex: 1 },
  convHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: spacing.sm },
  convTitle: { fontSize: fontSize.base, fontWeight: '600', color: colors.gray[900] },
  convTitleUnread: { fontWeight: '700' },
  convTimeUnread: { color: colors.brand[600], fontWeight: '600' },
  convPreviewUnread: { color: colors.gray[800], fontWeight: '600' },
  previewLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', minWidth: 0 },
  avatarImg: { width: '100%', height: '100%', borderRadius: 999 },
  convTime: { fontSize: fontSize.xs, color: colors.gray[400], marginLeft: spacing.sm },
  previewRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  findInput: {
    marginHorizontal: spacing.md, marginVertical: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: 8, borderRadius: radius.full,
    borderWidth: 1, borderColor: colors.gray[200], color: colors.gray[900], fontSize: fontSize.sm,
  },
  peopleHead: { fontSize: fontSize.xs, fontWeight: '700', color: colors.gray[500], textTransform: 'uppercase', paddingHorizontal: spacing.md, paddingTop: spacing.lg, paddingBottom: spacing.xs },
  unreadBadge: {
    backgroundColor: colors.brand[600],
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    marginLeft: 6,
  },
  unreadText: { color: colors.white, fontSize: fontSize.xs, fontWeight: '700' },
  optionsBtn: { padding: spacing.xs },
  convPreview: { fontSize: fontSize.sm, color: colors.gray[500], marginTop: 2 },
  emptyContainer: { flex: 1 },
  emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xl },
  emptyText: { fontSize: fontSize.base, color: colors.gray[500], marginTop: spacing.md, marginBottom: spacing.lg },
  emptyBtn: {
    backgroundColor: colors.brand[600],
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
  },
  emptyBtnText: { color: colors.white, fontSize: fontSize.base, fontWeight: '600' },
  modalContent: { paddingBottom: spacing.xl },
  typeRow: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md },
  typeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.gray[100],
    overflow: 'hidden',
  },
  typeBtnActive: { backgroundColor: colors.brand[600] },
  typeBtnText: { fontSize: fontSize.sm, fontWeight: '500', color: colors.gray[600] },
  typeBtnTextActive: { color: colors.white },
  groupNameInput: {
    borderWidth: 1,
    borderColor: colors.gray[200],
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: fontSize.base,
    color: colors.gray[900],
    marginBottom: spacing.md,
  },
  searchInput: {
    borderWidth: 1,
    borderColor: colors.gray[200],
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: fontSize.base,
    color: colors.gray[900],
    marginBottom: spacing.md,
  },
  userList: { maxHeight: 250 },
  userItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
  },
  userItemSelected: { backgroundColor: colors.brand[50] },
  userAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.brand[100],
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
  },
  userAvatarText: { fontSize: fontSize.sm, fontWeight: '600', color: colors.brand[700] },
  userInfo: { flex: 1 },
  userName: { fontSize: fontSize.base, fontWeight: '500', color: colors.gray[900] },
  userEmail: { fontSize: fontSize.xs, color: colors.gray[500] },
  modalActions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  cancelBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.gray[100],
  },
  cancelBtnText: { fontSize: fontSize.base, fontWeight: '500', color: colors.gray[600] },
  createBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.brand[600],
  },
  createBtnDisabled: { opacity: 0.5 },
  createBtnText: { fontSize: fontSize.base, fontWeight: '600', color: colors.white },
});
