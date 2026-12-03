// Dashboard ID card popup (no page change): flip card + download as Image (PNG) or PDF.
// Mirrors client/src/portal/components/IdCardModal.jsx + EmployeeIdCard.jsx.
import { useRef, useState } from 'react';
import { Alert, Image, Modal, Pressable, Text, View } from 'react-native';
import { FileText, ImageDown, RotateCw, X } from 'lucide-react-native';
import { captureRef } from 'react-native-view-shot';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Button } from './ui';
import { colors } from '../theme';
import { resolveFileUrl } from '../config';
import { fmtDate, initials as toInitials } from '../utils/format';

const LOGO = require('../../assets/trikon-logo.png');
const CARD_W = 260;
const CARD_H = Math.round((CARD_W * 86) / 54);

function LogoTile({ size }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.24, backgroundColor: '#fff', padding: size * 0.12, elevation: 2 }}>
      <Image source={LOGO} style={{ width: '100%', height: '100%' }} resizeMode="contain" />
    </View>
  );
}

function Front({ profile }) {
  const [failed, setFailed] = useState(false);
  const photo = resolveFileUrl(profile.photo);
  const firstName = (profile.name || '').trim().split(/\s+/)[0] || '—';
  return (
    <View style={[face, { backgroundColor: colors.forest }]}>
      {photo && !failed ? (
        <Image source={{ uri: photo }} onError={() => setFailed(true)} style={{ position: 'absolute', width: '100%', height: '100%' }} resizeMode="cover" />
      ) : (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 64, fontWeight: '800', color: 'rgba(255,255,255,0.9)' }}>{toInitials(profile.name)}</Text>
        </View>
      )}
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '38%', backgroundColor: 'rgba(0,0,0,0.55)' }} />
      <View style={{ position: 'absolute', left: 14, top: 14 }}><LogoTile size={38} /></View>
      <View style={{ position: 'absolute', right: 14, bottom: 16 }}><LogoTile size={34} /></View>
      <View style={{ position: 'absolute', left: 18, right: 60, bottom: 18 }}>
        <Text numberOfLines={1} style={{ color: '#fff', fontSize: 24, fontWeight: '800', letterSpacing: 0.5 }}>{firstName.toUpperCase()}</Text>
        <Text numberOfLines={1} style={{ color: 'rgba(255,255,255,0.82)', fontSize: 12, fontWeight: '500', marginTop: 2 }}>{profile.designation || 'Employee'}</Text>
      </View>
    </View>
  );
}

function BackRow({ label, value, last }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 9, borderBottomWidth: last ? 0 : 1, borderBottomColor: colors.borderLight }}>
      <Text style={{ fontSize: 9, fontWeight: '700', letterSpacing: 0.5, color: colors.faint }}>{label}</Text>
      <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: '600', color: colors.text, maxWidth: '60%', textAlign: 'right' }}>{value || '—'}</Text>
    </View>
  );
}

function Back({ profile }) {
  return (
    <View style={[face, { backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.forest, paddingHorizontal: 16, paddingVertical: 14 }}>
        <LogoTile size={38} />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={{ color: '#fff', fontWeight: '700', fontSize: 14 }}>{profile.name || '—'}</Text>
          <Text numberOfLines={1} style={{ color: 'rgba(255,255,255,0.7)', fontSize: 11 }}>
            {profile.designation || 'Employee'}{profile.department ? ` · ${profile.department}` : ''}
          </Text>
        </View>
      </View>
      <View style={{ flex: 1, paddingHorizontal: 16, paddingTop: 6 }}>
        <BackRow label="EMPLOYEE ID" value={profile.code} />
        <BackRow label="JOINING DATE" value={profile.joiningDate ? fmtDate(profile.joiningDate) : '—'} />
        <BackRow label="VALID THROUGH" value="No expiry" />
        <BackRow label="MOBILE" value={profile.phone} />
        <BackRow label="BLOOD GROUP" value={profile.bloodGroup} last />
      </View>
      <Text style={{ textAlign: 'center', fontSize: 9, fontWeight: '700', letterSpacing: 2, color: '#cbd5e1', marginBottom: 12 }}>TRIKON · VIRTUAL ID</Text>
      <View style={{ height: 6, backgroundColor: colors.lime }} />
    </View>
  );
}

const fileBase = (p) => `ID-Card-${String(p.code || p.name || 'employee').replace(/[^\w-]+/g, '_')}`;

export default function IdCardSheet({ visible, profile, onClose }) {
  const [side, setSide] = useState('front');
  const [busy, setBusy] = useState('');
  const frontRef = useRef(null);
  const backRef = useRef(null);
  const pairRef = useRef(null);

  async function shareFile(uri, mimeType, title) {
    if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType, dialogTitle: title, UTI: mimeType === 'application/pdf' ? 'com.adobe.pdf' : 'public.png' });
    else Alert.alert('Saved', uri);
  }

  async function downloadImage() {
    setBusy('png');
    try {
      const uri = await captureRef(pairRef, { format: 'png', quality: 1, result: 'tmpfile', fileName: fileBase(profile) });
      await shareFile(uri, 'image/png', `${fileBase(profile)}.png`);
    } catch {
      Alert.alert('Download failed', 'Could not create the ID card image. Please try again.');
    } finally {
      setBusy('');
    }
  }

  async function downloadPdf() {
    setBusy('pdf');
    try {
      const [front, back] = await Promise.all([
        captureRef(frontRef, { format: 'png', quality: 1, result: 'base64' }),
        captureRef(backRef, { format: 'png', quality: 1, result: 'base64' }),
      ]);
      // Card size: 54 x 86 mm = 153 x 244 pt. Page 1 front, page 2 back.
      const page = (b64) => `<div class="p"><img src="data:image/png;base64,${b64}" /></div>`;
      const html = `<html><head><style>@page{size:54mm 86mm;margin:0}body{margin:0}.p{width:54mm;height:86mm;page-break-after:always;overflow:hidden}.p:last-child{page-break-after:auto}img{width:54mm;height:86mm;display:block}</style></head><body>${page(front)}${page(back)}</body></html>`;
      const { uri } = await Print.printToFileAsync({ html, width: 153, height: 244 });
      await shareFile(uri, 'application/pdf', `${fileBase(profile)}.pdf`);
    } catch {
      Alert.alert('Download failed', 'Could not create the ID card PDF. Please try again.');
    } finally {
      setBusy('');
    }
  }

  if (!profile) return null;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(15,23,42,0.5)' }} onPress={onClose} />
      <View style={{ backgroundColor: colors.cream, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 34 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <View>
            <Text style={{ fontSize: 17, fontWeight: '700', color: colors.text }}>My ID card</Text>
            <Text style={{ fontSize: 12, color: colors.muted }}>Tap the card to see the {side === 'front' ? 'back' : 'front'}</Text>
          </View>
          <Pressable onPress={onClose} hitSlop={12} style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
            <X size={18} color={colors.muted} />
          </Pressable>
        </View>

        <Pressable onPress={() => setSide((s) => (s === 'front' ? 'back' : 'front'))} style={{ alignItems: 'center' }}>
          {side === 'front' ? <Front profile={profile} /> : <Back profile={profile} />}
        </Pressable>
        <Pressable onPress={() => setSide((s) => (s === 'front' ? 'back' : 'front'))} style={{ alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 99, backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border }}>
          <RotateCw size={13} color={colors.text2} />
          <Text style={{ fontSize: 12, fontWeight: '600', color: colors.text2 }}>{side === 'front' ? 'Flip card' : 'Show front'}</Text>
        </Pressable>

        <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
          <Button style={{ flex: 1 }} variant="outline" title="Image" loading={busy === 'png'} disabled={!!busy} icon={<ImageDown size={16} color={colors.text2} />} onPress={downloadImage} />
          <Button style={{ flex: 1, backgroundColor: colors.forest, borderColor: colors.forest }} title="PDF" loading={busy === 'pdf'} disabled={!!busy} icon={<FileText size={16} color="#fff" />} onPress={downloadPdf} />
        </View>

        {/* Off-screen copies used only for the downloads (front + back side by side, and each face alone). */}
        <View style={{ position: 'absolute', left: -5000, top: 0 }} pointerEvents="none">
          <View ref={pairRef} collapsable={false} style={{ flexDirection: 'row', gap: 16, padding: 16, backgroundColor: colors.cream }}>
            <View ref={frontRef} collapsable={false}><Front profile={profile} /></View>
            <View ref={backRef} collapsable={false}><Back profile={profile} /></View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const face = { width: CARD_W, height: CARD_H, borderRadius: 20, overflow: 'hidden' };
