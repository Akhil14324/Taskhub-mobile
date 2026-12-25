import { useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { radius } from '../../theme/theme';
import { formatDue, todayYmd, addDays as addDaysYmd } from '../../utils/dates';
import { paletteHex, paletteInk } from '../board/model';
import DueDatePicker from '../DueDatePicker';
import { CONTACT_STATUSES } from '../../utils/workflow';
import { CHANNEL_ICON, CHANNEL_LABEL, callUrl, whatsappUrl, mailUrl, openUrl } from './contact';

export function Field({ label, children, style }) {
  const colors = useColors();
  return (
    <View style={[{ gap: 4 }, style]}>
      <Text style={{ fontSize: 12, fontWeight: '600', color: colors.gray[600] }}>{label}</Text>
      {children}
    </View>
  );
}

/** A day picked with the app's date window; the cross clears it. */
export function DateButton({ value, onChange, label, disabled, warn }) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <Pressable
        onPress={() => setOpen(true)} disabled={disabled} accessibilityRole="button" accessibilityLabel={`${label}: ${value ? formatDue(value) : 'not set'}`}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 6, borderRadius: radius.md, borderWidth: 1, borderColor: colors.gray[300] }}
      >
        <Ionicons name="calendar-outline" size={13} color={warn ? colors.red[600] : colors.gray[600]} />
        <Text style={{ fontSize: 13, color: warn ? colors.red[600] : value ? colors.gray[900] : colors.gray[400] }}>{value ? formatDue(value) : 'Pick a day'}</Text>
      </Pressable>
      {!!value && !disabled && (
        <Pressable onPress={() => onChange('')} hitSlop={6} accessibilityRole="button" accessibilityLabel={`Clear ${label}`}>
          <Ionicons name="close-circle" size={16} color={colors.gray[400]} />
        </Pressable>
      )}
      {open && <DueDatePicker visible allowTime={false} date={value || todayYmd()} onClose={() => setOpen(false)} onChange={({ date }) => { setOpen(false); if (date) onChange(date); }} />}
    </View>
  );
}

/** Quick days for the next follow-up, plus any day. */
export function FollowUpPicker({ value, onChange, label = 'Next follow-up' }) {
  const colors = useColors();
  const today = todayYmd();
  const quick = [['Tomorrow', addDaysYmd(today, 1)], ['In 2 days', addDaysYmd(today, 2)], ['Next week', addDaysYmd(today, 7)]];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
      {quick.map(([l, d]) => {
        const on = value === d;
        return (
          <Pressable key={l} onPress={() => onChange(on ? '' : d)} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`${label}: ${l}`}
            style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.full, borderWidth: 1, borderColor: on ? 'transparent' : colors.gray[300], backgroundColor: on ? paletteHex('blue') : 'transparent' }}>
            <Text style={{ fontSize: 12, fontWeight: on ? '700' : '500', color: on ? paletteInk('blue') : colors.gray[700] }}>{l}</Text>
          </Pressable>
        );
      })}
      <DateButton value={value} onChange={onChange} label={label} />
    </View>
  );
}

/** The seven communication statuses as chips (kept apart from the task's own status). */
export function StatusChips({ value, onChange, disabled }) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {CONTACT_STATUSES.map(([key, label, color]) => {
        const on = value === key;
        return (
          <Pressable
            key={key} disabled={disabled} onPress={() => onChange(on ? '' : key)} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={label}
            style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.full, borderWidth: 1, borderColor: on ? 'transparent' : colors.gray[300], backgroundColor: on ? paletteHex(color) : 'transparent' }}
          >
            <Text style={{ fontSize: 12, fontWeight: on ? '700' : '500', color: on ? paletteInk(color) : colors.gray[700] }}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Call, WhatsApp and Email in one tap (only those with a number or address), and Log. After a call / message the
 * log window opens for that channel so what was said is written down (`onLog(channel)`).
 */
export function ContactButtons({ whom, subject, onLog, small, showLog = true }) {
  const colors = useColors();
  const phone = whom?.phone;
  const wa = whom?.whatsapp || phone;
  const email = whom?.email;
  const greet = `Hello${whom?.person ? ` ${whom.person}` : ''}, about ${subject || 'our work'}: `;
  const acts = [
    phone && ['call', 'Call', () => openUrl(callUrl(phone))],
    wa && ['whatsapp', 'WhatsApp', () => openUrl(whatsappUrl(wa, greet))],
    email && ['email', 'Email', () => openUrl(mailUrl(email, subject))],
  ].filter(Boolean);
  const pad = small ? 6 : 8;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {acts.map(([k, l, go]) => (
        <Pressable
          key={k} onPress={() => { go(); onLog?.(k); }} accessibilityRole="button" accessibilityLabel={`${l} ${whom?.label || 'the vendor'}`}
          style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: pad + 2, paddingVertical: pad - 2, borderRadius: radius.full, backgroundColor: hovered ? paletteHex(k === 'whatsapp' ? 'green' : 'blue') : colors.gray[100] })}
        >
          <Ionicons name={CHANNEL_ICON[k]} size={small ? 13 : 15} color={k === 'whatsapp' ? colors.green[600] : colors.gray[800]} />
          <Text style={{ fontSize: small ? 12 : 13, fontWeight: '600', color: colors.gray[800] }}>{l}</Text>
        </Pressable>
      ))}
      {showLog && !!onLog && (
        <Pressable
          onPress={() => onLog(null)} accessibilityRole="button" accessibilityLabel="Log a communication"
          style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: pad + 2, paddingVertical: pad - 2, borderRadius: radius.full, backgroundColor: hovered ? colors.brand[100] : colors.brand[50] })}
        >
          <Ionicons name="create-outline" size={small ? 13 : 15} color={colors.brand[700] || colors.gray[800]} />
          <Text style={{ fontSize: small ? 12 : 13, fontWeight: '600', color: colors.brand[700] || colors.gray[800] }}>Log</Text>
        </Pressable>
      )}
      {!acts.length && !showLog && <Text style={{ fontSize: 12, color: colors.gray[500] }}>No phone or email saved</Text>}
    </View>
  );
}

export const channelText = (c) => CHANNEL_LABEL[c] || 'Note';
