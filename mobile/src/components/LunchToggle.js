// "Eating / Not eating" switch (port of web LunchToggle.jsx).
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Check, X } from 'lucide-react-native';
import { colors } from '../theme';

export default function LunchToggle({ attending, disabled, busy, onChange }) {
  const seg = (active) => ({
    flex: 1, height: 40, borderRadius: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: active ? (attending ? colors.forest : colors.white) : 'transparent',
    borderWidth: active && !attending ? 1 : 0, borderColor: colors.border,
  });
  return (
    <View style={{ flexDirection: 'row', gap: 4, padding: 4, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: '#fafaf9', opacity: disabled ? 0.6 : 1 }}>
      <Pressable disabled={disabled || busy} onPress={() => !attending && onChange(true)} style={seg(attending)}>
        {busy && !attending ? <ActivityIndicator size="small" color={colors.muted} /> : <Check size={15} color={attending ? '#fff' : colors.muted} />}
        <Text style={{ fontWeight: '700', fontSize: 13, color: attending ? '#fff' : colors.muted }}>Eating</Text>
      </Pressable>
      <Pressable disabled={disabled || busy} onPress={() => attending && onChange(false)} style={seg(!attending)}>
        {busy && attending ? <ActivityIndicator size="small" color={colors.muted} /> : <X size={15} color={!attending ? colors.red : colors.muted} />}
        <Text style={{ fontWeight: '700', fontSize: 13, color: !attending ? colors.red : colors.muted }}>Not eating</Text>
      </Pressable>
    </View>
  );
}
