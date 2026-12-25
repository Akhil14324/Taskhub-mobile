import { useState } from 'react';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { useTodos } from '../../context/TodoContext';
import { MoreMenu } from '../UI';
import { showToast, confirmDialog } from '../../utils/events';
import GoalEditor from './GoalEditor';
import LinkTasksSheet from './LinkTasksSheet';
import RestructureSheet from './RestructureSheet';

/**
 * Everything a screen needs to manage goals: the goal window (new / edit), the goal menu (edit, add existing tasks,
 * mark achieved / make active again, delete), adding a task under a goal, and the restructure window.
 * `data` is the GET /goal-boards answer and `reload` reloads the screen; render `hosts` once in the screen.
 */
export default function useGoalActions({ data, reload, today }) {
  const colors = useColors();
  const { createTodo } = useTodos();
  const [editor, setEditor] = useState(null); // { goal?, kind?, departmentId? }
  const [linking, setLinking] = useState(null);
  const [menuGoal, setMenuGoal] = useState(null);
  const [restructuring, setRestructuring] = useState(false);
  const fail = (e, message) => showToast({ message: e?.response?.data?.error || message, tone: 'error' });

  // A task added under a goal is made in the goal's business and department, then put under the goal.
  const addTask = async (goal, title) => {
    let id = null;
    try {
      await createTodo({ title, business_id: goal.business_id, department_id: goal.department_id }, { onId: (v) => { id = v; } });
      if (id) await api.put(`/goal-boards/tasks/${id}`, { goal_id: goal.id }, { __skipOops: true });
      await reload();
      return true;
    } catch (e) {
      fail(e, 'Could not add the task');
      return false;
    }
  };

  const saveStatus = async (goal, status) => {
    try {
      await api.put(`/goal-boards/goals/${goal.id}`, { status }, { __skipOops: true });
      showToast({ message: status === 'achieved' ? 'Goal marked as achieved' : 'Goal is active again', tone: 'success', icon: 'flag' });
      reload();
    } catch (e) { fail(e, 'Could not change the goal'); }
  };

  const removeGoal = async (goal) => {
    const ok = await confirmDialog({
      title: `Delete "${goal.title}"?`,
      message: goal.scope === 'company'
        ? 'Department goals that serve it stay; they just no longer point to it.'
        : `Its ${goal.total} ${goal.total === 1 ? 'task stays' : 'tasks stay'} exactly as ${goal.total === 1 ? 'it is' : 'they are'} and ${goal.total === 1 ? 'goes' : 'go'} back to "Unassigned goal".`,
      confirmLabel: 'Delete', destructive: true,
    });
    if (!ok) return;
    try {
      await api.delete(`/goal-boards/goals/${goal.id}`, { __skipOops: true });
      showToast({ message: 'Goal deleted', tone: 'success', icon: 'trash' });
      reload();
    } catch (e) { fail(e, 'Could not delete the goal'); }
  };

  const menuItems = (goal) => [
    { icon: 'create-outline', label: 'Edit goal', run: () => setEditor({ goal }) },
    ...(goal.scope === 'business' && goal.status === 'active' ? [{ icon: 'add-circle-outline', label: 'Add existing tasks', run: () => setLinking(goal) }] : []),
    goal.status === 'active'
      ? { icon: 'trophy-outline', label: 'Mark as achieved', run: () => saveStatus(goal, 'achieved') }
      : { icon: 'refresh-outline', label: 'Make active again', run: () => saveStatus(goal, 'active') },
    { icon: 'trash-outline', label: 'Delete goal', color: colors.red[600], run: () => removeGoal(goal) },
  ];

  const hosts = (
    <>
      <GoalEditor
        open={!!editor} onClose={() => setEditor(null)} onSaved={reload} data={data}
        goal={editor?.goal || null} kind={editor?.kind} departmentId={editor?.departmentId}
      />
      <LinkTasksSheet open={!!linking} onClose={() => setLinking(null)} goal={linking} data={data} today={today} onDone={reload} />
      <RestructureSheet open={restructuring} onClose={() => setRestructuring(false)} onApplied={reload} />
      <MoreMenu
        visible={!!menuGoal} onClose={() => setMenuGoal(null)} title={menuGoal?.title}
        items={menuGoal ? menuItems(menuGoal) : []} onItemPress={(item) => { setMenuGoal(null); item.run(); }}
      />
    </>
  );

  return {
    /** Opens the goal window: `{ goal }` edits it, `{ departmentId }` starts a department goal, `{ kind: 'company' }` a company goal. */
    edit: (what = {}) => setEditor(what),
    openMenu: setMenuGoal,
    addTask,
    restructure: () => setRestructuring(true),
    hosts,
  };
}
