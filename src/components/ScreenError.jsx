import { View, Text } from 'react-native';
import { useColors } from '../context/ThemeContext';
import { useLang } from '../context/LanguageContext';
import { spacing, radius, fontSize } from '../theme/theme';
import AnimatedPressable from './AnimatedPressable';

/** Shown in place of one screen that failed to draw. The sidebar, tabs and every other screen keep working. */
export default function ScreenError({ onRetry, onBack }) {
  const colors = useColors();
  const { t } = useLang();
  const button = (label, onPress, primary) => (
    <AnimatedPressable
      onPress={onPress}
      style={{ paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderRadius: radius.lg, backgroundColor: primary ? colors.brand[600] : colors.gray[100] }}
    >
      <Text style={{ fontSize: fontSize.sm, fontWeight: '700', color: primary ? '#ffffff' : colors.gray[800] }}>{label}</Text>
    </AnimatedPressable>
  );
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg, gap: spacing.md, backgroundColor: colors.page }}>
      <Text style={{ fontSize: fontSize.lg, fontWeight: '700', color: colors.gray[900] }}>{t('somethingWentWrong')}</Text>
      <Text style={{ fontSize: fontSize.sm, color: colors.gray[500], textAlign: 'center' }}>This screen could not open. The rest of TaskHub still works.</Text>
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        {button(t('tryAgain'), onRetry, true)}
        {!!onBack && button('Go back', onBack, false)}
      </View>
    </View>
  );
}
