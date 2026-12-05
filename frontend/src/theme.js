import { StyleSheet } from 'react-native';

export const color = {
  ink: '#FCF9F6', muted: '#BEB8B4', orange: '#FF903F', peach: '#3B2A22',
  paper: '#222122', base: '#171617', line: '#383638', dark: '#32231E',
  onAccent: '#26160B', canvas: '#100F10', green: '#A7E6B9', greenSurface: '#25362C',
};

export const ui = StyleSheet.create({
  content: { padding: 18, paddingBottom: 24, gap: 14 },
  title: { color: color.ink, fontSize: 32, fontWeight: '800', letterSpacing: -1 },
  heading: { color: color.ink, fontSize: 18, fontWeight: '800' },
  body: { color: color.ink, fontSize: 16, lineHeight: 23 },
  muted: { color: color.muted, fontSize: 14, lineHeight: 20 },
  card: { gap: 12, padding: 16, borderRadius: 22, backgroundColor: color.paper, borderColor: color.line, borderWidth: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  pressed: { opacity: 0.66 },
  error: { color: '#FFAA9B', fontSize: 15 },
});
