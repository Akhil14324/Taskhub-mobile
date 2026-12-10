// One way to read and change a task's department, used by every view. The value lives on the server
// (task_classifications); screens hold copies, which hear every change through the 'todo:department' event.
import api from '../../api/client';
import { emit, showToast } from '../../utils/events';
import { PALETTE } from '../../theme/theme';
import { cachedStructure } from './useStructure';

export const UNCLASSIFIED = 'Unclassified';
export const DEPARTMENT_EVENT = 'todo:department';

const HUES = ['blue', 'green', 'orange', 'purple', 'pink', 'aquamarine', 'red', 'yellow'];
/** The same department name has the same colour everywhere. */
export function departmentHex(name) {
  if (!name) return null;
  let n = 0;
  for (const ch of String(name).toLowerCase()) n = (n * 31 + ch.charCodeAt(0)) % 9973;
  return PALETTE[HUES[n % HUES.length]].hex;
}

const businessOf = (structure, id) => structure?.businesses.find((b) => b.id === id);

/**
 * The departments a task may be put in: those of its own business (a branch's only for that branch's tasks),
 * A to Z. Someone who may only take unplaced work gets just the departments they manage.
 */
export function choicesFor(structure, task, mayClassify = true) {
  const list = businessOf(structure, task.business_id)?.departments || [];
  return list
    .filter((d) => !d.site_id || d.site_id === task.site_id)
    .filter((d) => mayClassify || !!task.department_id || d.i_manage)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** May the person change this task's department? Server flags first, then departments they manage. */
export function mayMoveDepartment(task) {
  if (!task || task.pending || !task.business_id) return false;
  if (task.permissions?.can_classify || task.can_classify) return true;
  const business = businessOf(cachedStructure(), task.business_id);
  if (!business) return false;
  return task.department_id
    ? !!business.departments.find((d) => d.id === task.department_id)?.i_manage
    : business.departments.some((d) => d.i_manage);
}

/** A task (and the sub-tasks that were following it) with a department change applied. Same list when untouched. */
export function applyDepartment(list, change) {
  const byId = new Map(list.map((t) => [t.id, t]));
  const follows = (t) => {
    if (t.id === change.id) return true;
    if ((t.department_id || null) !== change.from.department_id) return false;
    for (let p = t.parent_id, i = 0; p && i < 20; p = byId.get(p)?.parent_id, i += 1) if (p === change.id) return true;
    return false;
  };
  let hit = false;
  const out = list.map((t) => {
    if (!follows(t)) return t;
    hit = true;
    return { ...t, ...change.to };
  });
  return hit ? out : list;
}

const queue = new Map(); // task id -> { last: promise, seq, saved }

/**
 * Move a task to a department (null = Unclassified). Every screen changes at once; a refused change puts the last
 * saved value back and says why. Quick changes to one task are saved in the order they were made.
 */
export function setDepartment(task, departmentId) {
  const structure = cachedStructure();
  const nameOf = (id) => businessOf(structure, task.business_id)?.departments.find((d) => d.id === id)?.name || null;
  const from = { department_id: task.department_id || null, department_name: task.department_name || nameOf(task.department_id) };
  const to = { department_id: departmentId || null, department_name: nameOf(departmentId) };
  if (from.department_id === to.department_id) return Promise.resolve(true);

  const entry = queue.get(task.id) || { last: Promise.resolve(), seq: 0, saved: from };
  queue.set(task.id, entry);
  const seq = (entry.seq += 1);
  emit(DEPARTMENT_EVENT, { id: task.id, from, to, saving: 'start' });

  const run = async () => {
    try {
      // A personal to-do keeps its business as a label.
      const res = await api.put(`/departments/tasks/${task.id}`, { business_id: task.personal ? task.business_id : undefined, department_id: to.department_id }, { __skipOops: true });
      // A sub-task left without its own department takes its main task's.
      entry.saved = { department_id: res.data.department_id || null, department_name: nameOf(res.data.department_id) };
      emit(DEPARTMENT_EVENT, { id: task.id, from: to, to: seq === entry.seq ? entry.saved : to, saving: 'done', latest: seq === entry.seq });
      return true;
    } catch (e) {
      showToast({ message: e?.response?.data?.error || 'Could not change the department', tone: 'error' });
      emit(DEPARTMENT_EVENT, { id: task.id, from: to, to: seq === entry.seq ? entry.saved : to, saving: 'done', latest: seq === entry.seq });
      return false;
    } finally {
      if (seq === entry.seq) queue.delete(task.id);
    }
  };
  entry.last = entry.last.then(run, run);
  return entry.last;
}
