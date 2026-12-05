import { Platform, Pressable } from 'react-native';
import { ui } from '../theme';

const pressTiming = Platform.OS === 'web' ? { delayPressIn: 0 } : {};

export default function FeedbackPressable({ style, ...props }) {
  return (
    <Pressable {...pressTiming} {...props}
      style={({ pressed }) => [style, pressed && ui.pressed]} />
  );
}
