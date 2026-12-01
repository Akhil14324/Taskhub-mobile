// Mandatory review: a task somebody else gave to its assignee (`needs_review`, decided by the server) is completed only
// by approving its review. Every place that would tick one off comes through here; the server refuses it anyway.
import { emit, showToast } from './events';

/** Where an open task that needs review stands for this person: 'submit' | 'pending' | 'theirs', else null. */
export function reviewStep(task, userId) {
  if (!task?.needs_review || task.is_done) return null;
  if (task.status === 'in_review') return 'pending';
  return (task.assignee_id || task.created_by) === userId ? 'submit' : 'theirs';
}

/** The label of work a reviewer sent back and that has not been picked up yet, else null. */
export const reworkTag = (task) => (task?.is_done ? null
  : task?.rework_state === 'required' ? 'Rework required'
    : task?.rework_state === 'rescheduled' ? 'Rescheduled' : null);

/** Opens the Review page on a task's waiting review. */
export const openReview = (task) => emit('review:open', { reviewId: task.pending_review_id || null });

/**
 * Called when someone tries to finish a task. True when review takes over: the submit window opens, the waiting review
 * is shown, or they are told whose task it is. False when it can be ticked off as usual.
 */
export function gateFinish(task, userId) {
  const step = reviewStep(task, userId);
  if (!step) return false;
  if (step === 'submit') emit('review:submit', { todoId: task.id });
  else if (step === 'pending') openReview(task);
  else showToast({ message: `Only ${task.assignee_name || 'the person it is assigned to'} can submit this for review`, icon: 'lock-closed-outline' });
  return true;
}
