import { useEffect, useRef } from 'react';

const SLOP = 6; // px a mouse moves before a press becomes a drag
const HOLD_MS = 220; // a finger holds this long before it drags; a quicker swipe scrolls the table as usual
const HOLD_SLOP = 10;
const REACH = 60; // px ahead of the pointer that counts as the dragged column's edge
const EDGE = 64; // px from the table's side where it starts scrolling by itself

/**
 * Drag a column heading left or right (mouse, pen or finger), built on pointer events.
 *
 * Header rows are marked `dataSet={{ colRow: '1' }}` and each movable heading `dataSet={{ colKey }}`; an element
 * marked `data-col-resize` (the width grip) never starts a drag. While dragging, a small copy of the heading
 * follows the pointer, the columns slide aside and a line shows where it will land. The table of a group is marked
 * `data-col-group` and its cells `data-col-slot`. onDrop(key, targetKey, after).
 */
export default function useColumnDrag(rootRef, { onDrop, colors, accent }) {
  const live = useRef({});
  live.current = { onDrop, colors, accent };

  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof root.addEventListener !== 'function') return undefined;
    let press = null; // { key, head, row, box, grab, x, y, lastX, lastY, touch, timer, active, ghost, line, target, frame, pointerId }
    let swallowUntil = 0;

    const mark = (css) => {
      const el = document.createElement('div');
      Object.assign(el.style, { position: 'fixed', pointerEvents: 'none', zIndex: '9999', boxSizing: 'border-box' }, css);
      document.body.appendChild(el);
      return el;
    };

    // The headings in screen order (the DOM order), measured without the slide applied to them.
    const measure = () => {
      const left = press.row.getBoundingClientRect().left;
      let x = 0;
      return [...press.row.querySelectorAll('[data-col-key]')].map((el) => {
        const h = { el, key: el.dataset.colKey, left: left + el.offsetLeft, width: el.offsetWidth, x };
        x += h.width;
        return h;
      });
    };

    // Where the column would land: it passes a neighbour once its leading edge is over that neighbour's middle.
    // The edge is never far from the pointer, so a short drag is enough even for a wide column.
    const aim = () => {
      const heads = measure();
      const from = heads.findIndex((h) => h.el === press.head);
      if (from < 0) return;
      const box = root.getBoundingClientRect();
      const x = Math.min(Math.max(press.lastX, box.left + 1), box.right - 1);
      const lead = x + Math.min(press.head.offsetWidth - press.grab, REACH);
      const trail = x - Math.min(press.grab, REACH);
      let to = from;
      while (to + 1 < heads.length && lead > heads[to + 1].left + heads[to + 1].width / 2) to += 1;
      if (to === from) while (to > 0 && trail < heads[to - 1].left + heads[to - 1].width / 2) to -= 1;
      press.target = to === from ? null : { key: heads[to].key, after: to > from };

      // Slide every cell of the group to where it would be, so the result is visible before letting go.
      const moved = heads.filter((_, i) => i !== from);
      moved.splice(to, 0, heads[from]);
      let at = 0;
      const shift = new Map(moved.map((h) => { const dx = at - h.x; at += h.width; return [h.key, dx]; }));
      press.box.querySelectorAll('[data-col-slot]').forEach((el) => {
        const dx = shift.get(el.dataset.colSlot) || 0;
        el.style.transition = 'transform 160ms ease';
        el.style.transform = dx ? `translateX(${dx}px)` : '';
        el.style.opacity = el.dataset.colSlot === press.key ? '0.45' : '';
      });

      const row = press.row.getBoundingClientRect();
      const table = press.row.parentElement.getBoundingClientRect();
      const edge = heads[from].left + shift.get(press.key);
      Object.assign(press.line.style, {
        left: `${Math.min(Math.max(edge - 2, box.left), box.right - 3)}px`,
        top: `${row.top}px`,
        height: `${Math.max(row.height, Math.min(table.bottom, box.bottom) - row.top)}px`,
      });
      const ghost = Math.min(Math.max(press.lastX - Math.min(press.grab, press.ghost.offsetWidth - 12), box.left), box.right - press.ghost.offsetWidth);
      press.ghost.style.transform = `translate(${ghost}px, ${row.top + 2}px)`;
    };

    const autoScroll = () => {
      if (!press?.active) return;
      const box = root.getBoundingClientRect();
      // Headings that stay put on the left cover the table, so scrolling back starts where they end.
      const covered = [...press.row.querySelectorAll('[data-col-key]')]
        .filter((el) => el !== press.head && getComputedStyle(el).position === 'sticky')
        .reduce((edge, el) => { const r = el.getBoundingClientRect(); return r.left <= edge + 8 ? Math.max(edge, r.right) : edge; }, box.left);
      const left = (root.scrollLeft > 0 ? Math.min(covered, box.left + box.width / 2) : box.left) + EDGE - press.lastX;
      const right = press.lastX - (box.right - EDGE);
      const step = left > 0 ? -Math.min(18, left / 4) : right > 0 ? Math.min(18, right / 3) : 0;
      if (step) {
        const before = root.scrollLeft;
        root.scrollLeft += step;
        if (root.scrollLeft !== before) aim();
      }
      press.frame = requestAnimationFrame(autoScroll);
    };

    const begin = () => {
      const { colors: c, accent: brand } = live.current;
      press.active = true;
      const r = press.head.getBoundingClientRect();
      press.ghost = mark({
        left: '0px', top: '0px', width: `${Math.min(r.width, 220)}px`, height: `${r.height - 4}px`, display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: '0 8px', overflow: 'hidden', whiteSpace: 'nowrap', fontSize: '13px', fontWeight: '500', fontFamily: getComputedStyle(press.head.querySelector('[dir]') || press.head).fontFamily,
        background: c.white, color: c.gray[700], border: `1px solid ${brand}`, borderRadius: '6px', boxShadow: '0 6px 18px rgba(0,0,0,0.18)', opacity: '0.95',
      });
      press.ghost.textContent = press.head.dataset.colTitle || press.head.textContent;
      press.line = mark({ width: '3px', borderRadius: '2px', background: brand, transition: 'left 160ms ease' });
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'grabbing';
      window.getSelection?.()?.removeAllRanges?.();
      if (press.touch) navigator.vibrate?.(10);
      aim();
      press.frame = requestAnimationFrame(autoScroll);
    };

    const finish = (commit) => {
      if (!press) return;
      const p = press;
      press = null;
      clearTimeout(p.timer);
      cancelAnimationFrame(p.frame);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', key, true);
      if (!p.active) return;
      p.box.querySelectorAll('[data-col-slot]').forEach((el) => { el.style.transition = ''; el.style.transform = ''; el.style.opacity = ''; });
      p.ghost.remove();
      p.line.remove();
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      swallowUntil = Date.now() + 400; // letting go must not also open the column's menu
      if (commit && p.target) {
        p.box.dataset.noSlide = '1'; // already seen sliding into place
        live.current.onDrop(p.key, p.target.key, p.target.after);
      }
    };

    function move(e) {
      if (!press || e.pointerId !== press.pointerId) return;
      press.lastX = e.clientX;
      press.lastY = e.clientY;
      if (press.active) { e.preventDefault(); aim(); return; }
      const dx = Math.abs(e.clientX - press.x);
      const dy = Math.abs(e.clientY - press.y);
      if (press.touch) { if (dx > HOLD_SLOP || dy > HOLD_SLOP) finish(false); } else if (dx > SLOP) begin();
    }
    function up(e) { if (press && e.pointerId === press.pointerId) finish(true); }
    function cancel(e) { if (press && e.pointerId === press.pointerId) finish(false); }
    function key(e) { if (e.key === 'Escape' && press?.active) { e.preventDefault(); e.stopPropagation(); finish(false); } }

    const down = (e) => {
      if (press || e.button > 0 || e.isPrimary === false) return;
      if (e.target.closest?.('input, textarea, [data-col-resize]')) return;
      const head = e.target.closest?.('[data-col-key]');
      const row = head?.closest('[data-col-row]');
      const box = row?.closest('[data-col-group]');
      if (!box) return;
      const touch = e.pointerType === 'touch';
      press = { key: head.dataset.colKey, head, row, box, grab: e.clientX - head.getBoundingClientRect().left, x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY, touch, pointerId: e.pointerId, active: false };
      if (touch) press.timer = setTimeout(begin, HOLD_MS);
      window.addEventListener('pointermove', move, { passive: false });
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', cancel);
      window.addEventListener('keydown', key, true);
    };

    // Registered up front and not passive, so a held column can stop the page from scrolling under the finger.
    const touchMove = (e) => { if (press?.active && e.cancelable) e.preventDefault(); };
    const click = (e) => { if (Date.now() < swallowUntil && e.target.closest?.('[data-col-row]')) { e.stopPropagation(); e.preventDefault(); swallowUntil = 0; } };
    const menu = (e) => { if (e.target.closest?.('[data-col-key]') && (press?.touch || press?.active)) e.preventDefault(); };
    const native = (e) => { if (e.target.closest?.('[data-col-row]')) e.preventDefault(); };

    root.addEventListener('pointerdown', down);
    root.addEventListener('touchmove', touchMove, { passive: false });
    root.addEventListener('contextmenu', menu, true);
    root.addEventListener('dragstart', native, true);
    window.addEventListener('click', click, true);
    return () => {
      finish(false);
      root.removeEventListener('pointerdown', down);
      root.removeEventListener('touchmove', touchMove);
      root.removeEventListener('contextmenu', menu, true);
      root.removeEventListener('dragstart', native, true);
      window.removeEventListener('click', click, true);
    };
  }, [rootRef]);
}
