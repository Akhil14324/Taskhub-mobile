import { View, Text } from 'react-native';
import { useAuth } from '../../context/AuthContext';
import { useColors } from '../../context/ThemeContext';
import { fontSize } from '../../theme/theme';
import { emit } from '../../utils/events';
import { reviewStep, openReview } from '../../utils/reviewGate';
import { Button } from './parts';

/** In a task window, in place of "Mark as done" on work that needs review. */
export default function ReviewAction({ task }) {
  const { user } = useAuth();
  const colors = useColors();
  const step = reviewStep(task, user?.id);
  if (!step) return null;
  const note = { fontSize: fontSize.sm, color: colors.gray[600] };
  return (
    <View style={{ gap: 6, alignItems: 'flex-start', paddingVertical: 4 }}>
      {step === 'submit' && <Button label={task.rework_state ? 'Resubmit for Review' : 'Submit for review'} icon="send" tone="solid" onPress={() => emit('review:submit', { todoId: task.id })} />}
      {step === 'pending' && <Button label="Pending review · open" icon="hourglass-outline" onPress={() => openReview(task)} accessibilityLabel="Open the pending review" />}
      <Text style={note}>
        {step === 'submit' ? 'Completed once the reviewer approves it.'
          : step === 'pending' ? 'Waiting for approval.'
            : `${task.assignee_name || 'The assigned person'} submits this for review when it is finished.`}
      </Text>
    </View>
  );
}
