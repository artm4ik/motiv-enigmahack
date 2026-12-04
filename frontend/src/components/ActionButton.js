import { Pressable, StyleSheet, Text } from 'react-native';

export default function ActionButton({ label, onPress, disabled = false, secondary = false, selected = false }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        secondary && !selected && styles.secondary,
        (disabled || pressed) && styles.dimmed,
      ]}
    >
      <Text style={[styles.label, secondary && !selected && styles.secondaryLabel]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 44, paddingHorizontal: 13, paddingVertical: 9, justifyContent: 'center', borderRadius: 10, backgroundColor: '#893407' },
  secondary: { backgroundColor: '#F6EDE6' },
  dimmed: { opacity: 0.55 },
  label: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  secondaryLabel: { color: '#742E12' },
});
