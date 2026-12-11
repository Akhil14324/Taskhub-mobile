import { forwardRef, memo, useEffect, useImperativeHandle, useLayoutEffect, useRef } from 'react';
import { View } from 'react-native';

// Within this distance of the end the reader counts as "at the latest message".
const NEAR_BOTTOM = 80;
// Older messages are asked for this far before the reader reaches the first one.
const NEAR_TOP = 240;

/**
 * The scrolling part of a chat. It is either stuck to the latest message, or holding the message the
 * reader is looking at in place, and it applies that before the browser paints: a chat opens at its end
 * with nothing to see on the way, and older pages, edits, deletes, late pictures or the keyboard do not
 * move what is being read. Rows are found by `data-msg-id`, in message order.
 * Give it `key={conversationId}` so each chat starts at its latest message.
 */
const MessageScroller = forwardRef(function MessageScroller(
  { messages, userId, renderItem, header, contentStyle, hasMore, onLoadOlder, onJumpState, onTopMessage }, ref,
) {
  const scrollRef = useRef(null);
  const contentRef = useRef(null);
  const stuck = useRef(true);
  const touched = useRef(false); // the reader has put a hand on this list
  const anchors = useRef([]);
  const size = useRef({ scroll: 0, client: 0 });
  const lastId = useRef(null);
  const fresh = useRef(0);
  const reported = useRef({ away: false, count: 0 });
  const latest = useRef({});
  latest.current = { messages, onLoadOlder, onJumpState, onTopMessage };

  const rows = () => scrollRef.current.querySelectorAll('[data-msg-id]');
  const rowOf = (id) => scrollRef.current?.querySelector(`[data-msg-id="${id}"]`);
  const fromEnd = (el) => el.scrollHeight - el.scrollTop - el.clientHeight;

  // The first rows on screen and where each one sits. Several, in case the first is deleted.
  const remember = () => {
    const el = scrollRef.current;
    const list = rows();
    const top = el.getBoundingClientRect().top;
    let lo = 0;
    let hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid].getBoundingClientRect().bottom > top) hi = mid; else lo = mid + 1;
    }
    anchors.current = Array.from({ length: Math.min(3, list.length - lo) }, (_, i) => {
      const row = list[lo + i];
      return { id: row.getAttribute('data-msg-id'), offset: row.getBoundingClientRect().top - top };
    });
    size.current = { scroll: el.scrollHeight, client: el.clientHeight };
    const first = anchors.current[0];
    if (first) {
      const msg = latest.current.messages.find((m) => String(m.id) === first.id);
      if (msg) latest.current.onTopMessage?.(msg);
    }
  };

  const report = () => {
    const el = scrollRef.current;
    if (stuck.current) fresh.current = 0;
    const next = { away: !stuck.current && fromEnd(el) > NEAR_BOTTOM, count: fresh.current };
    if (next.away === reported.current.away && next.count === reported.current.count) return;
    reported.current = next;
    latest.current.onJumpState?.(next);
  };

  // After anything that can change heights: back to the end, or back to the row being read.
  const settle = () => {
    const el = scrollRef.current;
    if (!el) return;
    // A screen that is not shown has no size, and the browser may forget its position: redo it on return.
    if (!el.clientHeight) { size.current = { scroll: 0, client: 0 }; return; }
    if (stuck.current) {
      el.scrollTop = el.scrollHeight;
    } else {
      for (const a of anchors.current) {
        const row = rowOf(a.id);
        if (!row) continue;
        const moved = row.getBoundingClientRect().top - el.getBoundingClientRect().top - a.offset;
        if (Math.abs(moved) >= 1) el.scrollTop += moved;
        break;
      }
    }
    remember();
    report();
  };

  useLayoutEffect(() => {
    const newest = messages[messages.length - 1];
    if (newest && lastId.current !== null && newest.id > lastId.current) {
      const added = messages.filter((m) => m.id > lastId.current);
      // What you send is always shown; what others send waits if you are reading further up.
      if (added.some((m) => m.senderId === userId)) stuck.current = true;
      else if (!stuck.current) fresh.current += added.length;
    }
    lastId.current = newest ? newest.id : null;
    settle();
  }, [messages]);

  // A page that does not fill the screen cannot be scrolled, so ask for the one before it here.
  useEffect(() => {
    const el = scrollRef.current;
    if (hasMore && el && el.clientHeight && el.scrollHeight <= el.clientHeight) latest.current.onLoadOlder?.();
  }, [messages, hasMore]);

  useEffect(() => {
    const el = scrollRef.current;
    const onScroll = () => {
      if (!el.clientHeight) return;
      // Until the reader touches the list, only the browser can have moved it away from the end: put it back.
      if (!touched.current && stuck.current && fromEnd(el) > NEAR_BOTTOM) { settle(); return; }
      // A scroll the browser makes because heights changed says nothing about what the reader wants.
      const resized = el.scrollHeight !== size.current.scroll || el.clientHeight !== size.current.client;
      if (fromEnd(el) <= NEAR_BOTTOM) stuck.current = true;
      else if (!resized) stuck.current = false;
      if (!resized) remember();
      if (el.scrollTop < NEAR_TOP) latest.current.onLoadOlder?.();
      report();
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    const onTouch = () => { touched.current = true; };
    const hands = ['touchstart', 'mousedown', 'wheel', 'keydown'];
    hands.forEach((name) => el.addEventListener(name, onTouch, { passive: true }));
    // Pictures, fonts, the keyboard, the reply bar: anything that resizes the list or what is in it.
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(settle);
    observer?.observe(el);
    observer?.observe(contentRef.current);
    return () => {
      el.removeEventListener('scroll', onScroll);
      hands.forEach((name) => el.removeEventListener(name, onTouch));
      observer?.disconnect();
    };
  }, []);

  useImperativeHandle(ref, () => ({
    jumpToLatest() {
      stuck.current = true;
      settle();
    },
    showMessage(id) {
      const el = scrollRef.current;
      const row = rowOf(id);
      if (!row) return false;
      const box = row.getBoundingClientRect();
      const top = el.scrollTop + box.top - el.getBoundingClientRect().top - (el.clientHeight - box.height) / 2;
      stuck.current = false;
      el.scrollTo({ top, behavior: 'smooth' });
      return true;
    },
  }), []);

  return (
    <View ref={scrollRef} style={styles.scroll}>
      <View ref={contentRef} style={[styles.content, contentStyle]}>
        {header}
        {messages.map((item, index) => <View key={item.id}>{renderItem({ item, index })}</View>)}
      </View>
    </View>
  );
});

const styles = {
  scroll: { flex: 1, minHeight: 0, overflowX: 'hidden', overflowY: 'auto', overscrollBehavior: 'contain', overflowAnchor: 'none' },
  content: { flexShrink: 0 },
};

export default memo(MessageScroller);
