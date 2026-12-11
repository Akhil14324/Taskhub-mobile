import { useEffect, useState } from 'react';
import { on } from '../../utils/events';
import { openNotificationTarget } from '../../navigation/navigationRef';
import { useTodos } from '../../context/TodoContext';
import SubmitReview from './SubmitReview';

/** "Submit for review" from anywhere in the app (utils/reviewGate.js), and jumping to a waiting review. */
export default function ReviewHost() {
  const { fetchTodos } = useTodos();
  const [preset, setPreset] = useState(null);
  useEffect(() => {
    const offs = [
      on('review:submit', (p) => setPreset({ todoId: p?.todoId || null })),
      on('review:open', (p) => openNotificationTarget({ screen: 'Review', reviewId: p?.reviewId || undefined })),
    ];
    return () => offs.forEach((off) => off());
  }, []);
  return (
    <SubmitReview
      open={!!preset}
      preset={preset}
      onClose={() => setPreset(null)}
      onSent={() => { setPreset(null); fetchTodos(); }}
    />
  );
}
