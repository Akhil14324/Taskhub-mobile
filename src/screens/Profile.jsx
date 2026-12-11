import { useState, useEffect, useCallback, useMemo } from 'react';
import { View, Text, StyleSheet, ScrollView, Alert, Platform } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as ImagePicker from 'expo-image-picker';
import { Avatar } from '../components/kit';
import NotificationSettingsCard from '../components/NotificationSettingsCard';
import PreferencesCard from '../components/PreferencesCard';
import FeaturesCard from '../components/FeaturesCard';
import { invalidateDirectory } from '../hooks/useDirectory';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../context/AuthContext';
import { useLang } from '../context/LanguageContext';
import { useColors } from '../context/ThemeContext';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import api from '../api/client';
import Modal from '../components/Modal';
import { Card, Badge, ErrorBanner, SuccessBanner, EmptyState, ProgressBar } from '../components/UI';
import { PrimaryButton, SecondaryButton, DangerButton } from '../components/Button';
import { Input } from '../components/Input';
import { spacing, radius, fontSize } from '../theme/theme';
import AnimatedPressable from '../components/AnimatedPressable';
import { SkeletonBlock } from '../components/Skeleton';
import { BrandedRefresh } from '../components/BrandedRefreshControl';
import BackTitle from '../components/BackTitle';
import { useNotifications } from '../context/NotificationContext';
import { showToast } from '../utils/events';

function getRoleStyles(colors) {
  return {
    super_admin: { bg: colors.purple[100], text: colors.purple[700] },
    admin: { bg: colors.indigo[100], text: colors.indigo[700] },
    user: { bg: colors.brand[100], text: colors.brand[600] },
  };
}

const ROLE_LABEL = {
  super_admin: 'superAdmin',
  admin: 'admin',
  user: 'user',
};

function getStatusBadge(colors) {
  return {
    active: { bg: colors.green[100], text: colors.green[700] },
    warned: { bg: colors.amber[100], text: colors.amber[700] },
    inactive: { bg: colors.gray[100], text: colors.gray[600] },
  };
}

function formatDate(dateStr, lang) {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleDateString(lang === 'te' ? 'te-IN' : 'en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

export default function Profile() {
  const { user, logout, refreshUser } = useAuth();
  const { t, lang, translateDynamic, getDynamic } = useLang();
  const colors = useColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const isAdmin = ['admin', 'super_admin'].includes(user?.role);
  const { pushState, enablePush } = useNotifications();

  const [stats, setStats] = useState(null);
  const [businesses, setBusinesses] = useState([]);
  const [warnings, setWarnings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editPhoto, setEditPhoto] = useState(null);
  const [editError, setEditError] = useState('');
  const [editSuccess, setEditSuccess] = useState('');
  const [savingName, setSavingName] = useState(false);

  const [pwModalOpen, setPwModalOpen] = useState(false);
  const [pwForm, setPwForm] = useState({ current_password: '', new_password: '', confirm_password: '' });
  const [pwError, setPwError] = useState('');
  const [pwSuccess, setPwSuccess] = useState('');
  const [savingPw, setSavingPw] = useState(false);

  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);

  const fetchAll = useCallback(async () => {
    try {
      const results = await Promise.allSettled([
        api.get('/users/me/stats'),
        api.get('/users/me/businesses'),
        api.get('/users/me/warnings'),
      ]);
      if (results[0].status === 'fulfilled') setStats(results[0].value.data);
      if (results[1].status === 'fulfilled') setBusinesses(results[1].value.data.businesses || []);
      if (results[2].status === 'fulfilled') setWarnings(results[2].value.data.warnings || []);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  // Translate dynamic content when in Telugu
  useEffect(() => {
    if (lang !== 'te') return;
    const texts = [];
    if (user?.name) texts.push(user.name);
    if (user?.business_name) texts.push(user.business_name);
    businesses.forEach((biz) => { if (biz.name) texts.push(biz.name); });
    warnings.forEach((w) => {
      if (w.task_title) texts.push(w.task_title);
      if (w.message) texts.push(w.message);
      if (w.sent_by_name) texts.push(w.sent_by_name);
    });
    const unique = [...new Set(texts)];
    if (unique.length > 0) translateDynamic(unique);
  }, [user, businesses, warnings, lang, translateDynamic]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchAll();
  };

  const handleLogout = () => {
    Alert.alert(t('logout'), t('areYouSureContinue'), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('logout'), style: 'destructive', onPress: () => logout() },
    ]);
  };

  const openDeleteModal = () => {
    setDeletePassword('');
    setDeleteError('');
    setDeleteModalOpen(true);
  };

  const handleDeleteAccount = async () => {
    if (!deletePassword) {
      setDeleteError(t('allFieldsRequired'));
      return;
    }
    setDeleteError('');
    setDeleting(true);
    try {
      await api.delete('/auth/me', { data: { password: deletePassword } });
      await logout();
    } catch (err) {
      setDeleteError(err.response?.data?.error || t('failedDeleteAccount'));
    } finally {
      setDeleting(false);
    }
  };

  const openEditModal = () => {
    setEditName(user?.name || '');
    setEditUsername(user?.username || '');
    setEditPhoto(null);
    setEditError('');
    setEditSuccess('');
    setEditModalOpen(true);
  };

  const pickPhoto = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.7,
      });
      const asset = !result.canceled && result.assets?.[0];
      if (asset) setEditPhoto({ uri: asset.uri, type: asset.mimeType || 'image/jpeg', name: asset.fileName || `profile_${Date.now()}.jpg` });
    } catch {
      setEditError('Could not open your photos');
    }
  };

  const uploadPhoto = async ({ uri, type, name }) => {
    const formData = new FormData();
    if (Platform.OS === 'web') {
      const blob = await (await fetch(uri)).blob();
      formData.append('file', blob.type === type ? blob : new Blob([blob], { type }), name);
    } else {
      formData.append('file', { uri, type, name });
    }
    await api.post('/chat/upload-profile-picture', formData, Platform.OS === 'web' ? undefined : { headers: { 'Content-Type': 'multipart/form-data' } });
  };

  const handleEditSave = async () => {
    const trimmed = editName.trim();
    const handle = editUsername.trim().toLowerCase();
    if (!trimmed) {
      setEditError(t('nameRequired'));
      return;
    }
    if (!/^[a-z0-9._-]{3,30}$/.test(handle)) {
      setEditError('Username must be lowercase letters, numbers, dot, dash or underscore (3–30 characters, no spaces)');
      return;
    }
    setEditError('');
    setSavingName(true);
    try {
      // The name and username go first: a taken username must not leave a half-saved profile.
      await api.put('/users/me', { name: trimmed, username: handle });
      if (editPhoto) await uploadPhoto(editPhoto);
      invalidateDirectory();
      await refreshUser();
      setEditSuccess(t('profileUpdated'));
      setEditModalOpen(false);
      setTimeout(() => setEditSuccess(''), 3000);
    } catch (err) {
      setEditError(err.response?.data?.error || t('failedUpdateProfile'));
    } finally {
      setSavingName(false);
    }
  };

  const openPwModal = () => {
    setPwForm({ current_password: '', new_password: '', confirm_password: '' });
    setPwError('');
    setPwModalOpen(true);
  };

  const handlePwSave = async () => {
    if (!pwForm.current_password || !pwForm.new_password) {
      setPwError(t('allFieldsRequired'));
      return;
    }
    if (pwForm.new_password.length < 8) {
      setPwError(t('passwordMinLength'));
      return;
    }
    if (!/[A-Z]/.test(pwForm.new_password)) {
      setPwError(t('passwordUppercaseError'));
      return;
    }
    if (!/[a-z]/.test(pwForm.new_password)) {
      setPwError(t('passwordLowercaseError'));
      return;
    }
    if (!/[0-9]/.test(pwForm.new_password)) {
      setPwError(t('passwordNumberError'));
      return;
    }
    if (pwForm.new_password !== pwForm.confirm_password) {
      setPwError(t('passwordsDoNotMatch'));
      return;
    }
    setPwError('');
    setSavingPw(true);
    try {
      await api.put('/users/me/password', {
        current_password: pwForm.current_password,
        new_password: pwForm.new_password,
      });
      setPwSuccess(t('passwordUpdated'));
      setPwModalOpen(false);
      setTimeout(() => setPwSuccess(''), 3000);
    } catch (err) {
      setPwError(err.response?.data?.error || t('failedUpdatePassword'));
    } finally {
      setSavingPw(false);
    }
  };

  const roleStyles = useMemo(() => getRoleStyles(colors), [colors]);

  if (loading) return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: spacing.lg }}>
      <View style={{ alignItems: 'center', marginBottom: spacing.xl, marginTop: spacing.xxl }}>
        <View style={{ width: 80, height: 80, borderRadius: 40, backgroundColor: colors.gray[200] }} />
        <View style={{ height: spacing.md }} />
        <SkeletonBlock width={120} height={20} />
        <View style={{ height: spacing.xs }} />
        <SkeletonBlock width={80} height={14} />
      </View>
      <View style={{ gap: spacing.md }}>
        <SkeletonBlock width="100%" height={80} />
        <SkeletonBlock width="100%" height={120} />
        <SkeletonBlock width="100%" height={60} />
      </View>
    </ScrollView>
  );

  const roleBadgeStyle = (roleStyles[user?.role] || roleStyles.user);
  const roleLabel = t(ROLE_LABEL[user?.role] || 'user');
  const statusBadgeStyle = (getStatusBadge(colors)[user?.status] || getStatusBadge(colors).active);

  const userStats = [
    { label: t('tasksCompleted'), value: stats?.tasks_completed ?? 0, icon: 'checkmark-circle-outline', color: colors.green[600], bg: colors.green[50] },
    { label: t('tasksPending'), value: stats?.tasks_pending ?? 0, icon: 'time-outline', color: colors.yellow[600], bg: colors.yellow[50] },
    { label: t('completionRate'), value: `${stats?.completion_rate ?? 0}%`, icon: 'trending-up-outline', color: colors.brand[600], bg: colors.brand[50] },
    { label: t('warnings'), value: stats?.warnings_count ?? 0, icon: 'warning-outline', color: colors.red[600], bg: colors.red[50] },
  ];

  const adminStats = [
    { label: t('businesses'), value: stats?.businesses_count ?? 0, icon: 'business-outline', color: colors.brand[600], bg: colors.brand[50] },
    { label: t('users'), value: stats?.total_users ?? 0, icon: 'people-outline', color: colors.purple[600], bg: colors.purple[50] },
    { label: t('totalTasks'), value: stats?.total_tasks ?? 0, icon: 'clipboard-outline', color: colors.gray[600], bg: colors.gray[100] },
  ];

  const statTiles = isAdmin ? adminStats : userStats;
  const showWarnings = !isAdmin || (stats?.warnings_count ?? 0) > 0;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingTop: insets.top, paddingBottom: insets.bottom + spacing.xxxl }]}
      refreshControl={<BrandedRefresh refreshing={refreshing} onRefresh={onRefresh} />}
    >
      <View style={{ marginBottom: spacing.md }}>
        <BackTitle title={t('profile')} style={{ fontSize: fontSize.xxl, fontWeight: '800', color: colors.gray[900] }} />
      </View>

      {/* Header Card */}
      <Card style={styles.headerCard}>
        <View style={styles.headerRow}>
          <Avatar name={user?.name} uri={user?.profile_picture} size={64} />
          <View style={styles.headerInfo}>
            <Text style={styles.userName}>{getDynamic(user?.name)}</Text>
            <View style={styles.headerBadges}>
              {!user?.is_owner && (
                <Badge bg={roleBadgeStyle.bg} color={roleBadgeStyle.text}>
                  {user?.display_title || roleLabel}
                </Badge>
              )}
              <Badge bg={statusBadgeStyle.bg} color={statusBadgeStyle.text}>
                {t(user?.status || 'active')}
              </Badge>
            </View>
          </View>
          <AnimatedPressable onPress={openEditModal} style={styles.editBtn} haptic="light">
            <Ionicons name="create-outline" size={16} color={colors.gray[600]} />
            <Text style={styles.editBtnText}>{t('editProfile')}</Text>
          </AnimatedPressable>
        </View>
        {editSuccess && <SuccessBanner message={editSuccess} style={{ marginTop: spacing.md }} />}
      </Card>

      {/* Stats */}
      <View style={styles.statsGrid}>
        {statTiles.map((stat) => (
          <Card key={stat.label} style={styles.statCard}>
            <View style={[styles.statIcon, { backgroundColor: stat.bg }]}>
              <Ionicons name={stat.icon} size={20} color={stat.color} />
            </View>
            <Text style={styles.statValue}>{stat.value}</Text>
            <Text style={styles.statLabel}>{stat.label}</Text>
          </Card>
        ))}
      </View>

      {/* Businesses */}
      <Card style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <Ionicons name="business-outline" size={18} color={colors.gray[400]} />
          <Text style={styles.sectionTitle}>{t('assignedBusinesses')}</Text>
        </View>
        {businesses.length === 0 ? (
          <Text style={styles.emptyText}>{t('notAssignedToBusiness')}</Text>
        ) : (
          <View style={styles.badgeRow}>
            {businesses.map((biz) => {
              const m = user?.memberships?.find((x) => x.business_id === biz.id);
              return (
                <Badge key={biz.id} bg={colors.brand[100]} color={colors.brand[700]}>
                  {getDynamic(biz.name)}{m && !user?.is_owner ? ` · ${m.title || m.designation_label}` : ''}
                </Badge>
              );
            })}
          </View>
        )}
      </Card>

      {/* Notifications */}
      <Card style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <Ionicons name="notifications-outline" size={18} color={colors.gray[400]} />
          <Text style={styles.sectionTitle}>Notifications on this device</Text>
        </View>
        <Text style={styles.emptyText}>
          {pushState === 'granted' ? 'On — you’ll get alerts for tasks, @mentions, reminders and chats.'
            : pushState === 'denied' ? 'Blocked. Allow notifications for this site in your browser/phone settings.'
              : pushState === 'needs-install' ? 'On iPhone, add TaskHub to your Home Screen first (Share → Add to Home Screen), then open it from there.'
                : pushState === 'unconfigured' ? 'Push isn’t configured on this build yet (Firebase keys missing).'
                  : pushState === 'unsupported' ? 'This browser doesn’t support push notifications.'
                    : 'Off — turn them on so you never miss a task.'}
        </Text>
        <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md }}>
          {pushState === 'default' && (
            <PrimaryButton onPress={async () => { const r = await enablePush(); if (r === 'granted') showToast({ message: 'Notifications are on', tone: 'success' }); }} style={{ flex: 1 }}>
              Turn on notifications
            </PrimaryButton>
          )}
          {pushState === 'granted' && (
            <SecondaryButton onPress={() => api.post('/notifications/test').then(() => showToast({ message: 'Test sent — check your notifications', tone: 'success' })).catch(() => showToast({ message: 'Could not send a test', tone: 'error' }))} style={{ flex: 1 }}>
              Send me a test
            </SecondaryButton>
          )}
        </View>
      </Card>
      <PreferencesCard />
      <NotificationSettingsCard />
      <FeaturesCard />

      {/* Account Details */}
      <Card style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>{t('accountDetails')}</Text>
        <View style={styles.detailsGrid}>
          <View style={styles.detailItem}>
            <View style={styles.detailIcon}>
              <Ionicons name="person-outline" size={16} color={colors.gray[400]} />
            </View>
            <View>
              <Text style={styles.detailLabel}>{t('username')}</Text>
              <Text style={styles.detailValue}>{user?.username}</Text>
            </View>
          </View>
          <View style={styles.detailItem}>
            <View style={styles.detailIcon}>
              <Ionicons name="calendar-outline" size={16} color={colors.gray[400]} />
            </View>
            <View>
              <Text style={styles.detailLabel}>{t('memberSince')}</Text>
              <Text style={styles.detailValue}>{formatDate(user?.created_at, lang)}</Text>
            </View>
          </View>
          <View style={styles.detailItem}>
            <View style={styles.detailIcon}>
              <Ionicons name="shield-outline" size={16} color={colors.gray[400]} />
            </View>
            <View>
              <Text style={styles.detailLabel}>{t('role')}</Text>
              <Text style={styles.detailValue}>{roleLabel}</Text>
            </View>
          </View>
          <View style={styles.detailItem}>
            <View style={styles.detailIcon}>
              <Ionicons name="person-outline" size={16} color={colors.gray[400]} />
            </View>
            <View>
              <Text style={styles.detailLabel}>{t('statusLabel')}</Text>
              <Text style={styles.detailValue}>{t(user?.status || 'active')}</Text>
            </View>
          </View>
        </View>
      </Card>

      {/* Security */}
      <Card style={styles.sectionCard}>
        <View style={styles.securityRow}>
          <View style={styles.securityInfo}>
            <Ionicons name="lock-closed-outline" size={18} color={colors.gray[400]} />
            <View>
              <Text style={styles.sectionTitle}>{t('security')}</Text>
              <Text style={styles.securitySubtext}>{t('changePassword')}</Text>
            </View>
          </View>
          <SecondaryButton onPress={openPwModal} style={styles.pwBtn}>
            <Ionicons name="lock-closed-outline" size={16} color={colors.gray[600]} />
            <Text> {t('changePassword')}</Text>
          </SecondaryButton>
        </View>
        {pwSuccess && <SuccessBanner message={pwSuccess} style={{ marginTop: spacing.md }} />}
      </Card>

      {/* Warnings History */}
      {showWarnings && (
        <Card style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <Ionicons name="warning-outline" size={18} color={colors.amber[500]} />
            <Text style={styles.sectionTitle}>{t('warningsHistory')}</Text>
          </View>
          {warnings.length === 0 ? (
            <Text style={styles.emptyText}>{t('noWarnings')}</Text>
          ) : (
            <View style={styles.warningsList}>
              {warnings.map((w) => (
                <View key={w.id} style={styles.warningItem}>
                  <View style={styles.warningHeader}>
                    <Text style={styles.warningTitle}>{getDynamic(w.task_title)}</Text>
                    <Text style={styles.warningDate}>{formatDate(w.created_at, lang)}</Text>
                  </View>
                  <Text style={styles.warningMessage}>{getDynamic(w.message)}</Text>
                  {w.sent_by_name && (
                    <Text style={styles.warningSender}>{t('sentBy')} {getDynamic(w.sent_by_name)}</Text>
                  )}
                </View>
              ))}
            </View>
          )}
        </Card>
      )}

      {/* Legal */}
      <Card style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>{t('legal')}</Text>
        <AnimatedPressable
          style={styles.legalRow}
          onPress={() => navigation.navigate('Legal', { doc: 'privacy' })}
          haptic="light"
        >
          <Ionicons name="shield-checkmark-outline" size={18} color={colors.gray[500]} />
          <Text style={styles.legalText}>{t('privacyPolicy')}</Text>
          <Ionicons name="chevron-forward-outline" size={16} color={colors.gray[400]} />
        </AnimatedPressable>
        <AnimatedPressable
          style={styles.legalRow}
          onPress={() => navigation.navigate('Legal', { doc: 'terms' })}
          haptic="light"
        >
          <Ionicons name="document-text-outline" size={18} color={colors.gray[500]} />
          <Text style={styles.legalText}>{t('termsOfService')}</Text>
          <Ionicons name="chevron-forward-outline" size={16} color={colors.gray[400]} />
        </AnimatedPressable>
      </Card>

      {/* Danger Zone */}
      <Card style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>{t('dangerZone')}</Text>
        <DangerButton onPress={handleLogout} style={styles.logoutBtn}>
          <Ionicons name="log-out-outline" size={18} color={colors.white} />
          <Text> {t('logout')}</Text>
        </DangerButton>
        <DangerButton onPress={openDeleteModal} style={styles.logoutBtn}>
          <Ionicons name="trash-outline" size={18} color={colors.white} />
          <Text> {t('deleteAccount')}</Text>
        </DangerButton>
      </Card>

      {/* Edit Modal */}
      <Modal open={editModalOpen} onClose={() => setEditModalOpen(false)} title={t('editProfile')}>
        {editError && <ErrorBanner message={editError} />}
        <AnimatedPressable onPress={pickPhoto} haptic="light" style={{ alignSelf: 'center', marginBottom: spacing.md }}>
          <Avatar name={editName || user?.name} uri={editPhoto?.uri || user?.profile_picture} size={88} />
          <View style={styles.cameraBadge}>
            <Ionicons name="camera" size={15} color="#fff" />
          </View>
        </AnimatedPressable>
        <Text style={styles.photoHint}>{editPhoto ? 'New photo selected. Save to apply.' : 'Tap the photo to change it'}</Text>
        <Input label={t('name')} value={editName} onChangeText={setEditName} placeholder={t('namePlaceholder')} autoCapitalize="words" />
        <Input label={t('username')} value={editUsername} onChangeText={(v) => setEditUsername(v.toLowerCase().replace(/\s/g, ''))} placeholder="Unique, lowercase username" autoCapitalize="none" />
        <View style={styles.modalActions}>
          <SecondaryButton onPress={() => setEditModalOpen(false)} style={{ flex: 1, marginRight: spacing.sm }}>
            {t('cancel')}
          </SecondaryButton>
          <PrimaryButton onPress={handleEditSave} loading={savingName} style={{ flex: 1, marginLeft: spacing.sm }}>
            {savingName ? t('saving') : t('saveChanges')}
          </PrimaryButton>
        </View>
      </Modal>

      {/* Delete Account Modal */}
      <Modal open={deleteModalOpen} onClose={() => setDeleteModalOpen(false)} title={t('deleteAccount')}>
        {deleteError && <ErrorBanner message={deleteError} />}
        <Text style={styles.deleteWarning}>{t('deleteAccountConfirm')}</Text>
        <Text style={styles.deleteSubtext}>{t('deleteAccountPasswordPrompt')}</Text>
        <Input label={t('password')} value={deletePassword} onChangeText={setDeletePassword} placeholder={t('passwordPlaceholder')} secureTextEntry />
        <View style={styles.modalActions}>
          <SecondaryButton onPress={() => setDeleteModalOpen(false)} style={{ flex: 1, marginRight: spacing.sm }}>
            {t('cancel')}
          </SecondaryButton>
          <DangerButton onPress={handleDeleteAccount} loading={deleting} style={{ flex: 1, marginLeft: spacing.sm }}>
            {deleting ? t('deleting') : t('deleteAccount')}
          </DangerButton>
        </View>
      </Modal>

      {/* Password Modal */}
      <Modal open={pwModalOpen} onClose={() => setPwModalOpen(false)} title={t('changePassword')}>
        {pwError && <ErrorBanner message={pwError} />}
        <Input label={t('currentPassword')} value={pwForm.current_password} onChangeText={(v) => setPwForm({ ...pwForm, current_password: v })} placeholder={t('enterCurrentPassword')} secureTextEntry />
        <Input label={t('newPassword')} value={pwForm.new_password} onChangeText={(v) => setPwForm({ ...pwForm, new_password: v })} placeholder={t('passwordMinLengthPlaceholder')} secureTextEntry />
        <Input label={t('confirmNewPassword')} value={pwForm.confirm_password} onChangeText={(v) => setPwForm({ ...pwForm, confirm_password: v })} placeholder={t('reenterNewPassword')} secureTextEntry />
        <View style={styles.modalActions}>
          <SecondaryButton onPress={() => setPwModalOpen(false)} style={{ flex: 1, marginRight: spacing.sm }}>
            {t('cancel')}
          </SecondaryButton>
          <PrimaryButton onPress={handlePwSave} loading={savingPw} style={{ flex: 1, marginLeft: spacing.sm }}>
            {savingPw ? t('updating') : t('updatePassword')}
          </PrimaryButton>
        </View>
      </Modal>
    </ScrollView>
  );
}

const createStyles = (colors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.page,
  },
  content: {
    padding: spacing.lg,
    paddingBottom: spacing.xxxl,
    gap: spacing.md,
  },
  headerCard: {
    padding: spacing.lg,
  },
  headerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap', // on a phone the Edit button drops under the name instead of squeezing it to three lines
    alignItems: 'center',
    gap: spacing.md,
  },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: fontSize.xxl,
    fontWeight: '700',
  },
  headerInfo: {
    flex: 1,
    minWidth: 150,
  },
  userName: {
    fontSize: fontSize.xl,
    fontWeight: '700',
    color: colors.gray[900],
    marginBottom: spacing.xs,
  },
  headerBadges: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.gray[100],
    borderRadius: radius.md,
  },
  editBtnText: {
    fontSize: fontSize.sm,
    color: colors.gray[600],
    fontWeight: '500',
  },
  legalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    minHeight: 44,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.gray[200],
  },
  legalText: {
    flex: 1,
    fontSize: fontSize.base,
    color: colors.gray[800],
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  statCard: {
    flex: 1,
    minWidth: 96,
    padding: spacing.md,
  },
  statIcon: {
    width: 32,
    height: 32,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  statValue: {
    fontSize: fontSize.xxl,
    fontWeight: '700',
    color: colors.gray[900],
  },
  statLabel: {
    fontSize: fontSize.sm,
    color: colors.gray[500],
  },
  sectionCard: {
    padding: spacing.lg,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginBottom: spacing.md,
  },
  sectionTitle: {
    fontSize: fontSize.base,
    fontWeight: '600',
    color: colors.gray[700],
  },
  emptyText: {
    fontSize: fontSize.sm,
    color: colors.gray[400],
    fontStyle: 'italic',
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  detailsGrid: {
    gap: spacing.md,
  },
  detailItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  detailIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    backgroundColor: colors.gray[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailLabel: {
    fontSize: fontSize.xs,
    color: colors.gray[400],
  },
  detailValue: {
    fontSize: fontSize.sm,
    fontWeight: '500',
    color: colors.gray[900],
  },
  securityRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  securityInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  securitySubtext: {
    fontSize: fontSize.xs,
    color: colors.gray[400],
  },
  pwBtn: {
    paddingVertical: spacing.sm,
  },
  warningsList: {
    gap: spacing.sm,
  },
  warningItem: {
    backgroundColor: colors.amber[50],
    borderWidth: 1,
    borderColor: colors.amber[100],
    borderRadius: radius.md,
    padding: spacing.md,
  },
  warningHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  warningTitle: {
    fontSize: fontSize.sm,
    fontWeight: '600',
    color: colors.gray[900],
    flex: 1,
  },
  warningDate: {
    fontSize: fontSize.xs,
    color: colors.gray[400],
  },
  warningMessage: {
    fontSize: fontSize.sm,
    color: colors.amber[700],
  },
  warningSender: {
    fontSize: fontSize.xs,
    color: colors.gray[500],
    marginTop: spacing.xs,
  },
  logoutBtn: {
    marginTop: spacing.md,
    paddingVertical: spacing.md,
  },
  deleteWarning: {
    fontSize: fontSize.sm,
    color: colors.red[700],
    marginBottom: spacing.sm,
  },
  deleteSubtext: {
    fontSize: fontSize.xs,
    color: colors.gray[500],
    marginBottom: spacing.md,
  },
  modalActions: {
    flexDirection: 'row',
    marginTop: spacing.md,
  },
  cameraBadge: {
    position: 'absolute', right: -2, bottom: -2, width: 28, height: 28, borderRadius: 14,
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brand[600],
    borderWidth: 2, borderColor: colors.white,
  },
  photoHint: { fontSize: fontSize.xs, color: colors.gray[500], textAlign: 'center', marginBottom: spacing.md },
});
