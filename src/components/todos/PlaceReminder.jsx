import { useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, StyleSheet } from 'react-native';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, fontSize } from '../../theme/theme';
import api from '../../api/client';
import { Chip } from '../kit';
import { emit, showToast } from '../../utils/events';
import { currentSpot, parseSpot, sendPlaceToPhone, removePlaceFromPhone, inAndroidApp } from '../../utils/place';

const RADII = [100, 200, 500];

/** The "At a place" row of a task window: ring me when I get there. Only the person who set it sees it. */
export default function PlaceReminder({ todoId, title }) {
  const colors = useColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [place, setPlace] = useState(null);
  const [name, setName] = useState('');
  const [pasted, setPasted] = useState('');
  const [metres, setMetres] = useState(200);
  const [open, setOpen] = useState(false);
  // A to-do that is still being saved has no real id yet.
  const ready = Number(todoId) > 0;

  useEffect(() => {
    let live = true;
    setPlace(null); setOpen(false); setName(''); setPasted('');
    if (!ready) return undefined;
    api.get(`/todos/${todoId}/place`, { __skipOops: true })
      .then((r) => { if (live) setPlace(r.data.place); })
      .catch(() => {});
    return () => { live = false; };
  }, [todoId, ready]);

  const save = async (spot, setHere) => {
    const r = await api.put(`/todos/${todoId}/place`, { ...spot, radius: metres, label: name, set_here: setHere });
    setPlace(r.data.place);
    setOpen(false);
    emit('places:changed');
    showToast({ message: inAndroidApp() ? 'Saved. Allow location on the next screen' : 'Saved. Rings while TaskHub is open', icon: 'location-outline' });
    sendPlaceToPhone(r.data.place, title);
  };

  const here = async () => {
    try {
      await save(await currentSpot(), true);
    } catch (e) {
      if (!e.response) showToast({ message: e.message, icon: 'alert-circle' });
    }
  };

  const fromText = async () => {
    const spot = parseSpot(pasted);
    if (!spot) return showToast({ message: 'Paste it like 17.4300, 78.4000', icon: 'alert-circle' });
    return save(spot, false);
  };

  const remove = async () => {
    await api.delete(`/todos/${todoId}/place`);
    setPlace(null);
    emit('places:changed');
    removePlaceFromPhone(todoId);
  };

  if (!ready) return <Text style={styles.hint}>Available once the task is saved</Text>;

  if (place && !open) {
    return (
      <View style={styles.row}>
        <Text style={styles.value}>
          {`${place.label || 'Saved place'} · within ${place.radius_m} m${place.fired_at ? ' · reminded' : ''}`}
        </Text>
        <Chip small icon="create-outline" label="Change" onPress={() => { setName(place.label || ''); setMetres(place.radius_m); setOpen(true); }} />
        <Chip small icon="close" label="Remove" onPress={remove} />
      </View>
    );
  }

  if (!open) {
    return (
      <View style={styles.row}>
        <Chip small icon="location-outline" label="Remind me at a place" onPress={() => setOpen(true)} />
      </View>
    );
  }

  return (
    <View style={{ gap: spacing.sm }}>
      <TextInput value={name} onChangeText={setName} placeholder="Name of the place (Bank, Site 2)" placeholderTextColor={colors.gray[400]} style={styles.input} maxLength={60} />
      <View style={styles.row}>
        {RADII.map((m) => <Chip key={m} small label={`${m} m`} active={metres === m} onPress={() => setMetres(m)} />)}
      </View>
      <View style={styles.row}>
        <Chip small icon="locate-outline" label="Use where I am now" onPress={here} />
        <Chip small label="Cancel" onPress={() => setOpen(false)} />
      </View>
      <TextInput value={pasted} onChangeText={setPasted} onSubmitEditing={fromText} placeholder="Or paste from Google Maps: 17.4300, 78.4000" placeholderTextColor={colors.gray[400]} style={styles.input} />
      {!!pasted && (
        <View style={styles.row}><Chip small icon="checkmark" label="Use this place" onPress={fromText} /></View>
      )}
    </View>
  );
}

const createStyles = (colors) => StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  value: { fontSize: fontSize.sm, color: colors.gray[800] },
  hint: { fontSize: fontSize.sm, color: colors.gray[400] },
  input: { borderWidth: 1, borderColor: colors.gray[200], borderRadius: radius.md, paddingHorizontal: spacing.sm, paddingVertical: 6, fontSize: fontSize.sm, color: colors.gray[800] },
});
