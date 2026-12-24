import { View, Text } from 'react-native';
import BrandMark from './BrandMark';
import useIsDesktop from '../hooks/useBreakpoint';
import { useColors } from '../context/ThemeContext';
import { sidebar } from '../theme/theme';

/**
 * The signed-out pages on a computer: a dark brand panel on the left, the form in a narrow column on the right.
 * A phone shows the screen as it is.
 */
export default function withAuthFrame(Component) {
  function AuthFrame(props) {
    const desktop = useIsDesktop();
    const colors = useColors();
    if (!desktop) return <Component {...props} />;
    return (
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.page }}>
        <View style={{ width: '43%', maxWidth: 620, backgroundColor: sidebar.bg, padding: 56, justifyContent: 'space-between' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <BrandMark size={34} />
            <Text style={{ color: '#FFFFFF', fontSize: 18, fontWeight: '700' }}>TaskHub</Text>
          </View>
          <View style={{ gap: 16 }}>
            <Text style={{ color: '#FFFFFF', fontSize: 40, lineHeight: 48, fontWeight: '700', letterSpacing: -1, maxWidth: 460 }}>One place for the work of the whole company.</Text>
            <Text style={{ color: sidebar.text, fontSize: 15, lineHeight: 23, maxWidth: 420 }}>Tasks, boards, departments, chat and meetings for your whole company.</Text>
          </View>
          <View />
        </View>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <View style={{ flex: 1, width: '100%', maxWidth: 440 }}>
            <Component {...props} />
          </View>
        </View>
      </View>
    );
  }
  AuthFrame.displayName = `AuthFrame(${Component.displayName || Component.name || 'Screen'})`;
  return AuthFrame;
}
