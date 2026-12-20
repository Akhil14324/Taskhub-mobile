import { useEffect } from 'react';
import { Platform } from 'react-native';

const DROP_MARK = 'inset 0 2px 0 #D4621A';
const DROP_MARK_AFTER = 'inset 0 -2px 0 #D4621A';

/**
 * Drag-and-drop reordering for web (desktop browsers; touch screens keep the swipe gestures).
 *
 * The container holds rows marked `dataSet={{ todoRow: <id>, group: <key> }}`. Inside a row, the
 * element marked `dataSet={{ dragHandle: '1' }}` and given draggable="true" starts the drag.
 * Rows only reorder within their own group (a section / list). onReorder(ids) gets the new
 * order of that group's row ids.
 */
export default function useWebReorder(containerRef, { enabled, onReorder, touch = false }) {
  useEffect(() => {
    if (Platform.OS !== 'web' || !enabled) return undefined;
    const root = containerRef.current;
    if (!root || typeof root.addEventListener !== 'function') return undefined;

    let dragRow = null;
    let overRow = null;
    const rowOf = (el) => (el && el.closest ? el.closest('[data-todo-row]') : null);
    const clearMark = () => {
      if (overRow) overRow.style.boxShadow = '';
      overRow = null;
    };

    const onDragStart = (e) => {
      const handle = e.target && e.target.closest ? e.target.closest('[data-drag-handle]') : null;
      const row = rowOf(handle);
      if (!row) return;
      dragRow = row;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', row.dataset.todoRow);
      if (e.dataTransfer.setDragImage) e.dataTransfer.setDragImage(row, 24, 20);
      row.style.opacity = '0.45';
    };

    const onDragOver = (e) => {
      if (!dragRow) return;
      const row = rowOf(e.target);
      if (!row || row === dragRow || row.dataset.group !== dragRow.dataset.group) return;
      e.preventDefault();
      const rect = row.getBoundingClientRect();
      const after = e.clientY > rect.top + rect.height / 2;
      if (overRow && overRow !== row) overRow.style.boxShadow = '';
      overRow = row;
      row.style.boxShadow = after ? DROP_MARK_AFTER : DROP_MARK;
      row.dataset.dropAfter = after ? '1' : '0';
    };

    const onDrop = (e) => {
      if (!dragRow || !overRow) return;
      e.preventDefault();
      const group = dragRow.dataset.group;
      const after = overRow.dataset.dropAfter === '1';
      const rows = [...root.querySelectorAll('[data-todo-row]')].filter((r) => r.dataset.group === group && r !== dragRow);
      const targetIndex = rows.indexOf(overRow);
      rows.splice(after ? targetIndex + 1 : targetIndex, 0, dragRow);
      const ids = rows.map((r) => Number(r.dataset.todoRow));
      clearMark();
      onReorder(ids);
    };

    const onDragEnd = () => {
      if (dragRow) dragRow.style.opacity = '';
      clearMark();
      dragRow = null;
    };

    // Phones and tablets: press and hold a row (about half a second) and it lifts; slide to its new place and let go. Same
    // rows, same groups, same onReorder as the mouse drag. A short touch still scrolls and taps as usual.
    let press = null; let lifted = null; let overT = null; let suppressClick = false;
    const HOLD_MS = 450; const SLOP = 8;
    const orderFrom = (row, over) => {
      const group = row.dataset.group;
      const after = over.dataset.dropAfter === '1';
      const rows = [...root.querySelectorAll('[data-todo-row]')].filter((r) => r.dataset.group === group && r !== row);
      const at = rows.indexOf(over);
      rows.splice(after ? at + 1 : at, 0, row);
      return rows.map((r) => Number(r.dataset.todoRow));
    };
    const clearT = () => { if (overT) overT.style.boxShadow = ''; overT = null; };
    const endTouch = (commit) => {
      clearTimeout(press?.timer);
      if (lifted) {
        lifted.style.opacity = ''; lifted.style.transform = '';
        const row = lifted; const over = overT;
        clearT(); lifted = null; suppressClick = true; setTimeout(() => { suppressClick = false; }, 350);
        if (commit && over && over !== row) onReorder(orderFrom(row, over));
      }
      press = null;
    };
    const onPointerDown = (e) => {
      if (e.pointerType === 'mouse') return;
      const row = rowOf(e.target);
      if (!row || !row.dataset.group) return;
      press = { row, x: e.clientX, y: e.clientY, timer: setTimeout(() => {
        lifted = row; row.style.opacity = '0.55';
        try { navigator.vibrate && navigator.vibrate(12); } catch { /* not every phone vibrates */ }
      }, HOLD_MS) };
    };
    const onPointerMove = (e) => {
      if (!press) return;
      if (!lifted) { if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > SLOP) { clearTimeout(press.timer); press = null; } return; }
      const hit = document.elementFromPoint(e.clientX, e.clientY);
      const row = rowOf(hit);
      if (!row || row === lifted || row.dataset.group !== lifted.dataset.group) return;
      const rect = row.getBoundingClientRect();
      const after = e.clientY > rect.top + rect.height / 2;
      if (overT && overT !== row) overT.style.boxShadow = '';
      overT = row; row.style.boxShadow = after ? DROP_MARK_AFTER : DROP_MARK; row.dataset.dropAfter = after ? '1' : '0';
    };
    const onTouchMove = (e) => { if (lifted && e.cancelable) e.preventDefault(); }; // the page must not scroll while a row is held
    const onUp = () => endTouch(true);
    const onCancel = () => endTouch(false);
    const onClickCapture = (e) => { if (suppressClick) { e.stopPropagation(); e.preventDefault(); } };
    const onContext = (e) => { if (press || lifted) e.preventDefault(); };
    if (touch) {
      root.addEventListener('pointerdown', onPointerDown);
      root.addEventListener('pointermove', onPointerMove);
      root.addEventListener('pointerup', onUp);
      root.addEventListener('pointercancel', onCancel);
      root.addEventListener('touchmove', onTouchMove, { passive: false });
      root.addEventListener('click', onClickCapture, true);
      root.addEventListener('contextmenu', onContext);
    }

    root.addEventListener('dragstart', onDragStart);
    root.addEventListener('dragover', onDragOver);
    root.addEventListener('drop', onDrop);
    root.addEventListener('dragend', onDragEnd);
    return () => {
      root.removeEventListener('dragstart', onDragStart);
      root.removeEventListener('dragover', onDragOver);
      root.removeEventListener('drop', onDrop);
      root.removeEventListener('dragend', onDragEnd);
      if (touch) {
        root.removeEventListener('pointerdown', onPointerDown);
        root.removeEventListener('pointermove', onPointerMove);
        root.removeEventListener('pointerup', onUp);
        root.removeEventListener('pointercancel', onCancel);
        root.removeEventListener('touchmove', onTouchMove);
        root.removeEventListener('click', onClickCapture, true);
        root.removeEventListener('contextmenu', onContext);
        endTouch(false);
      }
      onDragEnd();
    };
  }, [containerRef, enabled, onReorder, touch]);
}

/** Ref callback that makes a handle element draggable (web only). */
export function makeDraggable(el) {
  if (el && typeof el.setAttribute === 'function') el.setAttribute('draggable', 'true');
}
