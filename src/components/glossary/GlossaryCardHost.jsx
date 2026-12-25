import { useEffect, useState } from 'react';
import { View, Text } from 'react-native';
import { useColors } from '../../context/ThemeContext';
import { spacing } from '../../theme/theme';
import { on } from '../../utils/events';
import Modal from '../Modal';

/** The card for one short form: its full form and one or two plain lines. A bottom sheet on a phone, a small window on a computer. */
export default function GlossaryCardHost() {
  const colors = useColors();
  const [term, setTerm] = useState(null);
  const [open, setOpen] = useState(false);
  useEffect(() => on('glossary:open', (t) => { setTerm(t); setOpen(true); }), []);
  return (
    <Modal open={open} onClose={() => setOpen(false)} title={term?.abbr || ''} width={400}>
      <View style={{ padding: spacing.md, gap: spacing.sm }}>
        <Text style={{ fontSize: 16, fontWeight: '800', color: colors.gray[900] }}>{term?.full_form}</Text>
        {!!term?.meaning && <Text style={{ fontSize: 14, lineHeight: 20, color: colors.gray[700] }}>{term.meaning}</Text>}
        {!!term?.aliases?.length && <Text style={{ fontSize: 12, color: colors.gray[500] }}>Also written: {term.aliases.join(', ')}</Text>}
      </View>
    </Modal>
  );
}
