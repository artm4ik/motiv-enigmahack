import { StyleSheet, Text } from 'react-native';
import FeedbackPressable from './FeedbackPressable';
import { color } from '../theme';

export default function ActionButton({ label, onPress, disabled = false, secondary = false, selected = false, expanded }) {
  return (
    <FeedbackPressable
      accessibilityRole="button"
      accessibilityState={{ disabled, selected, expanded }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        secondary && !selected && styles.secondary,
        disabled && styles.disabled,
      ]}
    >
      <Text style={[styles.label, secondary && !selected && styles.secondaryLabel]}>{label}</Text>
    </FeedbackPressable>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 48, minWidth: 44, paddingHorizontal: 13, paddingVertical: 9, justifyContent: 'center', borderRadius: 13, backgroundColor: color.orange },
  secondary: { backgroundColor: color.peach },
  disabled: { opacity: 0.55 },
  label: { color: color.onAccent, fontSize: 14, fontWeight: '700', textAlign: 'center' },
  secondaryLabel: { color: color.orange },
});
