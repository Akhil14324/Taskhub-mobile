import { View, Text } from 'react-native';
import { useColors } from '../../context/ThemeContext';
import { radius } from '../../theme/theme';
import { departmentHex, UNCLASSIFIED } from './assign';

/** How a department looks wherever it is shown: a colour dot and the name; "Unclassified" in grey. */
export default function DepartmentLabel({ name, small, style }) {
  const colors = useColors();
  return (
    <View
      accessibilityLabel={`Department: ${name || UNCLASSIFIED}`}
      style={[{ flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: '100%', paddingHorizontal: small ? 6 : 8, paddingVertical: small ? 1 : 3, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.gray[200] }, style]}
    >
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: departmentHex(name) || colors.gray[300] }} />
      <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: small ? 11 : 12, color: name ? colors.gray[800] : colors.gray[500] }}>{name || UNCLASSIFIED}</Text>
    </View>
  );
}
