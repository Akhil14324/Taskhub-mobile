import { useState } from 'react';
import { View, Text, Pressable, ScrollView } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../../theme/theme';
import useIsDesktop from '../../../hooks/useBreakpoint';
import BottomSheet from '../../BottomSheet';
import Popover, { anchorOf } from '../../board/Popover';
import { SlideGroup, SlideItem } from '../../SlideGroup';
import AnimatedPressable from '../../AnimatedPressable';
import { accent } from '../../kit';

/** The businesses a person can pick, with the departments of each in their set order. */
export function pickable(structure) {
  return (structure?.businesses || [])
    .filter((b) => structure.can_admin || b.mine || b.can_manage)
    .map((b) => ({ ...b, departments: [...b.departments].sort((x, y) => (x.sort_order - y.sort_order) || x.name.localeCompare(y.name)) }));
}

/**
 * Departments left out of the navigation: the hospital's "Human Resources (HR)" (beside its Doctors department), and
 * only while it holds no task or goal, so nothing filed under it can become unreachable. The department itself stays.
 */
export function hiddenDepartments(structure, tasks = [], goals = []) {
  const used = new Set([...tasks, ...goals].map((x) => x.department_id));
  return new Set((structure?.businesses || [])
    .filter((b) => b.departments.some((d) => d.name === 'Doctors' || d.name === 'HR & Doctors'))
    .flatMap((b) => b.departments.filter((d) => d.name === 'Human Resources (HR)' && !used.has(d.id)).map((d) => d.id)));
}

/**
 * The business and department are picked here: a business chip and the departments in a row on a wide screen, one
 * drop-down sheet on a phone. `value` is { business, department }; `onPick(business, department)`.
 */
export default function DepartmentSwitcher({ structure, value, onPick, road, hidden }) {
  const colors = useColors();
  const desktop = useIsDesktop();
  const [sheet, setSheet] = useState(false);
  const [menu, setMenu] = useState(null);
  const list = pickable(structure).map((b) => ({ ...b, departments: b.departments.filter((d) => !hidden?.has(d.id)) }));
  const biz = list.find((b) => b.id === value?.business) || list[0];
  if (!biz) return null;
  const dept = biz.departments.find((d) => d.id === value?.department);
  const label = road?.active ? 'Road to opening' : (dept ? dept.name : 'Choose a department');

  const chip = (children, onPress, a11y) => (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y}
      style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40, paddingHorizontal: 12, borderRadius: radius.full, borderWidth: 1, borderColor: colors.gray[200], backgroundColor: hovered ? colors.gray[50] : colors.white })}>
      {children}
    </Pressable>
  );

  if (!desktop) {
    return (
      <>
        {chip(
          <>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: accent(biz.color) }} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ fontSize: 12, color: colors.gray[500] }}>{biz.name}</Text>
              <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: '700', color: colors.gray[900] }}>{label}</Text>
            </View>
            <Ionicons name="chevron-down" size={16} color={colors.gray[500]} />
          </>, () => setSheet(true), `Department: ${label}. Change it`)}
        <BottomSheet visible={sheet} onClose={() => setSheet(false)}>
          <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ padding: spacing.md, gap: spacing.md }}>
            {!!road && (
              <Pressable onPress={() => { setSheet(false); road.onPick(); }} accessibilityRole="button" accessibilityState={{ selected: road.active }}
                style={{ flexDirection: 'row', alignItems: 'center', minHeight: 46, paddingHorizontal: 12, borderRadius: radius.md, backgroundColor: road.active ? colors.brand[50] : 'transparent' }}>
                <Ionicons name="flag-outline" size={18} color={BRAND} style={{ marginRight: 10 }} />
                <Text style={{ flex: 1, fontSize: 16, fontWeight: road.active ? '700' : '600', color: colors.gray[900] }}>Road to opening</Text>
                {road.active && <Ionicons name="checkmark" size={18} color={BRAND} />}
              </Pressable>
            )}
            {list.map((b) => (
              <View key={b.id} style={{ gap: 4 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 }}>
                  <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: accent(b.color) }} />
                  <Text style={{ fontSize: 13, fontWeight: '700', color: colors.gray[500] }}>{b.name}</Text>
                </View>
                {b.departments.map((d) => {
                  const on = b.id === biz.id && d.id === dept?.id;
                  return (
                    <Pressable key={d.id} onPress={() => { setSheet(false); onPick(b, d); }} accessibilityRole="button" accessibilityState={{ selected: on }}
                      style={{ flexDirection: 'row', alignItems: 'center', minHeight: 46, paddingHorizontal: 12, borderRadius: radius.md, backgroundColor: on ? colors.brand[50] : 'transparent' }}>
                      <Text style={{ flex: 1, fontSize: 16, fontWeight: on ? '700' : '500', color: colors.gray[900] }}>{d.name}</Text>
                      {on && <Ionicons name="checkmark" size={18} color={BRAND} />}
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </ScrollView>
        </BottomSheet>
      </>
    );
  }

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, flexWrap: 'wrap' }}>
      {chip(
        <>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: accent(biz.color) }} />
          <Text style={{ fontSize: 14, fontWeight: '700', color: colors.gray[900] }}>{biz.name}</Text>
          {list.length > 1 && <Ionicons name="chevron-down" size={14} color={colors.gray[500]} />}
        </>, list.length > 1 ? (e) => setMenu(anchorOf(e)) : undefined, `Business: ${biz.name}`)}
        <SlideGroup style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4, flexShrink: 1, maxWidth: '100%' }} pillStyle={{ borderRadius: radius.full }}>
          {!!road && (
            <SlideItem key="road" active={road.active}>
              <AnimatedPressable onPress={road.onPick} accessibilityRole="tab" accessibilityState={{ selected: road.active }} accessibilityLabel="Road to opening"
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.full }}>
                <Ionicons name="flag-outline" size={15} color={BRAND} />
                <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: road.active ? '700' : '600', color: colors.gray[900] }}>Road to opening</Text>
              </AnimatedPressable>
            </SlideItem>
          )}
          {biz.departments.map((d) => (
            <SlideItem key={d.id} active={!road?.active && d.id === dept?.id}>
              <AnimatedPressable onPress={() => onPick(biz, d)} accessibilityRole="tab" accessibilityState={{ selected: !road?.active && d.id === dept?.id }} accessibilityLabel={d.name}
                style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.full }}>
                <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: d.id === dept?.id ? '700' : '500', color: d.id === dept?.id ? colors.gray[900] : colors.gray[600] }}>{d.name}</Text>
              </AnimatedPressable>
            </SlideItem>
          ))}
        </SlideGroup>
      {menu && (
        <Popover visible anchor={menu} onClose={() => setMenu(null)} width={260}>
          <View style={{ padding: 6, gap: 2 }}>
            {list.map((b) => (
              <Pressable key={b.id} onPress={() => { setMenu(null); onPick(b, b.departments[0] || null); }} accessibilityRole="button"
                style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 10, borderRadius: radius.md, backgroundColor: b.id === biz.id ? colors.brand[50] : hovered ? colors.gray[100] : 'transparent' })}>
                <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: accent(b.color) }} />
                <Text style={{ fontSize: 14, color: colors.gray[900] }}>{b.name}</Text>
              </Pressable>
            ))}
          </View>
        </Popover>
      )}
    </View>
  );
}
