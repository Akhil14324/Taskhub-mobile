import { createContext, useContext, useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { io } from 'socket.io-client';
import * as SecureStore from '../utils/secureStorage';
import { AppState, Platform } from 'react-native';
import api from '../api/client';
import { SOCKET_URL } from '../config';
import { useAuth } from './AuthContext';

const ChatContext = createContext(null);

// Non-chat realtime events other parts of the app can subscribe to (see `subscribe`).
const RELAYED_EVENTS = ['todo:changed', 'programme:changed', 'board:changed', 'notification:new', 'kudos:new', 'automation:effect', 'automation:run', 'buddy:visit', 'timebox:changed'];

function previewFromMeta(meta) {
  if (meta?.kind === 'task') return `Task: ${meta.task?.title || ''}`;
  if (meta?.kind !== 'todos') return null;
  const count = meta.items?.length || 0;
  return count === 1 ? `To-do: ${meta.items[0].title}` : `Shared ${count} to-dos${meta.title ? ` · ${meta.title}` : ''}`;
}

/**
 * One shape for a message, whatever sent it: the socket pushes camelCase, the REST history sends
 * snake_case. Every path (socket, history, resume, send acknowledgement) must go through here, or a
 * message arrives half-formed (no sender, no time) and the bubble draws on the wrong side.
 */
export function normalizeMessage(m) {
  return {
    ...m,
    id: Number(m.id),
    conversationId: Number(m.conversationId ?? m.conversation_id),
    senderId: Number(m.senderId ?? m.sender_id),
    senderName: m.senderName ?? m.sender_name ?? 'Unknown',
    attachmentUrl: m.attachmentUrl ?? m.attachment_url ?? null,
    attachmentType: m.attachmentType ?? m.attachment_type ?? null,
    createdAt: m.createdAt ?? m.created_at,
    editedAt: m.editedAt ?? m.edited_at ?? null,
    isEdited: m.isEdited ?? m.is_edited ?? false,
    deleted_at: m.deleted_at ?? m.deletedAt ?? null,
    deleted_by: m.deleted_by ?? m.deletedBy ?? null,
    replyToId: m.replyToId ?? m.reply_to_id ?? null,
    replyTo: m.replyTo ?? null,
    reactions: m.reactions ?? {},
    readBy: m.readBy || [],
    meta: m.meta ?? null,
  };
}

export function ChatProvider({ children }) {
  const { user } = useAuth();
  const [conversations, setConversations] = useState([]);
  const [activeConversationId, setActiveConversationId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [typingUsers, setTypingUsers] = useState({});
  const [onlineUsers, setOnlineUsers] = useState(new Set());
  const [connected, setConnected] = useState(false);
  // Always the sum of what the list shows, so the badge can never disagree with the conversations.
  const totalUnread = useMemo(() => conversations.reduce((n, c) => n + (c.unread_count || 0), 0), [conversations]);
  const [pinnedMessage, setPinnedMessage] = useState(null);
  const socketRef = useRef(null);
  const messagesRef = useRef([]);
  const conversationsRef = useRef([]);
  const activeConversationIdRef = useRef(null);
  const deletedMessageIdsRef = useRef(new Set());
  const listenersRef = useRef(new Map());
  const seenMessageIdsRef = useRef(new Set());

  /** Listen to a relayed realtime event ('todo:changed' | 'notification:new'). */
  const subscribe = useCallback((event, handler) => {
    if (!listenersRef.current.has(event)) listenersRef.current.set(event, new Set());
    listenersRef.current.get(event).add(handler);
    return () => listenersRef.current.get(event)?.delete(handler);
  }, []);

  useEffect(() => { messagesRef.current = messages; }, [messages]);
  useEffect(() => { conversationsRef.current = conversations; }, [conversations]);
  useEffect(() => { activeConversationIdRef.current = activeConversationId; }, [activeConversationId]);

  // The list is asked again (a few times, a moment apart) when it fails, so a dropped request never leaves
  // the chat list empty until the next message happens to refresh it.
  const fetchConversations = useCallback(async () => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const res = await api.get('/chat/conversations', { __skipOops: attempt < 2 });
        const list = res.data.conversations || [];
        // Keep the open chat even when the server leaves it out (a hidden chat opened from a link).
        setConversations((prev) => {
          const openId = Number(activeConversationIdRef.current);
          const open = openId && !list.some((c) => c.id === openId) ? prev.find((c) => c.id === openId) : null;
          return open ? [open, ...list] : list;
        });
        return list;
      } catch (err) {
        const status = err.response?.status;
        console.error('[chat] fetchConversations error:', status, err.message);
        if (status === 401 || status === 403) return null;
        await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
      }
    }
    return null;
  }, []);

  // One conversation by id (also a hidden one), added to the list so a chat opened from a link or a
  // notification shows its name, people and read marks.
  const fetchConversation = useCallback(async (conversationId) => {
    try {
      const res = await api.get(`/chat/conversations/${conversationId}`, { __skipOops: true });
      const conv = res.data?.conversation;
      if (!conv) return null;
      setConversations((prev) => (prev.some((c) => c.id === conv.id) ? prev.map((c) => (c.id === conv.id ? { ...c, ...conv } : c)) : [conv, ...prev]));
      return conv;
    } catch {
      return null;
    }
  }, []);

  // New messages of the open chat since the last one shown (or the whole first page when nothing is shown yet).
  const catchUpActive = useCallback(async () => {
    const convId = activeConversationIdRef.current;
    if (!convId) return;
    const shown = messagesRef.current.filter((m) => m.conversationId === Number(convId));
    try {
      if (!shown.length) {
        const res = await api.get(`/chat/conversations/${convId}/messages`, { params: { limit: 30 }, __skipOops: true });
        if (Number(activeConversationIdRef.current) !== Number(convId)) return;
        const fresh = (res.data.messages || []).map(normalizeMessage).filter((m) => !deletedMessageIdsRef.current.has(m.id));
        setMessages((prev) => (prev.some((m) => m.conversationId === Number(convId)) ? prev : fresh));
        return;
      }
      const lastId = shown[shown.length - 1].id;
      const res = await api.get(`/chat/conversations/${convId}/messages`, { params: { after: lastId, limit: 100 }, __skipOops: true });
      if (Number(activeConversationIdRef.current) !== Number(convId)) return;
      setMessages((prev) => {
        const have = new Set(prev.map((m) => m.id));
        const add = (res.data.messages || []).map(normalizeMessage)
          .filter((m) => m.conversationId === Number(convId) && !have.has(m.id) && !deletedMessageIdsRef.current.has(m.id));
        return add.length ? [...prev, ...add] : prev;
      });
    } catch { /* the next event or focus tries again */ }
  }, []);

  useEffect(() => {
    if (!user) return;

    let socket;
    let fallbackTimer;

    (async () => {
      const token = await SecureStore.getItemAsync('token');
      if (!token) return;

      socket = io(SOCKET_URL, {
        // Read the token at every (re)connect: the sign-in is renewed while the app stays open, and a
        // reconnect with the old token would be refused and leave chat without live messages.
        auth: (cb) => {
          SecureStore.getItemAsync('token').then((t) => cb({ token: t || token })).catch(() => cb({ token }));
        },
        transports: ['polling', 'websocket'],
      });
      socketRef.current = socket;

      socket.on('connect', () => {
        setConnected(true);
        fetchConversations();
        // After a reconnect the open chat rejoins its room and picks up what was missed meanwhile.
        const openId = activeConversationIdRef.current;
        if (openId) {
          socket.emit('join_conversations', { conversationIds: [Number(openId)] });
          catchUpActive();
        }
      });

      RELAYED_EVENTS.forEach((event) => {
        socket.on(event, (payload) => {
          listenersRef.current.get(event)?.forEach((handler) => {
            try {
              handler(payload);
            } catch (err) {
              console.warn(`[chat] ${event} listener failed:`, err.message);
            }
          });
        });
      });

      socket.on('presence:snapshot', (data) => {
        setOnlineUsers(new Set((data?.userIds || []).map(Number)));
      });

      socket.on('disconnect', () => {
        setConnected(false);
      });

      socket.on('connect_error', (err) => {
        console.error('[chat] socket connect_error:', err.message);
        setConnected(false);
      });

      // Fallback: fetch conversations via REST if socket doesn't connect within 3s
      fallbackTimer = setTimeout(() => {
        if (!socket.connected) {
          console.warn('[chat] Socket not connected after 3s, fetching conversations via REST');
          fetchConversations();
        }
      }, 3000);

      socket.on('message:new', (msg) => {
        const normalized = normalizeMessage(msg);
        const isActive = normalized.conversationId === Number(activeConversationIdRef.current);
        seenMessageIdsRef.current.add(normalized.id);

        setMessages((prev) => {
          if (!isActive || prev.some((m) => m.id === normalized.id)) return prev;
          return [...prev, normalized];
        });

        setConversations((prev) =>
          prev.map((c) =>
            c.id === normalized.conversationId
              ? {
                  ...c,
                  last_message: {
                    id: normalized.id,
                    body: previewFromMeta(normalized.meta) || normalized.body,
                    attachment_url: normalized.attachmentUrl,
                    attachment_type: normalized.attachmentType,
                    sender_id: normalized.senderId,
                    created_at: normalized.createdAt,
                  },
                  unread_count: isActive || normalized.senderId === user.id ? 0 : c.unread_count + 1,
                }
              : c
          )
        );
      });

      socket.on('message:read', (data) => {
        setMessages((prev) =>
          prev.map((m) =>
            m.conversationId === data.conversationId && m.senderId === user.id && m.id <= data.lastReadMessageId
              ? { ...m, readBy: [...new Set([...(m.readBy || []), data.userId])] }
              : m
          )
        );
      });

      socket.on('typing:update', (data) => {
        setTypingUsers((prev) => {
          const key = `${data.conversationId}`;
          const current = prev[key] || [];
          if (data.typing) {
            if (!current.find((u) => u.userId === data.userId)) {
              return { ...prev, [key]: [...current, { userId: data.userId, userName: data.userName }] };
            }
          } else {
            return { ...prev, [key]: current.filter((u) => u.userId !== data.userId) };
          }
          return prev;
        });
      });

      socket.on('presence:update', (data) => {
        setOnlineUsers((prev) => {
          const next = new Set(prev);
          if (data.online) next.add(data.userId);
          else next.delete(data.userId);
          return next;
        });
      });

      socket.on('message:deleted', (data) => {
        const { conversationId, messageId, deletedAt, permanent, deletedBy, deletedByName } = data;
        if (permanent) {
          setMessages((prev) => prev.filter((m) => m.id !== messageId));
          setConversations((prev) =>
            prev.map((c) =>
              c.id === conversationId && c.last_message?.id === messageId
                ? { ...c, last_message: null }
                : c
            )
          );
        } else {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === messageId
                ? { ...m, deleted_at: deletedAt, deleted_by: deletedBy, deleted_by_name: deletedByName, body: null, attachmentUrl: null, attachmentType: null }
                : m
            )
          );
          setConversations((prev) =>
            prev.map((c) =>
              c.id === conversationId && c.last_message?.id === messageId
                ? { ...c, last_message: { ...c.last_message, deleted_at: deletedAt, body: null } }
                : c
            )
          );
        }
      });

      socket.on('conversation:deleted', (data) => {
        const { conversationId } = data;
        setConversations((prev) => prev.filter((c) => c.id !== conversationId));
        if (activeConversationIdRef.current === conversationId) {
          setActiveConversationId(null);
          setMessages([]);
        }
      });

      // Sent to our personal room for every new message in our conversations. Rooms we
      // already joined also deliver message:new, so skip messages we have already counted.
      socket.on('conversation:updated', (data) => {
        const convId = Number(data.conversationId);
        const existing = conversationsRef.current.find((c) => c.id === convId);
        // The open chat may not be in a joined room (opened from a link, or brought back from hidden), so
        // its own messages arrive only through this personal-room event: pull them in here.
        if (convId === Number(activeConversationIdRef.current) && data.messageId && !seenMessageIdsRef.current.has(Number(data.messageId))) {
          catchUpActive();
        }
        if (!existing) {
          fetchConversations();
          return;
        }
        if (data.messageId && seenMessageIdsRef.current.has(Number(data.messageId))) return;
        if (data.messageId) seenMessageIdsRef.current.add(Number(data.messageId));
        const isActive = convId === Number(activeConversationIdRef.current);
        setConversations((prev) =>
          prev.map((c) =>
            c.id === convId
              ? {
                  ...c,
                  last_message: {
                    id: data.messageId,
                    body: data.lastMessagePreview,
                    created_at: data.lastMessageAt,
                  },
                  unread_count: isActive ? 0 : c.unread_count + 1,
                }
              : c
          )
        );
      });

      socket.on('message:reaction', (data) => {
        const { messageId, reactions } = data;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === messageId
              ? { ...m, reactions }
              : m
          )
        );
      });

      socket.on('message:edited', (data) => {
        const { messageId, conversationId, body, editedAt } = data;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === messageId
              ? { ...m, body, isEdited: true, editedAt }
              : m
          )
        );
        setConversations((prev) =>
          prev.map((c) =>
            c.id === Number(conversationId) && c.last_message?.id === messageId
              ? { ...c, last_message: { ...c.last_message, body } }
              : c
          )
        );
      });

    })();

    return () => {
      clearTimeout(fallbackTimer);
      if (socket) {
        socket.disconnect();
        socketRef.current = null;
      }
      setConnected(false);
    };
  }, [user, fetchConversations, catchUpActive]);

  useEffect(() => {
    if (connected && conversations.length > 0) {
      socketRef.current?.emit('join_conversations', {
        conversationIds: conversations.map((c) => c.id),
      });
    }
  }, [connected, conversations]);

  const handleAppStateChange = useCallback((nextAppState) => {
    if (nextAppState === 'active' && socketRef.current) {
      if (!socketRef.current.connected) {
        socketRef.current.connect();
      }
      if (activeConversationId && !messagesRef.current.some((m) => m.conversationId === Number(activeConversationId))) {
        catchUpActive();
      } else if (activeConversationId && messagesRef.current.length > 0) {
        const lastId = messagesRef.current[messagesRef.current.length - 1].id;
        api.get(`/chat/conversations/${activeConversationId}/messages`, {
          params: { after: lastId, limit: 100 },
        }).then((res) => {
          setMessages((prev) => {
            const existingIds = new Set(prev.map((m) => m.id));
            const newMsgs = res.data.messages
              .map(normalizeMessage)
              .filter((m) => m.conversationId === Number(activeConversationId) && !existingIds.has(m.id) && !deletedMessageIdsRef.current.has(m.id));
            return [...prev, ...newMsgs];
          });
        }).catch(() => {});
      }
      fetchConversations();
    }
  }, [activeConversationId, fetchConversations, catchUpActive]);

  // Back online (Wi-Fi returns, laptop wakes): reconnect and refresh, like coming back to the app.
  useEffect(() => {
    if (typeof window === 'undefined' || !window.addEventListener) return undefined;
    const onOnline = () => handleAppStateChange('active');
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [handleAppStateChange]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', handleAppStateChange);
    return () => subscription?.remove();
  }, [handleAppStateChange]);

  const loadMessages = useCallback(async (conversationId, before) => {
    try {
      const params = { limit: 30 };
      if (before) params.before = before;
      const res = await api.get(`/chat/conversations/${conversationId}/messages`, { params });
      const normalized = (res.data.messages || [])
        .map(normalizeMessage)
        .filter((m) => !deletedMessageIdsRef.current.has(m.id));
      // The person may have opened another chat while this request was in flight: drop the answer.
      if (Number(activeConversationIdRef.current) !== Number(conversationId)) return false;
      if (before) {
        setMessages((prev) => [...normalized, ...prev.filter((m) => m.conversationId === Number(conversationId))]);
      } else {
        setMessages(normalized);
      }
      return res.data.has_more;
    } catch {
      return null; // failed: the thread offers to try again
    }
  }, []);

  // The server also broadcasts to the room, but the sender's socket may not have joined it yet (a
  // brand-new chat) or may be on the REST fallback, so add the confirmed message here too (deduped by id).
  const addSent = useCallback((response) => {
    if (!response?.message) return response;
    const msg = normalizeMessage(response.message);
    seenMessageIdsRef.current.add(msg.id);
    if (msg.conversationId === Number(activeConversationIdRef.current)) {
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    }
    return response;
  }, []);

  const sendMessage = useCallback(async (conversationId, body, attachmentUrl, attachmentType, replyToId) => {
    const clientTempId = `temp_${Date.now()}_${Math.random()}`;
    if (socketRef.current && socketRef.current.connected) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Send timeout')), 10000);
        socketRef.current.emit(
          'send_message',
          { conversationId, body, attachmentUrl, attachmentType, clientTempId, replyToId },
          (response) => {
            clearTimeout(timer);
            if (response?.error) reject(new Error(response.error));
            else resolve(addSent(response));
          }
        );
      });
    }
    const res = await api.post(`/chat/conversations/${conversationId}/messages`, {
      body, attachmentUrl, attachmentType, clientTempId, replyToId,
    });
    return addSent(res.data);
  }, [addSent]);

  const markRead = useCallback((conversationId, messageId) => {
    if (socketRef.current && socketRef.current.connected) {
      socketRef.current.emit('mark_read', { conversationId, messageId });
    }
    api.patch(`/chat/conversations/${conversationId}/read`, { messageId }).catch(() => {});

    setConversations((prev) =>
      prev.map((c) =>
        c.id === conversationId
          ? { ...c, unread_count: 0, last_read_message_id: messageId }
          : c
      )
    );
  }, []);

  const sendTypingStart = useCallback((conversationId) => {
    socketRef.current?.emit('typing_start', { conversationId });
  }, []);

  const sendTypingStop = useCallback((conversationId) => {
    socketRef.current?.emit('typing_stop', { conversationId });
  }, []);

  const createConversation = useCallback(async (type, participantIds, name, businessId) => {
    const res = await api.post('/chat/conversations', { type, participantIds, name, businessId });
    const conv = res.data.conversation;
    setConversations((prev) => {
      if (prev.some((c) => c.id === conv.id)) return prev;
      return [conv, ...prev];
    });
    await fetchConversations();
    return conv;
  }, [fetchConversations]);

  const reactToMessage = useCallback((messageId, emoji) => {
    if (socketRef.current && socketRef.current.connected) {
      socketRef.current.emit('react_to_message', { messageId, emoji });
    }
  }, []);

  const editMessage = useCallback(async (messageId, body) => {
    if (socketRef.current && socketRef.current.connected) {
      return new Promise((resolve, reject) => {
        socketRef.current.emit(
          'edit_message',
          { messageId, body },
          (response) => {
            if (response?.error) reject(new Error(response.error));
            else resolve(response);
          }
        );
        setTimeout(() => reject(new Error('Edit timeout')), 10000);
      });
    }
    const res = await api.patch(`/chat/messages/${messageId}`, { body });
    setMessages((prev) =>
      prev.map((m) =>
        m.id === Number(messageId)
          ? { ...m, body, isEdited: true, editedAt: res?.data?.editedAt || new Date().toISOString() }
          : m
      )
    );
    return res.data;
  }, []);

  const forwardMessage = useCallback(async (messageId, targetConversationId) => {
    if (socketRef.current && socketRef.current.connected) {
      return new Promise((resolve, reject) => {
        socketRef.current.emit(
          'forward_message',
          { messageId, targetConversationId },
          (response) => {
            if (response?.error) reject(new Error(response.error));
            else resolve(response);
          }
        );
        setTimeout(() => reject(new Error('Forward timeout')), 10000);
      });
    }
    const original = messagesRef.current.find((m) => m.id === Number(messageId));
    if (!original) {
      throw new Error('Original message not found');
    }
    const res = await api.post(`/chat/conversations/${targetConversationId}/messages`, {
      body: original.body,
      attachmentUrl: original.attachmentUrl,
      attachmentType: original.attachmentType,
    });
    return res.data;
  }, []);

  const pinMessage = useCallback(async (conversationId, messageId) => {
    if (socketRef.current && socketRef.current.connected) {
      return new Promise((resolve, reject) => {
        socketRef.current.emit(
          'pin_message',
          { conversationId, messageId },
          (response) => {
            if (response?.error) reject(new Error(response.error));
            else resolve(response);
          }
        );
        setTimeout(() => reject(new Error('Pin timeout')), 10000);
      });
    }
    const res = await api.put(`/chat/conversations/${conversationId}/pinned`, { messageId });
    return res.data;
  }, []);

  const updateLastSeen = useCallback(() => {
    if (socketRef.current && socketRef.current.connected) {
      socketRef.current.emit('update_last_seen');
    } else {
      api.patch('/chat/last-seen').catch(() => {});
    }
  }, []);

  const muteConversation = useCallback(async (conversationId, muted) => {
    await api.patch(`/chat/conversations/${conversationId}/mute`, { muted });
  }, []);

  const deleteMessage = useCallback(async (messageId, scope) => {
    if (scope === 'me') {
      // For "delete for me", remove from local state immediately
      deletedMessageIdsRef.current.add(Number(messageId));
      setMessages((prev) => prev.filter((m) => m.id !== Number(messageId)));
    }
    try {
      await api.delete(`/chat/messages/${messageId}`, { params: { scope } });
    } catch (err) {
      if (scope === 'me') {
        deletedMessageIdsRef.current.delete(Number(messageId));
      }
      throw err;
    }
    fetchConversations();
  }, [fetchConversations]);

  const deleteConversation = useCallback(async (conversationId) => {
    await api.delete(`/chat/conversations/${conversationId}`);
    setConversations((prev) => prev.filter((c) => c.id !== conversationId));
    if (activeConversationId === conversationId) {
      setActiveConversationId(null);
      setMessages([]);
    }
    await fetchConversations();
  }, [activeConversationId, fetchConversations]);

  const syncMessages = useCallback(async (conversationId, afterId) => {
    const res = await api.get(`/chat/conversations/${conversationId}/messages`, {
      params: { after: afterId, limit: 100 },
    });
    setMessages((prev) => {
      const existingIds = new Set(prev.map((m) => m.id));
      const newMsgs = res.data.messages
        .map(normalizeMessage)
        .filter((m) => m.conversationId === Number(conversationId) && !existingIds.has(m.id));
      return [...prev, ...newMsgs];
    });
  }, []);

  const uploadFile = useCallback(async (fileUri, mimeType, fileName, onProgress) => {
    const formData = new FormData();
    const name = fileName || `upload_${Date.now()}`;
    if (Platform.OS === 'web') {
      // Browsers need a real Blob; pickers give blob:/data: URIs we can fetch.
      const blob = typeof fileUri === 'string' ? await (await fetch(fileUri)).blob() : fileUri;
      const typed = mimeType && blob.type !== mimeType ? new Blob([blob], { type: mimeType }) : blob;
      formData.append('file', typed, name);
    } else {
      formData.append('file', {
        uri: fileUri,
        type: mimeType || 'application/octet-stream',
        name,
      });
    }
    // On web the browser must set the multipart boundary itself.
    const res = await api.post('/chat/upload', formData, {
      ...(Platform.OS === 'web' ? null : { headers: { 'Content-Type': 'multipart/form-data' } }),
      timeout: 120000, // a photo on a slow phone connection takes longer than an ordinary request
      onUploadProgress: onProgress ? (e) => { if (e.total) onProgress(Math.round((e.loaded / e.total) * 100)); } : undefined,
    });
    return res.data;
  }, []);

  const setActiveConversation = useCallback((conversationId) => {
    activeConversationIdRef.current = conversationId; // immediately, so late responses for the old chat are ignored
    setActiveConversationId(conversationId);
    // Join the open chat's room even when it is not in the list yet, so its messages arrive live.
    if (conversationId && socketRef.current?.connected) {
      socketRef.current.emit('join_conversations', { conversationIds: [Number(conversationId)] });
    }
    setMessages([]);
    setTypingUsers({});
    setPinnedMessage(null);
  }, []);

  const fetchPinnedMessage = useCallback(async (conversationId) => {
    if (!conversationId) return;
    try {
      const res = await api.get(`/chat/conversations/${conversationId}/pinned`);
      setPinnedMessage(res.data?.pinnedMessage || null);
    } catch {
      // ignore
    }
  }, []);

  const value = {
    conversations,
    activeConversationId,
    messages,
    typingUsers,
    onlineUsers,
    totalUnread,
    connected,
    pinnedMessage,
    fetchConversations,
    loadMessages,
    sendMessage,
    markRead,
    sendTypingStart,
    sendTypingStop,
    createConversation,
    fetchConversation,
    deleteMessage,
    deleteConversation,
    syncMessages,
    uploadFile,
    setActiveConversation,
    reactToMessage,
    editMessage,
    forwardMessage,
    pinMessage,
    fetchPinnedMessage,
    updateLastSeen,
    muteConversation,
    subscribe,
  };

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}

export function useChat() {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error('useChat must be used within ChatProvider');
  return ctx;
}
