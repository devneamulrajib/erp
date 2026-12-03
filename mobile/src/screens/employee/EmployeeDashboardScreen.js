// Port of PortalEmployeeDashboard.jsx
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  CalendarCheck, CalendarX, CalendarDays, Banknote, ListChecks, ArrowRight, ChevronLeft, ChevronRight, Check, Clock, Download,
  IdCard, UtensilsCrossed, PackageOpen, NotebookPen, Camera, BellRing,
} from 'lucide-react-native';
import { getEmployeeProfile, getAttendanceSummary, getSalaryMonths, downloadPayslip, uploadEmployeePhoto } from '../../portal/api/portalEmployee';
import { useAuth } from '../../context/AuthContext';
import { useTaskCounts } from '../../context/TaskCountsContext';
import CheckInCard from '../../components/CheckInCard';
import TaskTimerCard from '../../components/TaskTimerCard';
import SalaryCard from '../../components/SalaryCard';
import LunchCard from '../../components/LunchCard';
import IdCardSheet from '../../components/IdCardSheet';
import { Button, Card, ErrorBox, H1, H2, Loading, Row, Screen, Stat, Sub, T, useAsync } from '../../components/ui';
import { colors, radius } from '../../theme';
import { MONTH_SHORT, MONTHS, fmtDate, errMsg, initials } from '../../utils/format';
import { resolveFileUrl } from '../../config';
import { pickPhoto, assetToFile } from '../../utils/photoPicker';

function SalaryTracker({ joiningDate }) {
  const [year, setYear] = useState(null);
  const [selected, setSelected] = useState(null);
  const [downloading, setDownloading] = useState(false);
  const { data } = useAsync(() => getSalaryMonths(year || undefined), [year]);
  const joinY = joiningDate ? Number(String(joiningDate).slice(0, 4)) : null;
  const joinM = joiningDate ? Number(String(joiningDate).slice(5, 7)) : null;

  const tileState = (m) => {
    if (!data) return 'none';
    if (joinY && data.year * 12 + m.month < joinY * 12 + joinM) return 'na';
    if (m.status === 'Paid') return 'paid';
    if (m.status === 'Draft') return 'processing';
    const isFuture = data.year > data.currentYear || (data.year === data.currentYear && m.month > data.currentMonth);
    if (isFuture) return 'upcoming';
    if (data.year === data.currentYear && m.month === data.currentMonth) return 'due';
    return 'none';
  };
  const months = data?.months || Array.from({ length: 12 }, (_, i) => ({ month: i + 1 }));
  const received = data?.receivedInYear || [];
  // A month's salary can be paid in a later month (e.g. Oct salary on 5 Nov): show where it was received.
  const lateLabel = (m) => (m.paidLate && m.paidInMonth ? `Paid ${MONTH_SHORT[m.paidInMonth - 1]}${m.paidInYear && m.paidInYear !== data.year ? ` '${String(m.paidInYear).slice(2)}` : ''}` : '');
  const selectedMonth = data?.months?.find((m) => m.month === selected);
  const TILE = {
    paid: [colors.emeraldSoft, colors.emerald], processing: [colors.amberSoft, colors.amber], due: [colors.skySoft, colors.sky],
    upcoming: [colors.white, colors.faint], na: [colors.bg, '#cbd5e1'], none: [colors.white, colors.muted],
  };

  async function handleDownload() {
    if (!selectedMonth?.slipId) return;
    setDownloading(true);
    try { await downloadPayslip(selectedMonth.slipId, `Payslip-${data.year}-${String(selectedMonth.month).padStart(2, '0')}.pdf`); }
    catch (err) { Alert.alert('Download failed', errMsg(err, 'Could not download payslip')); }
    finally { setDownloading(false); }
  }

  return (
    <Card style={{ marginBottom: 14 }}>
      <Row between>
        <H2>Salary tracker</H2>
        <Row gap={4}>
          <Pressable hitSlop={8} onPress={() => { setSelected(null); setYear((y) => (y || data?.year) - 1); }} disabled={!data || (joinY && data.year <= joinY)}><ChevronLeft size={18} color={colors.text2} /></Pressable>
          <T bold>{data?.year || '…'}</T>
          <Pressable hitSlop={8} onPress={() => { setSelected(null); setYear((y) => (y || data?.year) + 1); }} disabled={!data || data.year >= data.currentYear}><ChevronRight size={18} color={colors.text2} /></Pressable>
        </Row>
      </Row>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
        {months.map((m) => {
          const state = tileState(m);
          const [bg, fg] = TILE[state];
          const isSel = selected === m.month;
          return (
            <Pressable key={m.month} disabled={state !== 'paid'} onPress={() => setSelected(isSel ? null : m.month)}
              style={{ width: '22%', flexGrow: 1, paddingVertical: 10, borderRadius: radius.sm, backgroundColor: bg, borderWidth: isSel ? 2 : 1, borderColor: isSel ? colors.emerald : colors.border, alignItems: 'center' }}>
              <Row gap={3}>
                <Text style={{ color: fg, fontWeight: '700', fontSize: 12 }}>{MONTH_SHORT[m.month - 1]}</Text>
                {state === 'paid' && <Check size={12} color={fg} />}
                {state === 'processing' && <Clock size={12} color={fg} />}
              </Row>
              <Text style={{ color: fg, fontSize: 9, fontWeight: '700', marginTop: 2, textTransform: 'uppercase' }}>
                {state === 'paid' ? lateLabel(m) || 'Paid' : state === 'processing' ? 'Processing' : state === 'due' ? 'Due' : ' '}
              </Text>
              {(m.receivedHere || []).length > 0 ? (
                <View style={{ position: 'absolute', top: 5, right: 5, width: 7, height: 7, borderRadius: 4, backgroundColor: colors.forest }} />
              ) : null}
            </Pressable>
          );
        })}
      </View>
      {received.length > 0 && (
        <View style={{ marginTop: 12, backgroundColor: colors.bg, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 8 }}>
          <Text style={{ fontSize: 10, fontWeight: '700', color: colors.faint, letterSpacing: 0.5, marginBottom: 2 }}>RECEIVED IN {data.year}</Text>
          {received.map((r) => (
            <Row key={`${r.salaryYear}-${r.salaryMonth}`} between style={{ paddingVertical: 5 }}>
              <T small bold>{MONTHS[r.salaryMonth - 1]} {r.salaryYear} salary</T>
              <Sub style={{ fontSize: 12 }}>paid {fmtDate(r.paidDate)}</Sub>
            </Row>
          ))}
        </View>
      )}
      {selectedMonth && (
        <Row between style={{ marginTop: 12, backgroundColor: colors.emeraldSoft, padding: 12, borderRadius: radius.md }}>
          <View style={{ flex: 1 }}>
            <T bold>{MONTHS[selectedMonth.month - 1]} {data.year}</T>
            {selectedMonth.paidDate ? <Sub>Paid {fmtDate(selectedMonth.paidDate)}{selectedMonth.paidLate ? ' (in a later month)' : ''}</Sub> : null}
          </View>
          <Button small variant="success" title="Payslip" icon={<Download size={14} color="#fff" />} loading={downloading} onPress={handleDownload} />
        </Row>
      )}
    </Card>
  );
}

function QuickTile({ icon, label, tint, onPress }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [{ flex: 1, alignItems: 'center', paddingVertical: 12, backgroundColor: colors.white, borderRadius: 16, borderWidth: 1, borderColor: colors.border }, pressed && { opacity: 0.8 }]}>
      <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: tint, alignItems: 'center', justifyContent: 'center' }}>{icon}</View>
      <Text style={{ marginTop: 6, fontSize: 11, fontWeight: '600', color: colors.text2 }}>{label}</Text>
    </Pressable>
  );
}

export default function EmployeeDashboardScreen({ navigation }) {
  const { session } = useAuth();
  const user = session?.user;
  const { data, setData, loading, error, refreshing, refresh, reload } = useAsync(async () => {
    const [profile, attendance] = await Promise.all([getEmployeeProfile(), getAttendanceSummary({ view: 'month' })]);
    return { profile, attendance };
  });
  const [attendance, setAttendance] = useState(null);
  const [idOpen, setIdOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const { fresh, freshTasks, reload: reloadCounts } = useTaskCounts();
  const loadAttendance = useCallback(() => { getAttendanceSummary({ view: 'month' }).then(setAttendance).catch(() => {}); }, []);
  useFocusEffect(useCallback(() => { loadAttendance(); reloadCounts(); }, [loadAttendance, reloadCounts]));

  // Same profile photo upload as the web portal, from the camera or the gallery.
  async function changePhoto() {
    const asset = await pickPhoto('Change profile photo', { allowsEditing: true, aspect: [1, 1] });
    if (!asset) return;
    const file = assetToFile(asset);
    setUploading(true);
    try {
      const r = await uploadEmployeePhoto(file.uri, file.name, file.type);
      setPhotoFailed(false);
      setData((d) => (d ? { ...d, profile: { ...d.profile, photo: r.photo } } : d));
    } catch (err) {
      Alert.alert('Upload failed', errMsg(err, 'Could not upload photo'));
    } finally {
      setUploading(false);
    }
  }

  if (loading) return <Loading />;
  const profile = data?.profile || {};
  const att = attendance || data?.attendance;
  const firstName = (user?.name || profile.name || '').split(' ')[0] || 'there';
  const photo = resolveFileUrl(profile.photo);

  return (
    <Screen refreshing={refreshing} onRefresh={() => { refresh(); loadAttendance(); reloadCounts(); }}>
      <ErrorBox message={error} onRetry={reload} />
      <Row between style={{ marginBottom: 16, alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <Sub>{new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</Sub>
          <H1>Hi, {firstName}</H1>
          <Sub>{[profile.designation, profile.department].filter(Boolean).join(' · ') || 'Employee portal'}</Sub>
        </View>
        <Pressable onPress={changePhoto} disabled={uploading} accessibilityLabel="Change profile photo">
          <View style={{ width: 56, height: 56, borderRadius: 18, overflow: 'hidden', backgroundColor: colors.forest, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: colors.white }}>
            {photo && !photoFailed
              ? <Image source={{ uri: photo }} onError={() => setPhotoFailed(true)} style={{ width: '100%', height: '100%' }} />
              : <Text style={{ color: colors.lime, fontWeight: '800', fontSize: 18 }}>{initials(profile.name || user?.name)}</Text>}
            {uploading ? <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.4)', alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color="#fff" /></View> : null}
          </View>
          <View style={{ position: 'absolute', right: -4, bottom: -4, width: 24, height: 24, borderRadius: 12, backgroundColor: colors.lime, borderWidth: 2, borderColor: colors.white, alignItems: 'center', justifyContent: 'center' }}>
            <Camera size={12} color={colors.forest} />
          </View>
        </Pressable>
      </Row>

      {fresh > 0 ? (
        <Pressable
          onPress={() => (freshTasks.length === 1 ? navigation.navigate('TaskDetail', { id: freshTasks[0].id }) : navigation.navigate('Tasks'))}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.forest, borderRadius: 16, padding: 14, marginBottom: 14 }}
        >
          <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' }}><BellRing size={17} color={colors.forest} /></View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 14 }}>{fresh === 1 ? 'New task assigned' : `${fresh} new tasks assigned`}</Text>
            <Text numberOfLines={1} style={{ color: 'rgba(255,255,255,0.7)', fontSize: 12 }}>{freshTasks.map((t) => t.title).join(' · ')}</Text>
          </View>
          <ArrowRight size={16} color={colors.lime} />
        </Pressable>
      ) : null}

      <CheckInCard onChange={loadAttendance} />

      <Row gap={8} style={{ marginBottom: 14 }}>
        <QuickTile label="ID Card" tint={colors.amberSoft} icon={<IdCard size={18} color={colors.amber} />} onPress={() => setIdOpen(true)} />
        <QuickTile label="Lunch" tint={colors.lime} icon={<UtensilsCrossed size={18} color={colors.forest} />} onPress={() => navigation.navigate('Lunch')} />
        <QuickTile label="Supplies" tint={colors.forestSoft} icon={<PackageOpen size={18} color={colors.forest} />} onPress={() => navigation.navigate('Supplies')} />
        <QuickTile label="Work Log" tint={colors.skySoft} icon={<NotebookPen size={18} color={colors.sky} />} onPress={() => navigation.navigate('WorkLog')} />
      </Row>

      <LunchCard onOpen={() => navigation.navigate('Lunch')} />
      <TaskTimerCard />
      <SalaryCard />
      <SalaryTracker joiningDate={profile.joiningDate} />

      <H2 style={{ marginBottom: 8 }}>This month</H2>
      <Row gap={10} style={{ marginBottom: 14 }}>
        <Stat label="Present" value={att?.counts?.present || 0} icon={<CalendarCheck size={14} color={colors.emerald} />} tone={[colors.emerald, colors.emeraldSoft]} />
        <Stat label="Absent" value={att?.counts?.absent || 0} icon={<CalendarX size={14} color={colors.red} />} tone={[colors.red, colors.redSoft]} />
        <Stat label="Leave" value={att?.counts?.leave || 0} icon={<CalendarDays size={14} color={colors.amber} />} tone={[colors.amber, colors.amberSoft]} />
      </Row>

      <Row gap={10} style={{ marginBottom: 10 }}>
        <Card style={{ flex: 1 }} onPress={() => navigation.navigate('Leave')}>
          <CalendarDays size={18} color={colors.text} />
          <Row between style={{ marginTop: 8 }}><T bold>Request Day Off</T><ArrowRight size={14} color={colors.muted} /></Row>
        </Card>
        <Card style={{ flex: 1 }} onPress={() => navigation.navigate('Advance')}>
          <Banknote size={18} color={colors.text} />
          <Row between style={{ marginTop: 8 }}><T bold>Request Advance</T><ArrowRight size={14} color={colors.muted} /></Row>
        </Card>
      </Row>
      <Card onPress={() => navigation.navigate('MyRequestsPage')}>
        <Row between><Row><ListChecks size={18} color={colors.forest} /><T bold>My Requests</T></Row><ArrowRight size={14} color={colors.muted} /></Row>
      </Card>

      <IdCardSheet visible={idOpen} profile={data?.profile} onClose={() => setIdOpen(false)} />
    </Screen>
  );
}
