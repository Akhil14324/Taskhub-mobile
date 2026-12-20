import { useMemo } from 'react';
import { Text, Platform } from 'react-native';
import { useColors } from '../../context/ThemeContext';
import { useGlossary } from '../../context/GlossaryContext';
import { splitTerms, nameMilestones } from '../../utils/glossary';
import { emit } from '../../utils/events';

/** Open the short-form card (GlossaryCardHost) for a term. */
export const openGlossary = (term) => emit('glossary:open', term);

const tip = (t) => `${t.full_form}${t.meaning ? `: ${t.meaning}` : ''}`;
const hover = (term) => (el) => { if (Platform.OS === 'web' && el && el.setAttribute) el.setAttribute('title', tip(term)); };

/**
 * Text that explains its own short forms. Every short form found (PESO, FS, wd, C12.07 ...) gets a dotted underline: hover on
 * a computer shows the full form, a tap or click opens the card with the plain meaning (a sheet on a phone). `badges` adds a
 * small "?" after each one, for chips, buttons and codes where an underline would not show. Pass the same `style` you would
 * give a Text; extra props (numberOfLines ...) go to the outer Text.
 */
export default function AbbrText({ children, style, badges = false, ...rest }) {
  const colors = useColors();
  const { matcher } = useGlossary();
  // M1 to M6 never reach a person as codes: they read as the milestone's name ("Plan starts", "Hospital opens").
  const raw = typeof children === 'string' ? children : Array.isArray(children) ? children.join('') : String(children ?? '');
  const text = nameMilestones(raw);
  const parts = useMemo(() => splitTerms(text, matcher), [text, matcher]);
  if (parts.length === 1 && !parts[0].term) return <Text style={style} {...rest}>{text}</Text>;
  return (
    <Text style={style} {...rest}>
      {parts.map((p, i) => (p.term ? (
        <Text key={i}>
          <Text ref={hover(p.term)} onPress={(e) => { e?.stopPropagation?.(); openGlossary(p.term); }} accessibilityRole="button" accessibilityLabel={`${p.text}: ${tip(p.term)}`}
            style={{ textDecorationLine: 'underline', textDecorationStyle: 'dotted', textDecorationColor: colors.gray[400] }}>{p.text}</Text>
          {badges && <Text onPress={(e) => { e?.stopPropagation?.(); openGlossary(p.term); }} accessibilityLabel={`What is ${p.text}`} style={{ fontSize: 10, fontWeight: '800', color: colors.gray[500] }}> ?</Text>}
        </Text>
      ) : <Text key={i}>{p.text}</Text>))}
    </Text>
  );
}
