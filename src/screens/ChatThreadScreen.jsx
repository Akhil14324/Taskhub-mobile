import { memo, useEffect, useState, useMemo, useRef, useCallback } from 'react';
import {
  View, Text, FlatList, TextInput, TouchableOpacity, StyleSheet,
  Platform, ActivityIndicator,
  Modal, Pressable, Linking, Alert, ScrollView, Dimensions, Keyboard, Image,
} from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import * as SecureStore from '../utils/secureStorage';
import { API_URL } from '../api/client';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  withRepeat,
  withSequence,
  runOnJS,
  interpolate,
  Extrapolation,
} from 'react-native-reanimated';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as Clipboard from 'expo-clipboard';
import { createAudioPlayer, useAudioRecorder, useAudioRecorderState, AudioModule, RecordingPresets, setAudioModeAsync } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { useAuth } from '../context/AuthContext';
import { useChat } from '../context/ChatContext';
import { useColors } from '../context/ThemeContext';
import { useLang } from '../context/LanguageContext';
import { spacing, radius, fontSize } from '../theme/theme';
import { Screen } from '../components/UI';
import SmartImage from '../components/SmartImage';
import BottomSheet from '../components/BottomSheet';
import BackCloser from '../components/BackCloser';
import HeroImage from '../components/HeroImage';
import SharedTodosCard from '../components/SharedTodosCard';
import SharedTaskCard from '../components/SharedTaskCard';
import MentionSuggestions from '../components/MentionSuggestions';
import { activeMentionQuery, completeMention } from '../utils/quickAdd';
import { openQuickAdd } from '../utils/events';
import AnimatedPressable from '../components/AnimatedPressable';
import TypingIndicator from '../components/TypingIndicator';
import { glass } from '../theme/glass';

const DELETE_WINDOW_MS = 15 * 60 * 1000;
const EDIT_WINDOW_MS = 30 * 60 * 1000;

// Reactions are icons, stored as these short keys. Older reactions saved as emoji map to the nearest icon.
const REACTION_ICONS = {
  like: 'thumbs-up', love: 'heart', laugh: 'happy', wow: 'alert-circle', sad: 'sad', thanks: 'hand-right',
};
const REACTION_KEYS = Object.keys(REACTION_ICONS);
const LEGACY_REACTIONS = { '👍': 'like', '❤️': 'love', '😂': 'laugh', '😮': 'wow', '😢': 'sad', '🙏': 'thanks' };
const reactionIcon = (key) => REACTION_ICONS[key] || REACTION_ICONS[LEGACY_REACTIONS[key]] || 'happy-outline';
const MAX_RECORDING_SECONDS = 5 * 60;
const SCREEN_WIDTH = Dimensions.get('window').width;
const MAX_IMAGE_SIZE = Math.min(SCREEN_WIDTH * 0.6, 240);

// Module-level ref: only one audio plays at a time. Holds the stop() fn of the active audio.
let activeAudioStopRef = null;

const AudioMessage = memo(function AudioMessage({ uri, isOwn, colors, styles, t }) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const playerRef = useRef(null);
  const subscriptionRef = useRef(null);

  const stop = useCallback(() => {
    try {
      const player = playerRef.current;
      if (player) {
        player.pause();
        player.seekTo(0);
      }
    } catch {
      // player may have been released
    }
    setIsPlaying(false);
    setProgress(0);
  }, []);

  const play = useCallback(() => {
    // Stop any other currently-playing audio
    if (activeAudioStopRef && activeAudioStopRef !== stop) {
      activeAudioStopRef();
    }
    try {
      let player = playerRef.current;
      if (!player) {
        player = createAudioPlayer({ uri });
        playerRef.current = player;
        subscriptionRef.current = player.addListener('playbackStatusUpdate', (status) => {
          if (status.didJustFinish) {
            stop();
          } else if (status.isLoaded && status.duration > 0) {
            setDuration(status.duration * 1000);
            setProgress(status.currentTime / status.duration);
          }
        });
      }
      activeAudioStopRef = stop;
      setIsPlaying(true);
      setProgress(0);
      setDuration(0);
      player.seekTo(0);
      player.play();
    } catch {
      // ignore
    }
  }, [stop, uri]);

  const toggle = useCallback(() => {
    if (isPlaying) {
      stop();
    } else {
      play();
    }
  }, [isPlaying, play, stop]);

  useEffect(() => {
    return () => {
      if (activeAudioStopRef === stop) activeAudioStopRef = null;
      try {
        if (subscriptionRef.current) {
          subscriptionRef.current.remove();
          subscriptionRef.current = null;
        }
      } catch {
        // ignore
      }
      try {
        if (playerRef.current) {
          playerRef.current.release();
          playerRef.current = null;
        }
      } catch {
        playerRef.current = null;
      }
    };
  }, [stop]);

  const fmt = (ms) => {
    const totalSec = Math.floor(ms / 1000);
    return `${Math.floor(totalSec / 60)}:${String(totalSec % 60).padStart(2, '0')}`;
  };

  return (
    <AnimatedPressable style={styles.audioBubble} onPress={toggle} haptic="light">
      <Ionicons name={isPlaying ? 'pause' : 'play'} size={24} color={isOwn ? colors.white : colors.gray[700]} />
      <View style={styles.audioProgressContainer}>
        <View style={[styles.audioProgressBar, isOwn && styles.audioProgressBarOwn]}>
          {isPlaying && (
            <View style={[styles.audioProgressFill, isOwn && styles.audioProgressFillOwn, { width: `${Math.min(progress * 100, 100)}%` }]} />
          )}
        </View>
        <Text style={[styles.audioText, isOwn && styles.msgTextOwn]}>
          {isPlaying && duration > 0 ? `${fmt(progress * duration)} / ${fmt(duration)}` : t('voiceMessage')}
        </Text>
      </View>
    </AnimatedPressable>
  );
});

// A mouse or trackpad: messages get buttons on hover, because there is nothing to swipe or long-press with.
const HAS_MOUSE = Platform.OS === 'web' && typeof window !== 'undefined' && !!window.matchMedia?.('(any-hover: hover)').matches;
// A touch screen (phone, tablet, touch laptop) gets swipe to reply.
const SWIPE_TO_REPLY = Platform.OS !== 'web' || (typeof window !== 'undefined' && !!window.matchMedia?.('(any-pointer: coarse)').matches);
function buzz() {
  try { if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(12); else Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch { /* no vibration here */ }
}

function MessageActions({ item, onReply, onMore, colors, styles }) {
  const buttons = [
    ['happy-outline', 'React', () => onMore(item)],
    ['arrow-undo-outline', 'Reply', () => onReply(item)],
    ['ellipsis-horizontal', 'More: edit, delete, copy, forward, pin', () => onMore(item)],
  ];
  return (
    // Hidden until the row is hovered or one of the buttons has keyboard focus (public/index.html).
    <View dataSet={{ msgActions: '1' }} style={styles.msgActions}>
      {buttons.map(([icon, label, press]) => (
        <AnimatedPressable key={icon} onPress={press} accessibilityLabel={label} dataSet={{ tip: label.split(':')[0] }} style={styles.msgActionBtn}>
          <Ionicons name={icon} size={16} color={colors.gray[600]} />
        </AnimatedPressable>
      ))}
    </View>
  );
}

const MessageItem = memo(function MessageItem({ item, prevMsg, nextMsg, isFirst, isGroup, user, participantMap, participantCount, lastReadId, colors, styles, t, lang, getDynamic, formatTime, onLongPress, onReply, onReact, scrollToMessage, isHighlighted }) {
  const isOwn = item.senderId === user.id;
  // A shared to-do/task card looks the same for the person who sent it and the person who gets it
  // (neutral bubble, same card), so colours follow `tone`, while the side still follows `isOwn`.
  const hasCard = item.meta?.kind === 'todos' || item.meta?.kind === 'task';
  const tone = isOwn && !hasCard;
  // A run = consecutive messages from one person on one day. The first one carries the tail and
  // (in groups) the name; the last one carries the avatar, like WhatsApp.
  const showAvatar = !prevMsg || prevMsg.senderId !== item.senderId || getDayKey(prevMsg.createdAt) !== getDayKey(item.createdAt);
  const isGrouped = !!nextMsg && nextMsg.senderId === item.senderId && getDayKey(nextMsg.createdAt) === getDayKey(item.createdAt);
  const isDeleted = item.deleted_at !== null;
  const otherParticipantCount = Math.max(participantCount - 1, 0);
  const allRead = isOwn && item.readBy && otherParticipantCount > 0 &&
    item.readBy.length >= otherParticipantCount;

  const currentDay = getDayKey(item.createdAt);
  const prevDay = prevMsg ? getDayKey(prevMsg.createdAt) : null;
  const showDateHeader = isFirst || currentDay !== prevDay;

  const isUnread = !isOwn && item.id > lastReadId;
  const showUnreadSeparator = isUnread && (!prevMsg || prevMsg.id <= lastReadId || getDayKey(prevMsg.createdAt) !== currentDay);

  const sender = participantMap?.get(String(item.senderId));
  const profilePic = sender?.profile_picture;

  const translateX = useSharedValue(0);
  const replyIconOpacity = useSharedValue(0);

  // WhatsApp-style swipe to reply: drag a message to the right; past the line the reply icon fills and a
  // tick of vibration says it will reply on release. A finger's small up/down wobble no longer cancels it
  // (it used to fail after 5 px), while a clear vertical move still scrolls the list. Touch only: with a
  // mouse a drag selects text, and the hover buttons do the same job.
  const pan = Gesture.Pan()
    .enabled(SWIPE_TO_REPLY && !isDeleted)
    .activeOffsetX(12)
    .failOffsetY([-18, 18])
    .onUpdate((e) => {
      const x = Math.max(0, Math.min(e.translationX, 96));
      translateX.value = x < 72 ? x : 72 + (x - 72) * 0.35; // a little resistance past the line
      replyIconOpacity.value = interpolate(x, [0, 56], [0, 1], Extrapolation.CLAMP);
    })
    .onEnd((e) => {
      if (e.translationX > 56) {
        runOnJS(buzz)();
        runOnJS(onReply)(item);
      }
      translateX.value = withSpring(0, { damping: 20, stiffness: 300 });
      replyIconOpacity.value = withSpring(0);
    });

  const rowStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  // Right-click opens the same actions. Selected text, links and pictures keep the browser's own menu.
  const latest = useRef({});
  latest.current = { item, onLongPress };
  const contextRef = useCallback((el) => {
    if (!HAS_MOUSE || !el || typeof el.addEventListener !== 'function' || el.__msgMenu) return;
    el.__msgMenu = true;
    el.addEventListener('contextmenu', (e) => {
      if (String(window.getSelection?.() || '') || e.target.closest?.('a, img, input, textarea')) return;
      if (latest.current.item.deleted_at) return;
      e.preventDefault();
      latest.current.onLongPress(latest.current.item);
    });
  }, []);
  const actions = HAS_MOUSE && !isDeleted
    ? <MessageActions item={item} onReply={onReply} onMore={onLongPress} colors={colors} styles={styles} />
    : null;

  const iconStyle = useAnimatedStyle(() => ({
    opacity: replyIconOpacity.value,
  }));

  return (
    <View>
      {showDateHeader && currentDay && (
        <View style={styles.dateSeparator}>
          <Text {...glass('inset')} style={styles.dateSeparatorText}>{formatDateLabel(item.createdAt, lang, t)}</Text>
        </View>
      )}
      {showUnreadSeparator && (
        <View style={styles.unreadSeparator}>
          <Text {...glass('inset')} style={styles.unreadText}>{t('unreadMessages')}</Text>
        </View>
      )}
      <View style={styles.swipeRowWrapper}>
        <GestureDetector gesture={pan}>
          <Animated.View
            style={[styles.msgRowAnimated, isOwn ? styles.msgRowOwn : styles.msgRowOther, rowStyle]}
          >
            <Pressable
              ref={contextRef}
              dataSet={{ msgRow: '1' }}
              onLongPress={() => onLongPress(item)}
              delayLongPress={400}
              style={[styles.msgRow, isOwn ? styles.msgRowOwn : styles.msgRowOther, isGrouped && styles.msgRowGrouped]}
            >
              {isGroup && !isOwn && (
                isGrouped ? <View style={styles.msgAvatarSpacer} /> : profilePic ? (
                  <SmartImage source={profilePic} style={styles.msgAvatar} />
                ) : (
                  <View style={[styles.msgAvatar, styles.msgAvatarFallback]}>
                    <Text style={styles.msgAvatarLetter}>{(item.senderName || '?').charAt(0).toUpperCase()}</Text>
                  </View>
                )
              )}
              {isOwn && actions}
              {/* Reactions hang under the bubble, so a reacted message keeps room for them. */}
              <View style={[styles.bubbleWrapper, !!item.reactions && Object.keys(item.reactions).length > 0 && styles.bubbleReacted]}>
                <View style={[styles.msgBubble, tone ? styles.msgBubbleOwn : styles.msgBubbleOther, hasCard && styles.msgBubbleCard, showAvatar && (isOwn ? styles.tailOwn : styles.tailOther), isHighlighted && styles.msgBubbleHighlighted]}>
                  {isGroup && showAvatar && !isOwn && (
                    <Text style={[styles.senderName, { color: nameShade(colors, item.senderId) }]} numberOfLines={1}>{getDynamic(item.senderName)}</Text>
                  )}
                  {isDeleted ? (
                    <Text style={styles.deletedMsg}>
                      {item.deleted_by && item.deleted_by !== item.senderId
                        ? t('messageDeletedByAdmin')
                        : t('messageDeleted')}
                    </Text>
                  ) : (
                    <>
                      {item.replyTo && (
                        <Pressable
                          onPress={() => scrollToMessage?.(item.replyTo.id)}
                          style={[styles.replyPreview, tone && styles.replyPreviewOwn]}
                        >
                          <View style={styles.replyBar} />
                          <View style={styles.replyContent}>
                            <Text style={[styles.replyName, tone && styles.replyNameOwn]}>
                              {getDynamic(item.replyTo.senderName)}
                            </Text>
                            <Text style={[styles.replyText, tone && styles.replyTextOwn]} numberOfLines={1}>
                              {item.replyTo.body || (item.replyTo.attachmentUrl ? t('attachment') : '')}
                            </Text>
                          </View>
                        </Pressable>
                      )}
                      {item.meta?.kind === 'todos' && <SharedTodosCard meta={item.meta} isOwn={isOwn} />}
                      {item.meta?.kind === 'task' && <SharedTaskCard meta={item.meta} isOwn={isOwn} />}
                      {!!item.meta?.kind && !['todos', 'task'].includes(item.meta.kind) && !item.body && (
                        <Text style={[styles.msgText, tone && styles.msgTextOwn]}>Shared item. Refresh the app to see it.</Text>
                      )}
                      {item.body && <Text style={[styles.msgText, tone && styles.msgTextOwn]} selectable>{getDynamic(item.body)}</Text>}
                      {item.attachmentUrl && item.attachmentType?.startsWith('image/') && (
                        <HeroImage source={item.attachmentUrl} thumbStyle={styles.msgImage} />
                      )}
                      {item.attachmentUrl && item.attachmentType?.startsWith('audio/') && (
                        <AudioMessage uri={item.attachmentUrl} isOwn={tone} colors={colors} styles={styles} t={t} />
                      )}
                      {item.attachmentUrl && !item.attachmentType?.startsWith('image/') && !item.attachmentType?.startsWith('audio/') && (
                        <AnimatedPressable onPress={async () => {
                          try {
                            const token = await SecureStore.getItemAsync('token');
                            const proxyUrl = `${API_URL}/chat/attachment/${item.id}?token=${token}`;
                            await WebBrowser.openBrowserAsync(proxyUrl);
                          } catch {
                            try {
                              const token = await SecureStore.getItemAsync('token');
                              await Linking.openURL(`${API_URL}/chat/attachment/${item.id}?token=${token}`);
                            } catch {
                              Alert.alert(t('error'), t('cannotOpenAttachment'));
                            }
                          }
                        }} haptic="light">
                          <Text style={[styles.attachmentLink, tone && styles.attachmentLinkOwn]}>{t('viewAttachment')}</Text>
                        </AnimatedPressable>
                      )}
                    </>
                  )}
                  <View style={styles.msgMeta}>
                    <Text style={[styles.msgTime, tone && styles.msgTimeOwn]}>{formatTime(item.createdAt)}</Text>
                    {item.isEdited && <Text style={[styles.editedLabel, tone && styles.msgTimeOwn]}>{t('edited')}</Text>}
                    {isOwn && !isDeleted && (
                      <Ionicons name={allRead ? 'checkmark-done' : 'checkmark'} size={15} color={tone ? (allRead ? '#fff' : 'rgba(255,255,255,0.6)') : (allRead ? colors.brand[600] : colors.gray[400])} />
                    )}
                  </View>
                </View>
                {item.reactions && Object.keys(item.reactions).length > 0 && (
                  <View style={[styles.reactionsRow, isOwn ? styles.reactionsRowOwn : styles.reactionsRowOther]}>
                    {Object.entries(item.reactions).map(([emoji, users]) => (
                      <AnimatedPressable key={emoji} style={[styles.reactionBadge, isOwn && styles.reactionBadgeOwn]} onPress={() => onReact(item.id, emoji)} haptic="light">
                        <Ionicons name={reactionIcon(emoji)} size={14} color={colors.brand[600]} />
                        <Text style={[styles.reactionCount, isOwn && styles.reactionCountOwn]}>{users.length}</Text>
                      </AnimatedPressable>
                    ))}
                  </View>
                )}
              </View>
              {!isOwn && actions}
            </Pressable>
          </Animated.View>
        </GestureDetector>
        <Animated.View
          pointerEvents="none"
          style={[styles.swipeReplyIcon, isOwn ? styles.swipeReplyIconOwn : styles.swipeReplyIconOther, iconStyle]}
        >
          <Ionicons name="arrow-undo" size={20} color={colors.brand[600]} />
        </Animated.View>
      </View>
    </View>
  );
});

// Group senders are told apart by a shade of the brand red (the UI has one colour).
function nameShade(colors, id) {
  const shades = [500, 600, 700, 800, 400, 900];
  return colors.brand[shades[Math.abs(Number(id) || 0) % shades.length]] || colors.brand[600];
}

function getDayKey(dateStr) {
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-CA');
}

function formatDateLabel(dateStr, lang, t) {
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '';
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const msgDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diffDays = Math.round((today - msgDay) / (1000 * 60 * 60 * 24));
  if (diffDays === 0) return t('today');
  if (diffDays === 1) return t('yesterday');
  const locale = lang === 'te' ? 'te-IN' : 'en-GB';
  return msgDay.toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export default function ChatThreadScreen({ conversationId: openId, embedded = false, leading = null } = {}) {
  const { user } = useAuth();
  const {
    conversations, messages: allMessages, typingUsers, onlineUsers, connected,
    loadMessages, sendMessage, markRead, sendTypingStart, sendTypingStop,
    uploadFile, setActiveConversation, fetchConversations, deleteMessage, reactToMessage,
    editMessage, forwardMessage, pinMessage, fetchPinnedMessage, updateLastSeen, muteConversation,
    pinnedMessage, fetchConversation,
  } = useChat();
  const colors = useColors();
  const { t, lang, translateDynamic, getDynamic } = useLang();
  const navigation = useNavigation();
  const route = useRoute();
  const insets = useSafeAreaInsets();
  const conversationId = openId ?? route.params?.conversationId;
  // The shared message list can still hold the previous chat for a frame when another one opens;
  // only ever show, and mark as read, what belongs to this conversation.
  const messages = useMemo(
    () => allMessages.filter((m) => String(m.conversationId) === String(conversationId)),
    [allMessages, conversationId]
  );

  const [text, setText] = useState('');
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [showDeleteSheet, setShowDeleteSheet] = useState(false);

  const [replyTo, setReplyTo] = useState(null);
  const [reactionTarget, setReactionTarget] = useState(null);
  const [editingMessage, setEditingMessage] = useState(null);
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);
  const [floatingDate, setFloatingDate] = useState(null);
  const [toast, setToast] = useState(null);
  const toastOpacity = useSharedValue(0);
  const toastTranslateY = useSharedValue(20);
  const toastTimerRef = useRef(null);
  const showToast = useCallback((message) => {
    setToast(message);
    toastOpacity.value = withTiming(1, { duration: 250 });
    toastTranslateY.value = withSpring(0, { damping: 16, stiffness: 250, mass: 0.7 });
    clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      toastOpacity.value = withTiming(0, { duration: 250 });
      toastTranslateY.value = withTiming(20, { duration: 250 });
      setTimeout(() => setToast(null), 250);
    }, 2000);
  }, [toastOpacity, toastTranslateY]);
  const toastStyle = useAnimatedStyle(() => ({
    opacity: toastOpacity.value,
    transform: [{ translateY: toastTranslateY.value }],
  }));
  const scrollBtnScale = useSharedValue(0);
  const scrollBtnStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scrollBtnScale.value }],
  }));
  useEffect(() => {
    scrollBtnScale.value = showScrollToBottom
      ? withSpring(1, { damping: 14, stiffness: 300, mass: 0.5 })
      : withSpring(0, { damping: 16, stiffness: 300, mass: 0.5 });
  }, [showScrollToBottom, scrollBtnScale]);
  const [showForwardModal, setShowForwardModal] = useState(null);
  const [showAttachSheet, setShowAttachSheet] = useState(false);
  const [highlightedMessageId, setHighlightedMessageId] = useState(null);
  const [recording, setRecording] = useState(false);
  const [recordDuration, setRecordDuration] = useState(0);
  const [waveformBars, setWaveformBars] = useState([]);
  const [pendingRecordingUri, setPendingRecordingUri] = useState(null);
  const recorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true });
  const recorderState = useAudioRecorderState(recorder, 100);
  const recordingRef = useRef(false);
  const waveformRef = useRef([]);
  const recorderAvailable = !!recorder && typeof recorder.record === 'function';
  const recordDotScale = useSharedValue(1);
  const recordInputOpacity = useSharedValue(1);

  // Keyboard handling — animated, no re-renders
  const keyboardOffset = useSharedValue(0);
  const keyboardBarStyle = useAnimatedStyle(() => ({
    marginBottom: keyboardOffset.value,
  }));

  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardDidShow', (e) => {
      keyboardOffset.value = withTiming(e.endCoordinates.height + 4, { duration: 200 });
    });
    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      keyboardOffset.value = withTiming(0, { duration: 200 });
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);
  useEffect(() => {
    if (recording) {
      recordDotScale.value = withRepeat(
        withSequence(
          withTiming(1.4, { duration: 600 }),
          withTiming(1, { duration: 600 }),
        ),
        -1,
        false,
      );
      recordInputOpacity.value = withTiming(0, { duration: 150 });
    } else {
      recordDotScale.value = withTiming(1, { duration: 200 });
      recordInputOpacity.value = withTiming(1, { duration: 150 });
    }
  }, [recording, recordDotScale, recordInputOpacity]);

  // Track metering for waveform visualization
  useEffect(() => {
    if (recording && recorderState?.metering != null) {
      const normalized = Math.max(0, Math.min(1, (recorderState.metering + 60) / 60));
      waveformRef.current = [...waveformRef.current, normalized].slice(-50);
      setWaveformBars([...waveformRef.current]);
    }
  }, [recording, recorderState?.metering]);

  // Auto-scroll waveform to show latest bars
  useEffect(() => {
    if (recording && waveformScrollRef.current) {
      waveformScrollRef.current.scrollToEnd({ animated: false });
    }
  }, [waveformBars, recording]);
  const recordDotStyle = useAnimatedStyle(() => ({
    transform: [{ scale: recordDotScale.value }],
  }));
  const recordInputStyle = useAnimatedStyle(() => ({
    opacity: recordInputOpacity.value,
  }));
  // Reply bar slide-in animation
  const replyBarHeight = useSharedValue(0);
  const replyBarOpacity = useSharedValue(0);
  useEffect(() => {
    if (replyTo) {
      replyBarHeight.value = withSpring(1, { damping: 16, stiffness: 300, mass: 0.6 });
      replyBarOpacity.value = withTiming(1, { duration: 200 });
    } else {
      replyBarHeight.value = withSpring(0, { damping: 16, stiffness: 300, mass: 0.6 });
      replyBarOpacity.value = withTiming(0, { duration: 150 });
    }
  }, [replyTo, replyBarHeight, replyBarOpacity]);
  const replyBarStyle = useAnimatedStyle(() => ({
    opacity: replyBarOpacity.value,
    transform: [{ translateY: interpolate(replyBarHeight.value, [0, 1], [-20, 0], Extrapolation.CLAMP) }],
  }));
  const typingTimerRef = useRef(null);
  const isTypingRef = useRef(false);
  const flatListRef = useRef(null);

  const styles = useMemo(() => createStyles(colors), [colors]);
  const conversation = conversations.find((c) => String(c.id) === String(conversationId));
  const activeTyping = typingUsers[conversationId] || [];

  // Precompute participant map for O(1) lookup per message (avoids find() in every MessageItem)
  const participantMap = useMemo(() => {
    const map = new Map();
    conversation?.participants?.forEach((p) => map.set(String(p.id), p));
    return map;
  }, [conversation]);
  const participantCount = conversation?.participants?.length || 0;

  useEffect(() => {
    setActiveConversation(conversationId);
    isFirstLoadRef.current = true;
    prevMsgCountRef.current = 0;
    setLoadFailed(false);
    let alive = true;
    // A failed first page is asked again twice before the "Try again" line shows, so opening a chat
    // never depends on a new message arriving to fill it.
    const first = async (attempt = 0) => {
      const more = await loadMessages(conversationId);
      if (!alive) return;
      if (more === null) {
        if (attempt < 2) { setTimeout(() => alive && first(attempt + 1), 900 * (attempt + 1)); return; }
        setLoadFailed(true);
        return;
      }
      setHasMore(!!more);
    };
    first();
    fetchPinnedMessage(conversationId);
    updateLastSeen();
    return () => { alive = false; setActiveConversation(null); };
  }, [conversationId, setActiveConversation, loadMessages, fetchPinnedMessage, updateLastSeen]);

  // A chat opened from a link, a notification or brought back from hidden may not be in the list yet:
  // fetch that one conversation so its name, people and read marks show without waiting for a message.
  const askedListRef = useRef(null);
  useEffect(() => {
    if (conversation || !conversationId || askedListRef.current === conversationId) return;
    askedListRef.current = conversationId;
    fetchConversation(conversationId);
  }, [conversation, conversationId, fetchConversation]);

  const retryLoad = useCallback(async () => {
    setLoadFailed(false);
    const more = await loadMessages(conversationId);
    if (more === null) setLoadFailed(true); else setHasMore(!!more);
  }, [conversationId, loadMessages]);

  // Translate messages and conversation titles when in Telugu
  useEffect(() => {
    if (lang !== 'te') return;
    const texts = [];
    if (conversation?.type === 'group' && conversation.name) texts.push(conversation.name);
    conversation?.participants?.forEach((p) => { if (p.name) texts.push(p.name); });
    messages.forEach((m) => {
      if (m.body) texts.push(m.body);
      if (m.senderName) texts.push(m.senderName);
    });
    const unique = [...new Set(texts)];
    if (unique.length > 0) translateDynamic(unique);
  }, [conversation, messages, lang, translateDynamic]);

  useEffect(() => {
    if (messages.length > 0) {
      const lastOtherMsg = [...messages].reverse().find((m) => m.senderId !== user.id);
      if (lastOtherMsg) {
        markRead(conversationId, lastOtherMsg.id);
      }
    }
  }, [messages, user.id, conversationId, markRead]);

  const prevMsgCountRef = useRef(0);
  const isFirstLoadRef = useRef(true);
  const shouldScrollToBottomRef = useRef(false);

  useEffect(() => {
    const grew = messages.length > prevMsgCountRef.current;
    prevMsgCountRef.current = messages.length;
    if (grew && messages.length > 0) {
      shouldScrollToBottomRef.current = true;
    }
  }, [messages]);

  // Scroll to bottom when content actually renders
  const handleContentSizeChange = useCallback(() => {
    if (shouldScrollToBottomRef.current) {
      shouldScrollToBottomRef.current = false;
      flatListRef.current?.scrollToEnd({ animated: !isFirstLoadRef.current });
      isFirstLoadRef.current = false;
    }
  }, []);

  const conversationTitle = useMemo(() => {
    if (!conversation) return t('chat');
    if (conversation.type === 'group') return getDynamic(conversation.name);
    const other = conversation.participants?.find((p) => String(p.id) !== String(user.id));
    return getDynamic(other?.name) || t('direct');
  }, [conversation, user.id, getDynamic]);

  const otherParticipants = conversation?.participants?.filter((p) => String(p.id) !== String(user.id)) || [];

  // "@na…" in a group chat → suggest members; @all notifies everyone.
  const mentionQuery = conversation?.type === 'group' ? activeMentionQuery(text) : null;
  const mentionCandidates = mentionQuery === null ? [] : [
    ...('all'.startsWith(mentionQuery.toLowerCase()) ? [{ id: 'all', name: 'Everyone in this group', username: 'all' }] : []),
    ...otherParticipants
      .filter((p) => p.username && (p.username.toLowerCase().includes(mentionQuery.toLowerCase()) || p.name?.toLowerCase().includes(mentionQuery.toLowerCase())))
      .slice(0, 6),
  ];
  const isOtherOnline = otherParticipants.length > 0 && otherParticipants.some((p) => onlineUsers.has(p.id));

  // ---- pasted pictures (Ctrl+V / Cmd+V, or dropped on the chat) -------------------------------------
  // They wait in a strip above the box (remove one with its cross); Send uploads them in order and the
  // typed text goes with the first one as its caption.
  const [pasted, setPasted] = useState([]); // [{ key, url, file }]
  const pastedRef = useRef([]);
  pastedRef.current = pasted;
  const isFocusedRef = useRef(true);
  useEffect(() => {
    const on = navigation.addListener?.('focus', () => { isFocusedRef.current = true; });
    const off = navigation.addListener?.('blur', () => { isFocusedRef.current = false; });
    return () => { on?.(); off?.(); };
  }, [navigation]);
  const addPictures = useCallback((files) => {
    const pics = files.filter((f) => f && /^image\//.test(f.type));
    if (!pics.length) return false;
    const big = pics.find((f) => f.size > 5 * 1024 * 1024); // the server's limit (UPLOAD_MAX_SIZE)
    if (big) { Alert.alert('Picture too large', 'Pictures up to 5 MB can be sent.'); return true; }
    setPasted((list) => [...list, ...pics.map((file, i) => ({ key: `${Date.now()}_${i}`, url: URL.createObjectURL(file), file }))].slice(0, 10));
    return true;
  }, []);
  const removePasted = useCallback((key) => {
    setPasted((list) => {
      const gone = list.find((p) => p.key === key);
      if (gone) URL.revokeObjectURL(gone.url);
      return list.filter((p) => p.key !== key);
    });
  }, []);
  useEffect(() => () => { pastedRef.current.forEach((p) => URL.revokeObjectURL(p.url)); }, []);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return undefined;
    const onPaste = (e) => {
      if (!isFocusedRef.current || editingMessage) return;
      const items = Array.from(e.clipboardData?.items || []);
      const files = items.filter((it) => it.kind === 'file').map((it) => it.getAsFile());
      if (addPictures(files)) e.preventDefault(); // plain text pastes as usual
    };
    const onDragOver = (e) => {
      if (isFocusedRef.current && Array.from(e.dataTransfer?.types || []).includes('Files')) e.preventDefault();
    };
    const onDrop = (e) => {
      if (!isFocusedRef.current || editingMessage) return;
      if (addPictures(Array.from(e.dataTransfer?.files || []))) e.preventDefault();
    };
    document.addEventListener('paste', onPaste);
    document.addEventListener('dragover', onDragOver);
    document.addEventListener('drop', onDrop);
    return () => {
      document.removeEventListener('paste', onPaste);
      document.removeEventListener('dragover', onDragOver);
      document.removeEventListener('drop', onDrop);
    };
  }, [addPictures, editingMessage]);
  const sendPasted = async (caption) => {
    const list = pastedRef.current;
    if (!list.length) return;
    const replyId = replyTo?.id || null;
    setPasted([]);
    setText('');
    setReplyTo(null);
    setUploading(true);
    try {
      for (const [i, p] of list.entries()) {
        const ext = (p.file.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
        const up = await uploadFile(p.url, p.file.type, p.file.name && p.file.name !== 'image.png' ? p.file.name : `pasted_${Date.now()}_${i}.${ext}`);
        await sendMessage(conversationId, i === 0 && caption ? caption : null, up.url, up.type, i === 0 ? replyId : null);
      }
    } catch (err) {
      Alert.alert(t('somethingWentWrong'), err?.response?.data?.error || 'The picture could not be sent.');
    } finally {
      list.forEach((p) => URL.revokeObjectURL(p.url));
      setUploading(false);
    }
  };

  const handleSend = async () => {
    const trimmed = text.trim();
    if (pasted.length) return sendPasted(trimmed);
    if (!trimmed) return;
    setText('');
    const replyId = replyTo?.id || null;
    setReplyTo(null);
    if (isTypingRef.current) {
      isTypingRef.current = false;
      sendTypingStop(conversationId);
    }
    try {
      await sendMessage(conversationId, trimmed, null, null, replyId);
    } catch {
      // ignore
    }
  };

  const handleTyping = (val) => {
    setText(val);
    if (editingMessage) return;
    if (val.trim() && !isTypingRef.current) {
      isTypingRef.current = true;
      sendTypingStart(conversationId);
    }
    clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      if (isTypingRef.current) {
        isTypingRef.current = false;
        sendTypingStop(conversationId);
      }
    }, 2000);
  };

  const handlePickAttachment = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['image/*', 'application/pdf', 'text/plain'],
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.length) return;
      const asset = result.assets[0];
      setUploading(true);
      try {
        const uploadResult = await uploadFile(asset.uri, asset.mimeType, asset.name);
        await sendMessage(conversationId, null, uploadResult.url, uploadResult.type);
      } catch {
        // ignore
      } finally {
        setUploading(false);
      }
    } catch {
      // ignore
    }
  };

  const handleTakePhoto = async () => {
    try {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(t('cameraPermissionRequired'));
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: 0.7,
      });
      if (result.canceled || !result.assets?.length) return;
      const asset = result.assets[0];
      setUploading(true);
      try {
        const uploadResult = await uploadFile(asset.uri, 'image/jpeg', `photo_${Date.now()}.jpg`);
        await sendMessage(conversationId, null, uploadResult.url, uploadResult.type);
      } catch {
        // ignore
      } finally {
        setUploading(false);
      }
    } catch {
      // ignore
    }
  };

  const onLoadMore = useCallback(async () => {
    if (messages.length === 0 || loadingMore || !hasMore) return;
    setLoadingMore(true);
    const firstId = messages[0].id;
    const more = await loadMessages(conversationId, firstId);
    if (more !== null) setHasMore(!!more);
    setLoadingMore(false);
  }, [messages, loadingMore, hasMore, conversationId, loadMessages]);

  const formatTime = useCallback((dateStr) => {
    const d = new Date(dateStr);
    return d.toLocaleTimeString(lang === 'te' ? 'te-IN' : 'en-US', { hour: '2-digit', minute: '2-digit' });
  }, [lang]);

  const [confirmScope, setConfirmScope] = useState(null);

  const handleDeleteMessage = async (scope) => {
    if (!deleteTarget) return;
    setShowDeleteSheet(false);
    setConfirmScope(scope);
  };

  const confirmDelete = async () => {
    if (!deleteTarget || !confirmScope) return;
    await deleteMessage(deleteTarget.id, confirmScope);
    setDeleteTarget(null);
    setConfirmScope(null);
  };

  const onLongPressMessage = useCallback((item) => {
    if (item.deleted_at) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setReactionTarget(item);
  }, []);

  const handleReply = useCallback((item) => {
    setReplyTo(item);
    setReactionTarget(null);
  }, []);

  const handleReact = useCallback((emoji) => {
    if (reactionTarget) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      reactToMessage(reactionTarget.id, emoji);
    }
    setReactionTarget(null);
  }, [reactionTarget, reactToMessage]);

  const handleCopyMessage = async (item) => {
    setReactionTarget(null);
    if (item.body) {
      try {
        await Clipboard.setStringAsync(item.body);
        showToast(t('copiedToClipboard'));
      } catch {
        // ignore clipboard errors
      }
    }
  };

  const handleEditMessage = (item) => {
    setReactionTarget(null);
    setReplyTo(null);
    setEditingMessage(item);
    setText(item.body || '');
  };

  const handleSaveEdit = async () => {
    if (!editingMessage || !text.trim()) return;
    try {
      await editMessage(editingMessage.id, text.trim());
      setEditingMessage(null);
      setText('');
    } catch {
      Alert.alert('', t('editFailed'));
    }
  };

  const handleForward = (item) => {
    setReactionTarget(null);
    setShowForwardModal(item);
  };

  const handleForwardTo = async (targetConvId) => {
    if (!showForwardModal) return;
    try {
      await forwardMessage(showForwardModal.id, targetConvId);
      showToast(t('forwarded'));
    } catch {
      Alert.alert('', t('forwardFailed'));
    }
    setShowForwardModal(null);
  };

  const handlePinMessage = async (item) => {
    setReactionTarget(null);
    try {
      await pinMessage(conversationId, item.id);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showToast(t('messagePinned'));
    } catch {
      Alert.alert('', t('pinFailed'));
    }
  };

  const formatLastSeen = (lastSeen) => {
    if (!lastSeen) return t('offline');
    const d = new Date(lastSeen);
    const now = new Date();
    const diffMs = now - d;
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);
    if (diffMins < 1) return t('justNow');
    if (diffMins < 60) return `${t('lastSeen')} ${diffMins} ${t('minAgo')}`;
    if (diffHours < 24) return `${t('lastSeen')} ${formatTime(lastSeen)}`;
    if (diffDays === 1) return `${t('lastSeen')} ${t('yesterday')}`;
    return `${t('lastSeen')} ${d.toLocaleDateString(lang === 'te' ? 'te-IN' : 'en-GB')}`;
  };

  const scrollToBottom = useCallback(() => {
    if (flatListRef.current && messages.length > 0) {
      flatListRef.current.scrollToEnd({ animated: true });
    }
  }, [messages.length]);

  const scrollToMessage = useCallback((messageId) => {
    const idx = messages.findIndex((m) => m.id === messageId);
    if (idx < 0) return;
    flatListRef.current?.scrollToIndex({ index: idx, animated: true, viewPosition: 0.5 });
    setHighlightedMessageId(messageId);
    setTimeout(() => setHighlightedMessageId(null), 1500);
  }, [messages]);

  const showScrollRef = useRef(false);
  const handleScroll = useCallback((event) => {
    const layoutHeight = event.nativeEvent.layoutMeasurement.height;
    const contentOffsetY = event.nativeEvent.contentOffset.y;
    const contentHeight = event.nativeEvent.contentSize.height;
    const isNearBottom = contentOffsetY + layoutHeight >= contentHeight - 100;
    const shouldShow = !isNearBottom && messages.length > 10;
    if (showScrollRef.current === shouldShow) return;
    showScrollRef.current = shouldShow;
    setShowScrollToBottom(shouldShow);
  }, [messages.length]);

  const viewabilityConfigRef = useRef({ viewAreaCoveragePercentThreshold: 50 });
  const onViewableItemsChangedRef = useRef(({ viewableItems }) => {
    if (viewableItems.length > 0) {
      const first = viewableItems[0].item;
      setFloatingDate(formatDateLabel(first.createdAt, lang, t));
    }
  });

  const handlePickMultipleImages = async () => {
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(t('photoLibraryPermissionRequired'));
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsMultipleSelection: true,
        selectionLimit: 5,
        quality: 0.7,
      });
      if (result.canceled || !result.assets?.length) return;
      setUploading(true);
      try {
        for (const asset of result.assets) {
          const mimeType = asset.mimeType || 'image/jpeg';
          const ext = mimeType.split('/')[1] || 'jpg';
          const uploadResult = await uploadFile(asset.uri, mimeType, `photo_${Date.now()}_${Math.random()}.${ext}`);
          await sendMessage(conversationId, null, uploadResult.url, uploadResult.type);
        }
      } catch {
        // ignore
      } finally {
        setUploading(false);
      }
    } catch {
      // ignore
    }
  };

  const recordTimerRef = useRef(null);
  const recordSecondsRef = useRef(0);
  const slideCancelRef = useRef(false);
  const markSlideCancel = useCallback((v) => { slideCancelRef.current = v; }, []);
  const micPan = useMemo(() => Gesture.Pan()
    .activeOffsetX([-12, 12])
    .onUpdate((e) => { runOnJS(markSlideCancel)(e.translationX < -80); }), [markSlideCancel]);
  const waveformScrollRef = useRef(null);
  const recordStartTimerRef = useRef(null);

  const startRecording = () => {
    // Delay actual recording start so a quick tap doesn't trigger it
    recordStartTimerRef.current = setTimeout(async () => {
      if (!recorderAvailable) {
        Alert.alert(t('microphonePermissionRequired'));
        return;
      }
      try {
        const { granted } = await AudioModule.requestRecordingPermissionsAsync();
        if (!granted) {
          Alert.alert(t('microphonePermissionRequired'));
          return;
        }
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        await recorder.prepareToRecordAsync();
        recorder.record();
        recordingRef.current = true;
        setRecording(true);
        setRecordDuration(0);
        recordSecondsRef.current = 0;
        slideCancelRef.current = false;
        setPendingRecordingUri(null);
        waveformRef.current = [];
        setWaveformBars([]);
        recordTimerRef.current = setInterval(() => {
          setRecordDuration((prev) => {
            const next = prev + 1;
            recordSecondsRef.current = next;
            if (next >= MAX_RECORDING_SECONDS) {
              stopRecording();
            }
            return next;
          });
        }, 1000);
      } catch {
        // ignore
      }
    }, 250);
  };

  const stopRecording = async () => {
    clearTimeout(recordStartTimerRef.current);
    if (!recordingRef.current) return;
    recordingRef.current = false;
    clearInterval(recordTimerRef.current);
    try {
      if (recorder.isRecording) {
        await recorder.stop();
        const uri = recorder.uri;
        // Release sends the voice note straight away (a tap shorter than a second is dropped).
        if (uri && recordSecondsRef.current >= 1) sendRecordingUri(uri);
        else { setRecordDuration(0); waveformRef.current = []; setWaveformBars([]); }
      }
    } catch {
      // ignore - recorder may have been released
    }
    setRecording(false);
    try {
      await setAudioModeAsync({ allowsRecording: false });
    } catch {
      // ignore
    }
  };

  const cancelRecording = async () => {
    clearTimeout(recordStartTimerRef.current);
    if (!recordingRef.current) return;
    recordingRef.current = false;
    clearInterval(recordTimerRef.current);
    try {
      if (recorder.isRecording) {
        await recorder.stop();
      }
    } catch {
      // ignore
    }
    setRecording(false);
    setRecordDuration(0);
    waveformRef.current = [];
    setWaveformBars([]);
    try {
      await setAudioModeAsync({ allowsRecording: false });
    } catch {
      // ignore
    }
  };

  const sendRecordingUri = async (uri) => {
    setUploading(true);
    try {
      const uploadResult = await uploadFile(uri, 'audio/m4a', `voice_${Date.now()}.m4a`);
      await sendMessage(conversationId, null, uploadResult.url, 'audio/m4a');
    } catch {
      showToast(t('somethingWentWrong'));
    } finally {
      setUploading(false);
      setRecordDuration(0);
      waveformRef.current = [];
      setWaveformBars([]);
    }
  };

  const onMicRelease = () => {
    if (slideCancelRef.current) { slideCancelRef.current = false; cancelRecording(); return; }
    stopRecording();
  };

  const sendPendingRecording = async () => {
    if (!pendingRecordingUri) return;
    setUploading(true);
    try {
      const uploadResult = await uploadFile(pendingRecordingUri, 'audio/m4a', `voice_${Date.now()}.m4a`);
      await sendMessage(conversationId, null, uploadResult.url, 'audio/m4a');
    } catch {
      // ignore
    } finally {
      setUploading(false);
      setPendingRecordingUri(null);
      setRecordDuration(0);
      waveformRef.current = [];
      setWaveformBars([]);
    }
  };

  const discardPendingRecording = () => {
    setPendingRecordingUri(null);
    setRecordDuration(0);
    waveformRef.current = [];
    setWaveformBars([]);
  };

  useEffect(() => {
    return () => {
      recordingRef.current = false;
      clearInterval(recordTimerRef.current);
      try {
        if (recorder.isRecording) recorder.stop();
      } catch {
        // recorder may have been released already
      }
    };
  }, [recorder]);

  const isUserAdmin = ['admin', 'super_admin'].includes(user?.role);
  const canDeleteForEveryone = (() => {
    if (!deleteTarget) return false;
    const isSender = deleteTarget.senderId === user.id;
    // Admin can delete anyone's message; sender can delete own within time window
    if (isUserAdmin) return true;
    if (!isSender) return false;
    const created = new Date(deleteTarget.createdAt);
    if (isNaN(created.getTime())) return false;
    return Date.now() - created.getTime() <= DELETE_WINDOW_MS;
  })();

  const lastReadId = conversation?.last_read_message_id || 0;
  const otherParticipant = conversation?.participants?.find((p) => String(p.id) !== String(user.id));

  const renderMessage = useCallback(({ item, index }) => (
    <MessageItem
      item={item}
      prevMsg={messages[index - 1]}
      nextMsg={messages[index + 1]}
      isFirst={index === 0}
      isGroup={conversation?.type === 'group'}
      user={user}
      participantMap={participantMap}
      participantCount={participantCount}
      lastReadId={lastReadId}
      colors={colors}
      styles={styles}
      t={t}
      lang={lang}
      getDynamic={getDynamic}
      formatTime={formatTime}
      onLongPress={onLongPressMessage}
      onReply={handleReply}
      onReact={reactToMessage}
      scrollToMessage={scrollToMessage}
      isHighlighted={highlightedMessageId === item.id}
    />
  ), [messages, user, conversation?.type, participantMap, participantCount, lastReadId, colors, styles, t, lang, getDynamic, formatTime, onLongPressMessage, handleReply, reactToMessage, scrollToMessage, highlightedMessageId]);

  const typingText = activeTyping.length > 0
    ? activeTyping.length === 1
      ? `${getDynamic(activeTyping[0].userName)} ${t('isTyping')}`
      : `${activeTyping.map((u) => getDynamic(u.userName)).join(', ')} ${t('areTyping')}`
    : '';

  return (
    <Screen style={styles.container} bottomOffset={-insets.bottom}>
      <View style={styles.inner}>
      <View style={styles.header}>
        {leading}
        {!embedded && (
          <AnimatedPressable onPress={() => navigation.goBack()} style={styles.backBtn} haptic="light" accessibilityLabel="Back">
            <Ionicons name="arrow-back" size={24} color={colors.gray[700]} />
          </AnimatedPressable>
        )}
        <View style={styles.headerAvatar}>
          {conversation?.type === 'group' ? (
            <Ionicons name="people" size={20} color={colors.brand[700]} />
          ) : otherParticipant?.profile_picture ? (
            <SmartImage source={otherParticipant.profile_picture} style={styles.headerAvatarImg} />
          ) : (
            <Text style={styles.headerAvatarLetter}>{(conversationTitle || '?').charAt(0).toUpperCase()}</Text>
          )}
        </View>
        <Pressable
          style={styles.headerInfo}
          onPress={() => { if (conversation?.type === 'group') navigation.navigate('GroupInfo', { conversationId }); }}
        >
          <View style={styles.headerTitleRow}>
            {conversation?.type !== 'group' && isOtherOnline && <View style={styles.headerOnlineDot} />}
            <Text style={styles.headerTitle} numberOfLines={1}>{conversationTitle}</Text>
          </View>
          <Text style={styles.headerSubtitle}>
            {conversation?.type === 'group'
              ? `${conversation?.participants?.length || 0} ${t('members')}`
              : isOtherOnline ? t('online') : formatLastSeen(otherParticipant?.last_seen)}
          </Text>
        </Pressable>
        {conversation?.type === 'group' && (
          <AnimatedPressable onPress={() => navigation.navigate('GroupInfo', { conversationId })} style={styles.headerBtn} haptic="light">
            <Ionicons name="information-circle-outline" size={24} color={colors.gray[600]} />
          </AnimatedPressable>
        )}
      </View>
      {!connected && (
        <View style={styles.reconnectBanner}>
          <ActivityIndicator size="small" color={colors.amber[600]} />
          <Text style={styles.reconnectText}>{t('reconnecting')}</Text>
        </View>
      )}

      {pinnedMessage && (
        <AnimatedPressable
          style={styles.pinnedBanner}
          onPress={() => {
            const idx = messages.findIndex((m) => m.id === pinnedMessage.id);
            if (idx >= 0) {
              flatListRef.current?.scrollToIndex({ index: idx, animated: true, viewPosition: 0.5 });
            }
          }}
          haptic="light"
        >
          <Ionicons name="pin" size={16} color={colors.brand[600]} />
          <Text style={styles.pinnedText} numberOfLines={1}>
            {pinnedMessage.sender_name ? `${getDynamic(pinnedMessage.sender_name)}: ` : ''}
            {pinnedMessage.body || t('voiceMessage')}
          </Text>
        </AnimatedPressable>
      )}

      {floatingDate && messages.length > 5 && (
        <View pointerEvents="none" style={styles.floatingDate}>
          <Text style={styles.floatingDateText}>{floatingDate}</Text>
        </View>
      )}

      {loadFailed && (
        <Pressable onPress={retryLoad} accessibilityLabel="Load the messages again" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.gray[200], backgroundColor: colors.gray[50] }}>
          <Ionicons name="refresh" size={16} color={colors.gray[700]} />
          <Text style={{ color: colors.gray[700], fontSize: 14 }}>Could not load the messages. Tap to try again.</Text>
        </Pressable>
      )}
      <FlatList
        ref={flatListRef}
        data={messages}
        keyExtractor={(item) => item.id.toString()}
        renderItem={renderMessage}
        extraData={lang}
        inverted={false}
        style={{ flex: 1 }}
        contentContainerStyle={styles.messagesList}
        onEndReached={onLoadMore}
        onEndReachedThreshold={0.1}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        onContentSizeChange={handleContentSizeChange}
        onScrollToIndexFailed={(info) => {
          flatListRef.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: true });
        }}
        onViewableItemsChanged={onViewableItemsChangedRef.current}
        viewabilityConfig={viewabilityConfigRef.current}
        initialNumToRender={12}
        maxToRenderPerBatch={8}
        windowSize={10}
        ListHeaderComponent={
          <View style={styles.listHeader}>
            {loadingMore && <ActivityIndicator size="small" color={colors.gray[400]} />}
            {messages.length === 0 && !loadingMore && (
              <Text style={styles.noMessages}>{t('noMessagesYet')}</Text>
            )}
          </View>
        }
        ListFooterComponent={null}
      />

      {showScrollToBottom && (
        <Animated.View style={[styles.scrollToBottomBtn, scrollBtnStyle]} pointerEvents="auto">
          <AnimatedPressable onPress={scrollToBottom} haptic="light" style={styles.scrollToBottomInner}>
            <Ionicons name="arrow-down" size={22} color={colors.gray[700]} />
            {(() => {
              const unread = messages.filter((m) => m.senderId !== user.id && m.id > lastReadId).length;
              return unread > 0 ? (
                <View style={styles.scrollToBottomBadge}>
                  <Text style={styles.scrollToBottomBadgeText}>{unread > 99 ? '99+' : unread}</Text>
                </View>
              ) : null;
            })()}
          </AnimatedPressable>
        </Animated.View>
      )}

      {toast && (
        <Animated.View pointerEvents="none" style={[styles.toast, toastStyle]}>
          <Text style={styles.toastText}>{toast}</Text>
        </Animated.View>
      )}

      {pasted.length > 0 && (
        <View style={styles.pastedStrip}>
          <ScrollView horizontal contentContainerStyle={{ gap: 8, alignItems: 'center' }} showsHorizontalScrollIndicator={false}>
            {pasted.map((p) => (
              <View key={p.key} style={styles.pastedThumbWrap}>
                <Image source={{ uri: p.url }} style={styles.pastedThumb} resizeMode="cover" />
                <Pressable onPress={() => removePasted(p.key)} accessibilityLabel="Remove this picture" hitSlop={6} style={styles.pastedRemove}>
                  <Ionicons name="close" size={14} color="#fff" />
                </Pressable>
              </View>
            ))}
          </ScrollView>
          <Text style={styles.pastedHint}>{pasted.length === 1 ? '1 picture' : `${pasted.length} pictures`} ready. Add a caption and press Send.</Text>
        </View>
      )}

      {replyTo && (
        <Animated.View style={[styles.replyBarContainer, replyBarStyle]}>
          <View style={styles.replyBarLeft} />
          <View style={styles.replyBarContent}>
            <Text style={styles.replyBarName}>{getDynamic(replyTo.senderName)}</Text>
            <Text style={styles.replyBarText} numberOfLines={1}>
              {replyTo.body || (replyTo.attachmentUrl ? t('attachment') : '')}
            </Text>
          </View>
          <AnimatedPressable onPress={() => setReplyTo(null)} style={styles.replyBarClose} haptic="light">
            <Ionicons name="close" size={20} color={colors.gray[500]} />
          </AnimatedPressable>
        </Animated.View>
      )}

      {mentionCandidates.length > 0 && (
        <MentionSuggestions
          people={mentionCandidates}
          onPick={(p) => setText((current) => completeMention(current, p.username))}
          style={{ marginHorizontal: spacing.md, marginBottom: spacing.xs }}
        />
      )}

      {typingText && (
        <View style={styles.typingBar}>
          <TypingIndicator />
          <Text style={styles.typingText}>{typingText}</Text>
        </View>
      )}

      <Animated.View style={[styles.inputBar, { paddingBottom: spacing.sm + insets.bottom }, keyboardBarStyle]}>
        <View {...glass('capsule')} style={styles.inputPill}>
          {editingMessage ? (
            <AnimatedPressable onPress={() => { setEditingMessage(null); setText(''); }} style={styles.pillBtn} haptic="light" accessibilityLabel="Cancel edit">
              <Ionicons name="close" size={22} color={colors.gray[600]} />
            </AnimatedPressable>
          ) : recording ? (
            <AnimatedPressable onPress={cancelRecording} style={styles.pillBtn} haptic="light" accessibilityLabel="Cancel recording">
              <Ionicons name="trash-outline" size={22} color={colors.gray[600]} />
            </AnimatedPressable>
          ) : (
            <AnimatedPressable onPress={() => setShowAttachSheet(true)} disabled={uploading} style={styles.pillBtn} haptic="light" accessibilityLabel="Attach">
              {uploading ? <ActivityIndicator size="small" color={colors.gray[400]} /> : <Ionicons name="attach" size={24} color={colors.gray[500]} />}
            </AnimatedPressable>
          )}
          {recording ? (
            <View style={styles.recordingWaveformContainer}>
              <Animated.View style={[styles.recordingDot, recordDotStyle]} />
              <Text style={styles.recordingTimer}>{Math.floor(recordDuration / 60)}:{String(recordDuration % 60).padStart(2, '0')}</Text>
              <Text style={styles.slideHint} numberOfLines={1}>{'< Slide to cancel'}</Text>
            </View>
          ) : (
            <TextInput
              style={styles.textInput}
              value={text}
              onChangeText={handleTyping}
              placeholder={editingMessage ? t('editingMessage') : t('typeMessage')}
              placeholderTextColor={colors.gray[400]}
              multiline
              maxLength={5000}
              // Desktop keyboards: Enter sends, Shift+Enter makes a new line.
              onKeyPress={(e) => {
                const k = e.nativeEvent;
                if (Platform.OS === 'web' && k.key === 'Enter' && !k.shiftKey && !k.isComposing) {
                  e.preventDefault();
                  if (editingMessage) { if (text.trim()) handleSaveEdit(); } else if (text.trim() || pasted.length) handleSend();
                }
              }}
            />
          )}
          {!recording && !editingMessage && !text.trim() && !pasted.length && (
            <AnimatedPressable onPress={handleTakePhoto} disabled={uploading} style={styles.pillBtn} haptic="light" accessibilityLabel="Camera">
              <Ionicons name="camera-outline" size={24} color={colors.gray[500]} />
            </AnimatedPressable>
          )}
        </View>
        {editingMessage ? (
          <AnimatedPressable onPress={handleSaveEdit} disabled={!text.trim()} style={[styles.sendBtn, !text.trim() && { opacity: 0.5 }]} haptic="light">
            <Ionicons name="checkmark" size={22} color="#fff" />
          </AnimatedPressable>
        ) : (text.trim() || pasted.length) ? (
          <AnimatedPressable onPress={handleSend} disabled={uploading} style={styles.sendBtn} haptic="light" accessibilityLabel="Send">
            <Ionicons name="send" size={20} color="#fff" />
          </AnimatedPressable>
        ) : (
          <GestureDetector gesture={micPan}>
            <View>
              <Pressable
                onPressIn={startRecording}
                onPressOut={onMicRelease}
                accessibilityLabel="Hold to record"
                style={[styles.sendBtn, recording && styles.micRecording]}
              >
                <Ionicons name="mic" size={22} color="#fff" />
              </Pressable>
            </View>
          </GestureDetector>
        )}
      </Animated.View>

      <BottomSheet visible={showDeleteSheet} onClose={() => setShowDeleteSheet(false)}>
        <AnimatedPressable
          style={styles.sheetItem}
          onPress={() => handleDeleteMessage('me')}
          haptic="light"
        >
          <Ionicons name="trash-outline" size={20} color={colors.gray[700]} />
          <Text style={styles.sheetItemText}>{t('deleteForMe')}</Text>
        </AnimatedPressable>
        {canDeleteForEveryone && (
          <AnimatedPressable
            style={styles.sheetItem}
            onPress={() => handleDeleteMessage('everyone')}
            haptic="medium"
          >
            <Ionicons name="trash" size={20} color={colors.red[500]} />
            <Text style={[styles.sheetItemText, { color: colors.red[500] }]}>{t('deleteForEveryone')}</Text>
          </AnimatedPressable>
        )}
        <AnimatedPressable
          style={[styles.sheetItem, styles.sheetCancel]}
          onPress={() => setShowDeleteSheet(false)}
        >
          <Text style={styles.sheetCancelText}>{t('cancel')}</Text>
        </AnimatedPressable>
      </BottomSheet>

      <BackCloser active={confirmScope !== null} onClose={() => setConfirmScope(null)} />
      <Modal
        visible={confirmScope !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmScope(null)}
      >
        <Pressable style={styles.confirmOverlay} onPress={() => setConfirmScope(null)}>
          <Pressable {...glass('card')} style={styles.confirmDialog} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.confirmText}>
              {confirmScope === 'everyone' ? t('deleteForEveryoneConfirm') : t('deleteForMeConfirm')}
            </Text>
            <View style={styles.confirmActions}>
              <AnimatedPressable onPress={() => setConfirmScope(null)} style={styles.confirmCancelBtn} haptic="light">
                <Text style={styles.confirmCancelText}>{t('cancel')}</Text>
              </AnimatedPressable>
              <AnimatedPressable onPress={confirmDelete} style={styles.confirmDeleteBtn} haptic="medium">
                <Text style={styles.confirmDeleteText}>{t('delete')}</Text>
              </AnimatedPressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <BottomSheet visible={!!reactionTarget} onClose={() => setReactionTarget(null)}>
        <View style={styles.reactionEmojiRow}>
          {REACTION_KEYS.map((key) => (
            <AnimatedPressable key={key} style={styles.reactionEmojiBtn} onPress={() => handleReact(key)} haptic="light">
              <Ionicons name={REACTION_ICONS[key]} size={28} color={colors.brand[600]} />
            </AnimatedPressable>
          ))}
        </View>
        <AnimatedPressable style={styles.reactionAction} onPress={() => reactionTarget && handleReply(reactionTarget)} haptic="light">
          <Ionicons name="arrow-undo" size={22} color={colors.gray[700]} />
          <Text style={styles.reactionActionText}>{t('reply')}</Text>
        </AnimatedPressable>
        {!!reactionTarget?.body && (
          <AnimatedPressable
            style={styles.reactionAction}
            onPress={() => { const m = reactionTarget; setReactionTarget(null); openQuickAdd({ text: m.body.slice(0, 300), defaults: { due_date: null } }); }}
            haptic="light"
          >
            <Ionicons name="checkbox-outline" size={22} color={colors.gray[700]} />
            <Text style={styles.reactionActionText}>Make a to-do</Text>
          </AnimatedPressable>
        )}
        <AnimatedPressable style={styles.reactionAction} onPress={() => reactionTarget && handleCopyMessage(reactionTarget)} haptic="light">
          <Ionicons name="copy-outline" size={22} color={colors.gray[700]} />
          <Text style={styles.reactionActionText}>{t('copy')}</Text>
        </AnimatedPressable>
        {reactionTarget && reactionTarget.senderId === user.id && reactionTarget.body && (Date.now() - new Date(reactionTarget.createdAt).getTime() <= EDIT_WINDOW_MS) && (
          <AnimatedPressable style={styles.reactionAction} onPress={() => reactionTarget && handleEditMessage(reactionTarget)} haptic="light">
            <Ionicons name="create-outline" size={22} color={colors.gray[700]} />
            <Text style={styles.reactionActionText}>{t('edit')}</Text>
          </AnimatedPressable>
        )}
        <AnimatedPressable style={styles.reactionAction} onPress={() => reactionTarget && handleForward(reactionTarget)} haptic="light">
          <Ionicons name="arrow-redo-outline" size={22} color={colors.gray[700]} />
          <Text style={styles.reactionActionText}>{t('forward')}</Text>
        </AnimatedPressable>
        <AnimatedPressable style={styles.reactionAction} onPress={() => reactionTarget && handlePinMessage(reactionTarget)} haptic="light">
          <Ionicons name="pin-outline" size={22} color={colors.gray[700]} />
          <Text style={styles.reactionActionText}>{t('pin')}</Text>
        </AnimatedPressable>
        <AnimatedPressable
          style={styles.reactionAction}
          onPress={() => {
            if (reactionTarget) {
              setDeleteTarget(reactionTarget);
              setShowDeleteSheet(true);
            }
            setReactionTarget(null);
          }}
          haptic="medium"
        >
          <Ionicons name="trash-outline" size={22} color={colors.gray[700]} />
          <Text style={styles.reactionActionText}>{t('delete')}</Text>
        </AnimatedPressable>
      </BottomSheet>

      <BottomSheet visible={!!showForwardModal} onClose={() => setShowForwardModal(null)} maxHeight={400}>
        <Text style={styles.forwardTitle}>{t('forwardTo')}</Text>
        <ScrollView style={styles.forwardList}>
          {conversations
            .filter((c) => c.id !== conversationId)
            .map((c) => (
              <AnimatedPressable
                key={c.id}
                style={styles.forwardItem}
                onPress={() => handleForwardTo(c.id)}
                haptic="light"
              >
                <Ionicons name={c.type === 'group' ? 'people' : 'person'} size={20} color={colors.gray[600]} />
                <Text style={styles.forwardItemText} numberOfLines={1}>
                  {c.type === 'group' ? c.name : c.participants?.find((p) => String(p.id) !== String(user.id))?.name || 'Direct'}
                </Text>
              </AnimatedPressable>
            ))}
        </ScrollView>
      </BottomSheet>

      <BottomSheet visible={showAttachSheet} onClose={() => setShowAttachSheet(false)}>
        <AnimatedPressable
          style={styles.sheetItem}
          onPress={() => { setShowAttachSheet(false); handleTakePhoto(); }}
          haptic="light"
        >
          <Ionicons name="camera" size={20} color={colors.gray[700]} />
          <Text style={styles.sheetItemText}>{t('camera')}</Text>
        </AnimatedPressable>
        <AnimatedPressable
          style={styles.sheetItem}
          onPress={() => { setShowAttachSheet(false); handlePickMultipleImages(); }}
          haptic="light"
        >
          <Ionicons name="images-outline" size={20} color={colors.gray[700]} />
          <Text style={styles.sheetItemText}>{t('photos')}</Text>
        </AnimatedPressable>
        <AnimatedPressable
          style={styles.sheetItem}
          onPress={() => { setShowAttachSheet(false); handlePickAttachment(); }}
          haptic="light"
        >
          <Ionicons name="attach" size={20} color={colors.gray[700]} />
          <Text style={styles.sheetItemText}>{t('document')}</Text>
        </AnimatedPressable>
        <AnimatedPressable
          style={[styles.sheetItem, styles.sheetCancel]}
          onPress={() => setShowAttachSheet(false)}
        >
          <Text style={styles.sheetCancelText}>{t('cancel')}</Text>
        </AnimatedPressable>
      </BottomSheet>
      </View>
    </Screen>
  );
}

const createStyles = (colors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.page },
  inner: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.gray[200],
    backgroundColor: colors.white,
  },
  backBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -spacing.sm, marginRight: spacing.xs },
  headerInfo: { flex: 1, minWidth: 0 },
  headerAvatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.brand[100], alignItems: 'center', justifyContent: 'center', marginRight: spacing.sm, overflow: 'hidden' },
  headerAvatarImg: { width: 40, height: 40, borderRadius: 20 },
  headerAvatarLetter: { fontSize: fontSize.md, fontWeight: '700', color: colors.brand[700] },
  headerTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  headerTitle: { fontSize: fontSize.md, fontWeight: '600', color: colors.gray[900], flexShrink: 1 },
  headerOnlineDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.green[500],
  },
  headerSubtitle: { fontSize: fontSize.xs, color: colors.gray[500], marginTop: 2 },
  reconnectBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    backgroundColor: colors.amber[50],
    borderBottomWidth: 1,
    borderBottomColor: colors.amber[100],
  },
  reconnectText: { fontSize: fontSize.xs, color: colors.amber[600] },
  pinnedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    backgroundColor: colors.brand[50],
    borderBottomWidth: 1,
    borderBottomColor: colors.brand[100],
  },
  pinnedText: { fontSize: fontSize.xs, color: colors.brand[700], flex: 1 },
  messagesList: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  listHeader: { paddingVertical: spacing.sm, alignItems: 'center' },
  noMessages: { fontSize: fontSize.sm, color: colors.gray[400], textAlign: 'center', paddingVertical: spacing.xl },
  dateSeparator: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginVertical: spacing.md,
  },
  dateSeparatorText: {
    fontSize: fontSize.xs,
    color: colors.gray[500],
    backgroundColor: colors.gray[100],
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  floatingDate: {
    position: 'absolute',
    top: spacing.sm,
    alignSelf: 'center',
    backgroundColor: colors.gray[100],
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.lg,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
    zIndex: 10,
  },
  floatingDateText: {
    fontSize: fontSize.xs,
    color: colors.gray[600],
  },
  // The row must fill the width: a percentage max-width on the bubble resolves against it, otherwise
  // long text grows past the screen edge instead of wrapping.
  msgRow: { flexDirection: 'row', flex: 1, minWidth: 0, marginBottom: spacing.md },
  msgRowGrouped: { marginBottom: 2 },
  msgRowOwn: { justifyContent: 'flex-end' },
  msgRowOther: { justifyContent: 'flex-start' },
  msgBubble: {
    borderRadius: 14,
    paddingHorizontal: spacing.md,
    paddingTop: 6,
    paddingBottom: 4,
    minWidth: 72,
  },
  bubbleWrapper: {
    position: 'relative',
    maxWidth: '82%',
    flexShrink: 1,
  },
  pastedStrip: { marginHorizontal: spacing.md, marginBottom: spacing.xs, padding: 8, gap: 6, borderRadius: 12, borderWidth: 1, borderColor: colors.gray[200], backgroundColor: colors.gray[50] },
  pastedThumbWrap: { width: 72, height: 72, borderRadius: 10, overflow: 'hidden', backgroundColor: colors.gray[100] },
  pastedThumb: { width: 72, height: 72 },
  pastedRemove: { position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.6)' },
  pastedHint: { fontSize: 12, color: colors.gray[600] },
  msgActions: { flexDirection: 'row', alignSelf: 'center', flexShrink: 0, gap: 2, marginHorizontal: 6 },
  msgActionBtn: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.gray[100] },
  bubbleReacted: { marginBottom: 20 },
  msgBubbleOwn: { backgroundColor: colors.brand[600] },
  // Shared to-do / task cards: a wider bubble that hugs the card, the same for sender and reader.
  msgBubbleCard: { paddingHorizontal: 6, paddingTop: 6, minWidth: 260 },
  msgBubbleOther: { backgroundColor: colors.gray[100] },
  tailOwn: { borderTopRightRadius: 4 },
  tailOther: { borderTopLeftRadius: 4 },
  msgBubbleHighlighted: {
    borderWidth: 2,
    borderColor: colors.brand[400],
  },
  senderName: { fontSize: fontSize.xs, fontWeight: '600', color: colors.gray[500], marginBottom: 2 },
  msgText: { fontSize: fontSize.base, lineHeight: fontSize.base * 1.4, color: colors.gray[900], flexShrink: 1, ...(Platform.OS === 'web' ? { overflowWrap: 'anywhere', wordBreak: 'break-word' } : null) },
  msgTextOwn: { color: colors.white },
  deletedMsg: { fontSize: fontSize.sm, fontStyle: 'italic', color: colors.gray[400] },
  msgImage: { width: MAX_IMAGE_SIZE, height: MAX_IMAGE_SIZE, maxWidth: '100%', borderRadius: radius.md, marginTop: spacing.xs, overflow: 'hidden' },
  msgMeta: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: spacing.xs, flexShrink: 0, flexWrap: 'nowrap', alignSelf: 'flex-end' },
  msgTime: { fontSize: 10, color: colors.gray[400] },
  msgTimeOwn: { color: 'rgba(255,255,255,0.75)' },
  typingContainer: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  typingText: { fontSize: fontSize.xs, color: colors.gray[400], fontStyle: 'italic' },
  typingBar: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    backgroundColor: colors.gray[50],
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.xs,
  },
  inputPill: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'flex-end',
    borderRadius: 24,
    minHeight: 48,
    paddingHorizontal: 2,
  },
  pillBtn: { width: 40, height: 48, alignItems: 'center', justifyContent: 'center' },
  slideHint: { flex: 1, textAlign: 'right', paddingRight: spacing.md, fontSize: fontSize.sm, color: colors.gray[500] },
  micRecording: { transform: [{ scale: 1.2 }] },
  attachBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  textInput: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    maxHeight: 120,
    paddingHorizontal: spacing.xs,
    paddingTop: 13,
    paddingBottom: 12,
    fontSize: fontSize.base,
    color: colors.gray[900],
    ...(Platform.OS === 'web' ? { outlineStyle: 'none', backgroundColor: 'transparent' } : null),
  },
  sendBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.brand[600],
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  sheetContainer: {
    backgroundColor: colors.white,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingBottom: Platform.OS === 'ios' ? spacing.xl : spacing.md,
    paddingHorizontal: spacing.md,
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.gray[300],
    alignSelf: 'center',
    marginTop: spacing.sm,
    marginBottom: spacing.md,
  },
  sheetItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.gray[200],
  },
  sheetItemText: {
    fontSize: fontSize.base,
    color: colors.gray[900],
  },
  sheetCancel: {
    justifyContent: 'center',
    borderBottomWidth: 0,
    paddingVertical: spacing.lg,
  },
  sheetCancelText: {
    fontSize: fontSize.base,
    color: colors.gray[500],
    fontWeight: '500',
  },
  attachmentLink: {
    fontSize: fontSize.sm,
    color: colors.brand[600],
    marginTop: spacing.xs,
    textDecorationLine: 'underline',
  },
  attachmentLinkOwn: {
    color: colors.white,
  },
  confirmOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  confirmDialog: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    padding: spacing.lg,
    width: '80%',
  },
  confirmText: {
    fontSize: fontSize.base,
    color: colors.gray[900],
    marginBottom: spacing.md,
    textAlign: 'center',
  },
  confirmActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
  },
  confirmCancelBtn: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.gray[100],
    minHeight: 44,
    justifyContent: 'center',
  },
  confirmCancelText: {
    fontSize: fontSize.sm,
    color: colors.gray[600],
  },
  confirmDeleteBtn: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.red[600],
    minHeight: 44,
    justifyContent: 'center',
  },
  confirmDeleteText: {
    fontSize: fontSize.sm,
    color: colors.white,
    fontWeight: '500',
  },
  replyPreview: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: spacing.xs,
    paddingLeft: spacing.xs,
  },
  replyPreviewOwn: {},
  replyBar: {
    width: 3,
    height: '100%',
    borderRadius: 2,
    backgroundColor: colors.gray[400],
    marginRight: spacing.xs,
    minHeight: 20,
  },
  replyContent: {
    flex: 1,
  },
  replyName: {
    fontSize: fontSize.xs,
    fontWeight: '600',
    color: colors.brand[600],
  },
  replyNameOwn: {
    color: colors.white,
  },
  replyText: {
    fontSize: fontSize.xs,
    color: colors.gray[500],
  },
  replyTextOwn: {
    color: colors.white,
  },
  reactionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    position: 'absolute',
    bottom: -18,
    zIndex: 5,
  },
  reactionsRowOwn: {
    left: -8,
  },
  reactionsRowOther: {
    right: -8,
  },
  reactionBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: colors.white,
    borderRadius: 12,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 3,
    elevation: 3,
  },
  reactionBadgeOwn: {
    backgroundColor: 'rgba(255,255,255,0.9)',
  },
  reactionEmoji: {
    fontSize: 14,
  },
  reactionCount: {
    fontSize: 11,
    color: colors.gray[600],
    fontWeight: '600',
  },
  reactionCountOwn: {
    color: colors.gray[700],
  },
  replyBarContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.gray[50],
    borderTopWidth: 1,
    borderTopColor: colors.gray[200],
  },
  replyBarLeft: {
    width: 3,
    height: 30,
    borderRadius: 2,
    backgroundColor: colors.brand[600],
    marginRight: spacing.sm,
  },
  replyBarContent: {
    flex: 1,
  },
  replyBarName: {
    fontSize: fontSize.xs,
    fontWeight: '600',
    color: colors.brand[600],
  },
  replyBarText: {
    fontSize: fontSize.sm,
    color: colors.gray[600],
  },
  replyBarClose: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reactionOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  reactionSheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingBottom: Platform.OS === 'ios' ? spacing.xl : spacing.md,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
  },
  reactionEmojiRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginBottom: spacing.md,
    paddingBottom: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.gray[200],
  },
  reactionEmojiBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reactionEmojiLarge: {
    fontSize: 28,
  },
  reactionAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    minHeight: 44,
  },
  reactionActionText: {
    fontSize: fontSize.base,
    color: colors.gray[900],
  },
  msgRowAnimated: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    width: '100%',
  },
  swipeRowWrapper: {
    position: 'relative',
    alignSelf: 'stretch',
    width: '100%',
    overflow: 'hidden',
  },
  swipeReplyIcon: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    width: 30,
  },
  swipeReplyIconOwn: {
    right: 4,
  },
  swipeReplyIconOther: {
    left: 4,
  },
  msgAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    marginRight: spacing.xs,
    alignSelf: 'flex-end',
  },
  msgAvatarSpacer: { width: 28, marginRight: spacing.xs },
  msgAvatarFallback: { backgroundColor: colors.brand[100], alignItems: 'center', justifyContent: 'center' },
  msgAvatarLetter: { fontSize: 12, fontWeight: '700', color: colors.brand[700] },
  audioBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
    minWidth: 120,
    maxWidth: 220,
    overflow: 'hidden',
    flexShrink: 1,
  },
  audioProgressContainer: {
    flex: 1,
    gap: 4,
    overflow: 'hidden',
  },
  audioProgressBar: {
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.gray[200],
    overflow: 'hidden',
  },
  audioProgressBarOwn: {
    backgroundColor: 'rgba(255,255,255,0.3)',
  },
  audioProgressFill: {
    height: '100%',
    borderRadius: 2,
    backgroundColor: colors.brand[500],
  },
  audioProgressFillOwn: {
    backgroundColor: colors.white,
  },
  audioText: {
    fontSize: fontSize.sm,
    color: colors.gray[700],
  },
  editedLabel: {
    fontSize: 10,
    fontStyle: 'italic',
    color: colors.gray[400],
    marginLeft: 4,
  },
  unreadSeparator: {
    flexDirection: 'row',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
  },
  unreadLine: {
    flex: 1,
    height: 1,
    backgroundColor: colors.brand[400],
  },
  unreadText: {
    fontSize: fontSize.xs,
    fontWeight: '600',
    color: colors.brand[700],
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  scrollToBottomBtn: {
    position: 'absolute',
    bottom: 80,
    right: 16,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 4,
  },
  scrollToBottomInner: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollToBottomBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.brand[600],
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  scrollToBottomBadgeText: {
    color: colors.white,
    fontSize: 10,
    fontWeight: '700',
  },
  toast: {
    position: 'absolute',
    bottom: 90,
    alignSelf: 'center',
    backgroundColor: colors.gray[900],
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 4,
  },
  toastText: {
    color: colors.white,
    fontSize: fontSize.sm,
  },
  recordingDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.red[500],
  },
  recordingTimer: {
    fontSize: fontSize.sm,
    fontWeight: '600',
    color: colors.red[500],
    minWidth: 42,
  },
  recordingWaveformContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    height: 44,
  },
  waveformScroll: {
    flex: 1,
    height: 32,
  },
  waveformContent: {
    alignItems: 'center',
    gap: 2,
  },
  waveformBar: {
    width: 3,
    borderRadius: 1.5,
    backgroundColor: colors.brand[500],
  },
  pendingRecordingContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    height: 44,
  },
  pendingRecordingTimer: {
    fontSize: fontSize.sm,
    fontWeight: '600',
    color: colors.gray[700],
    minWidth: 42,
  },
  pendingWaveform: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    height: 32,
    overflow: 'hidden',
  },
  recordingMicBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recordingMicCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.red[500],
    alignItems: 'center',
    justifyContent: 'center',
  },
  micBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.gray[100],
  },
  micBtnPressed: {
    backgroundColor: colors.red[100],
    transform: [{ scale: 1.15 }],
  },
  forwardSheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingBottom: Platform.OS === 'ios' ? spacing.xl : spacing.md,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    maxHeight: 400,
  },
  forwardTitle: {
    fontSize: fontSize.base,
    fontWeight: '600',
    color: colors.gray[900],
    marginBottom: spacing.md,
  },
  forwardList: {
    maxHeight: 300,
  },
  forwardItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.gray[200],
  },
  forwardItemText: {
    fontSize: fontSize.base,
    color: colors.gray[800],
    flex: 1,
  },
  headerBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
