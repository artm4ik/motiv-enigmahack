import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet } from 'react-native';

export default function PageTransition({ page, children, forceReduceMotion=false }) {
  const [reduceMotion, setReduceMotion] = useState(true);
  const opacity = useRef(new Animated.Value(1)).current;
  const previousPage = useRef(page);

  useEffect(() => {
    if (Platform.OS === 'web' && typeof globalThis.window?.matchMedia === 'function') {
      const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
      const update = () => setReduceMotion(preference.matches);
      update();
      preference.addEventListener('change', update);
      return () => preference.removeEventListener('change', update);
    }

    let active = true;
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (active) setReduceMotion(value);
    }).catch(() => {});
    return () => {
      active = false;
      subscription?.remove();
    };
  }, []);

  useLayoutEffect(() => {
    const changed = previousPage.current !== page;
    previousPage.current = page;
    if (forceReduceMotion || reduceMotion || !changed) {
      opacity.setValue(1);
      return;
    }

    opacity.setValue(0.7);
    const transition = Animated.timing(opacity, {
      toValue: 1,
      duration: 145,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    });
    transition.start();
    return () => transition.stop();
  }, [page, opacity, reduceMotion, forceReduceMotion]);

  return <Animated.View testID="page-transition" style={[styles.page, { opacity }]}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  page: { flex: 1, minHeight: 0 },
});
