import { StyleSheet } from 'react-native';
import { Text, useAccess } from '../accessibility';
import FeedbackPressable from './FeedbackPressable';
import { color } from '../theme';

export default function ActionButton({ label, onPress, disabled = false, secondary = false, selected = false, expanded }) {
  const {settings}=useAccess();
  return (
    <FeedbackPressable
      accessibilityRole="button"
      accessibilityState={{ disabled, selected, expanded }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        secondary && !selected && styles.secondary,
        settings.largeTargets&&{minHeight:64,minWidth:64,paddingHorizontal:18},
        settings.contrast&&{backgroundColor:'#000000',borderColor:'#FFFFFF',borderWidth:2},
        disabled && styles.disabled,
      ]}
    >
      <Text style={[styles.label, secondary && !selected && styles.secondaryLabel,settings.contrast&&{color:'#FFFFFF'}]}>{label}</Text>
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
