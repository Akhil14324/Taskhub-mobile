import { View, Text } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, fontSize } from '../../theme/theme';
import { formatDue } from '../../utils/dates';
import { when } from './parts';
import { AttachmentList } from '../todos/collab';

/**
 * The reviewer's feedback on work that was sent back, with the photos and PDFs they attached to explain it.
 * `review`: { kind, by, note, at, new_due_date, files }.
 */
export default function ReworkBanner({ review, mine, children }) {
  const colors = useColors();
  const pushed = review.kind === 'push';
  return (
    <View style={{ padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.amber[50], borderWidth: 1, borderColor: colors.amber[100], gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <Ionicons name={pushed ? 'calendar' : 'arrow-undo'} size={17} color={colors.amber[700]} />
        <Text style={{ flex: 1, fontSize: fontSize.base, fontWeight: '700', color: colors.amber[700] }}>
          {pushed ? `Rework required · rescheduled${review.new_due_date ? ` to ${formatDue(review.new_due_date)}` : ''}` : 'Rework required'}
        </Text>
      </View>
      {!!review.note && <Text style={{ fontSize: fontSize.base, color: colors.gray[900], lineHeight: 20, wordBreak: 'break-word' }} selectable>{review.note}</Text>}
      {!!review.files?.length && (
        <View>
          <Text style={{ fontSize: 12, fontWeight: '700', color: colors.gray[700] }}>
            {review.files.length === 1 ? '1 file' : `${review.files.length} files`} from the reviewer · tap to open or download
          </Text>
          <AttachmentList items={review.files} />
        </View>
      )}
      <Text style={{ fontSize: 12, color: colors.gray[600] }}>{review.by}{review.at ? ` · ${when(review.at)}` : ''}</Text>
      {mine && <Text style={{ fontSize: fontSize.sm, color: colors.gray[700] }}>Make the changes to the description or files, then resubmit for review.</Text>}
      {!!children && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>{children}</View>}
    </View>
  );
}
