import { View, Text } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import { useColors } from '../context/ThemeContext';
import AnimatedPressable from './AnimatedPressable';
import useIsDesktop from '../hooks/useBreakpoint';

/**
 * Screen title with a back chevron when the screen was pushed on the stack.
 * Installed PWAs have no browser back button, so every pushed screen needs one. A phone has no tab bar on these
 * screens, so one opened straight from a notification or a reload also gets it, and it goes to the start page.
 */
export default function BackTitle({ title, style }) {
  const colors = useColors();
  const navigation = useNavigation();
  const desktop = useIsDesktop();
  const canGoBack = navigation.canGoBack();
  const back = () => (canGoBack ? navigation.goBack() : navigation.navigate('Main'));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      {(canGoBack || !desktop) && (
        <AnimatedPressable onPress={back} accessibilityLabel="Back" hitSlop={10} haptic="light" style={{ marginLeft: -6, padding: 4 }}>
          <Ionicons name="chevron-back" size={26} color={colors.gray[700]} />
        </AnimatedPressable>
      )}
      <Text accessibilityRole="header" style={[style, { marginBottom: 0, fontSize: 20, lineHeight: 26, fontWeight: '700', letterSpacing: -0.3 }]} numberOfLines={1}>{title}</Text>
    </View>
  );
}
