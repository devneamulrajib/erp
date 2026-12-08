// Admin app design kit: light, colourful, orderly.
// Cream page, white cards, one soft tint per meaning, icon-led rows, every row
// opens a detail sheet. Shared by Live, Approvals, Reports and Notifications.
import { createContext, useContext } from 'react';
import {
  KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View,
} from 'react-native';
import {
  Banknote, Receipt, ArrowUpRight, ArrowDownLeft, BookOpen, Repeat, ChartPie, ShoppingBag, CalendarDays,
  UserCheck, HandCoins, UtensilsCrossed, FileText, ChevronRight, X,
} from 'lucide-react-native';
import { colors } from '../../theme';

/* ------------------------------ tokens ------------------------------ */
export const K = {
  page: '#f6f5f0',
  card: '#ffffff',
  line: '#ecebe5',
  ink: '#14201c',
  ink2: '#3f4b47',
  muted: '#7b8580',
  faint: '#b3b9b5',
  forest: colors.forest,
  lime: '#d9f99d',
  r: 18,
  gap: 12,
  pad: 16,
};

// [icon colour, soft background]
export const TINT = {
  forest: ['#0f3d33', '#e3eee8'],
  emerald: ['#059669', '#e3f6ec'],
  teal: ['#0d9488', '#e0f4f1'],
  sky: ['#0284c7', '#e3f2fb'],
  amber: ['#d97706', '#fdf1dc'],
  orange: ['#ea580c', '#fdebdf'],
  rose: ['#e11d48', '#fde8ec'],
  slate: ['#475569', '#eef0f2'],
};

export const STATUS = {
  Working: 'teal', Present: 'emerald', Absent: 'rose', Leave: 'sky', Off: 'slate', Holiday: 'slate',
  approved: 'emerald', pending: 'amber', rejected: 'rose', Late: 'amber',
};

const AVATAR_TINTS = ['emerald', 'sky', 'amber', 'teal', 'orange', 'rose'];
export const tintFor = (name) => TINT[AVATAR_TINTS[[...String(name || '?')].reduce((s, c) => s + c.charCodeAt(0), 0) % AVATAR_TINTS.length]];

// Approval request types -> icon + tint.
const TYPE_LOOK = {
  FundRequisition: [Banknote, 'emerald'],
  OfficeExpense: [Receipt, 'orange'],
  Expense: [Receipt, 'orange'],
  PaymentVoucher: [ArrowUpRight, 'rose'],
  ReceiptVoucher: [ArrowDownLeft, 'emerald'],
  JournalVoucher: [BookOpen, 'sky'],
  ContraVoucher: [Repeat, 'sky'],
  MonthlyBudget: [ChartPie, 'teal'],
  Sale: [ShoppingBag, 'emerald'],
  LeaveRequest: [CalendarDays, 'sky'],
  AttendanceCorrection: [UserCheck, 'teal'],
  EmployeeAdvance: [HandCoins, 'amber'],
  LunchCredit: [UtensilsCrossed, 'amber'],
};
export const typeLook = (t) => {
  const [Icon, tint] = TYPE_LOOK[t] || [FileText, 'slate'];
  return { Icon, tint: TINT[tint] };
};

/* ------------------------------ formatting ------------------------------ */
const TZ = 'Asia/Dhaka';
export const todayDhaka = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ });
export const shiftDay = (d, n) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const clock = (d) => (d ? new Date(d).toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }) : '—');
export const hm = (m) => {
  const v = Math.max(0, Math.round(m || 0));
  if (!v) return '0h';
  if (v >= 6000) return `${Math.round(v / 60)}h`;
  return `${Math.floor(v / 60)}h ${String(v % 60).padStart(2, '0')}m`;
};
export const dayLabel = (ymd) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' });
export const dayLong = (ymd) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
export const dayOf = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: TZ });
export const when = (d) => {
  if (!d) return '';
  const day = dayOf(d);
  const t = todayDhaka();
  const pre = day === t ? '' : day === shiftDay(t, -1) ? 'Yesterday, ' : `${dayLabel(day)}, `;
  return `${pre}${clock(d)}`;
};
// "Leave 2026-12-10 to 2026-12-11" -> "Leave 10 Dec to 11 Dec"
export const pretty = (s) => String(s || '').replace(/\b(\d{4}-\d{2}-\d{2})\b/g, (m) => dayLabel(m));
// Bangladeshi grouping: ৳1,25,000
export const tk = (n) => {
  const v = Math.round(Number(n) || 0);
  const s = String(Math.abs(v));
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${v < 0 ? '−' : ''}৳${rest ? `${rest},${last3}` : last3}`;
};
// Short money for tiles: ৳18.5L, ৳2.1Cr, ৳45K
export const tkShort = (n) => {
  const v = Number(n) || 0;
  const a = Math.abs(v);
  const sign = v < 0 ? '−' : '';
  const dec = (x, d) => x.toFixed(d).replace(/\.?0+$/, '');
  if (a >= 1e7) return `${sign}৳${dec(a / 1e7, a >= 1e8 ? 1 : 2)}Cr`;
  if (a >= 1e5) return `${sign}৳${dec(a / 1e5, a >= 1e6 ? 1 : 2)}L`;
  if (a >= 1e4) return `${sign}৳${Math.round(a / 1e3)}K`;
  return tk(v);
};
export const initials = (name) => (name || '?').trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();

/* ------------------------------ approvals badge ------------------------------ */
export const BadgeContext = createContext({ setApprovals: () => {} });
export const useApprovalBadge = () => useContext(BadgeContext);

/* ------------------------------ layout ------------------------------ */
export function Page({ children, refreshing = false, onRefresh }) {
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: K.page }}
      contentContainerStyle={{ padding: K.pad, paddingBottom: 32 }}
      keyboardShouldPersistTaps="handled"
      refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={K.forest} colors={[K.forest]} /> : undefined}
    >
      {children}
    </ScrollView>
  );
}

export function Section({ title, count, right, children, style }) {
  return (
    <View style={[{ marginTop: 22 }, style]}>
      <View style={s.sectionHead}>
        <Text style={s.sectionTitle}>{title}</Text>
        {count !== undefined && count !== null ? <Text style={s.sectionCount}>{count}</Text> : null}
        <View style={{ flex: 1 }} />
        {right}
      </View>
      {children}
    </View>
  );
}

export function Group({ children, style }) {
  const list = (Array.isArray(children) ? children.flat() : [children]).filter(Boolean);
  return (
    <View style={[s.group, style]}>
      {list.map((c, i) => (
        <View key={c.key ?? i}>
          {i > 0 ? <View style={s.divider} /> : null}
          {c}
        </View>
      ))}
    </View>
  );
}

/* ------------------------------ atoms ------------------------------ */
export function IconTile({ icon: Icon, tint = TINT.forest, size = 40, iconSize }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.32, backgroundColor: tint[1], alignItems: 'center', justifyContent: 'center' }}>
      <Icon size={iconSize || Math.round(size * 0.48)} color={tint[0]} strokeWidth={2.2} />
    </View>
  );
}

export function Avatar({ name, size = 40 }) {
  const t = tintFor(name);
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: t[1], alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: t[0], fontWeight: '800', fontSize: size * 0.36 }}>{initials(name)}</Text>
    </View>
  );
}

export function Pill({ label, tint = TINT.slate, dot }) {
  return (
    <View style={[s.pill, { backgroundColor: tint[1] }]}>
      {dot ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: tint[0] }} /> : null}
      <Text style={[s.pillText, { color: tint[0] }]}>{label}</Text>
    </View>
  );
}

export function StatusPill({ status }) {
  return <Pill label={status} tint={TINT[STATUS[status] || 'slate']} dot />;
}

// Square-ish stat tile: icon, value, label. Tap -> detail.
export function Tile({ icon, tint = TINT.forest, value, label, onPress, active, style }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${label} ${value}`}
      style={({ pressed }) => [s.tile, active && { borderColor: tint[0], backgroundColor: tint[1] }, pressed && s.pressed, style]}
    >
      <IconTile icon={icon} tint={tint} size={34} />
      <Text style={s.tileValue} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      <Text style={s.tileLabel} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

export function TileGrid({ children, columns = 3 }) {
  const list = (Array.isArray(children) ? children.flat() : [children]).filter(Boolean);
  const rows = [];
  for (let i = 0; i < list.length; i += columns) rows.push(list.slice(i, i + columns));
  return (
    <View style={{ gap: 10 }}>
      {rows.map((r, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 10 }}>
          {r.map((c, j) => <View key={j} style={{ flex: 1 }}>{c}</View>)}
          {r.length < columns ? Array.from({ length: columns - r.length }).map((_, j) => <View key={`f${j}`} style={{ flex: 1 }} />) : null}
        </View>
      ))}
    </View>
  );
}

// One list row: leading (icon/avatar), title + subtitle, trailing value, chevron.
export function ListRow({ leading, title, subtitle, value, valueColor, meta, right, onPress, chevron = true, titleLines = 1 }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => [s.row, pressed && { backgroundColor: '#f8f8f4' }]}>
      {leading}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.rowTitle} numberOfLines={titleLines}>{title}</Text>
        {subtitle ? <Text style={s.rowSub} numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      {right}
      {value !== undefined && value !== null && value !== '' ? (
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={[s.rowValue, valueColor && { color: valueColor }]} numberOfLines={1}>{value}</Text>
          {meta ? <Text style={s.rowMeta} numberOfLines={1}>{meta}</Text> : null}
        </View>
      ) : null}
      {onPress && chevron ? <ChevronRight size={16} color={K.faint} /> : null}
    </Pressable>
  );
}

// Equal-width segmented control with icons.
export function Segments({ value, onChange, options }) {
  return (
    <View style={s.segments}>
      {options.map(([key, label, Icon, badge]) => {
        const on = key === value;
        return (
          <Pressable key={key} onPress={() => onChange(key)} style={[s.segment, on && s.segmentOn]} accessibilityRole="tab" accessibilityState={{ selected: on }}>
            {Icon ? <Icon size={15} color={on ? K.forest : K.muted} strokeWidth={2.3} /> : null}
            <Text style={[s.segmentText, on && { color: K.forest }]} numberOfLines={1}>{label}</Text>
            {badge ? <Text style={[s.segmentBadge, on && { color: K.forest }]}>{badge}</Text> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

export function Chip({ label, on, onPress, icon: Icon, count }) {
  return (
    <Pressable onPress={onPress} style={[s.chip, on && s.chipOn]}>
      {Icon ? <Icon size={14} color={on ? K.forest : K.muted} strokeWidth={2.3} /> : null}
      <Text style={[s.chipText, on && { color: K.forest }]}>{label}</Text>
      {count ? <Text style={[s.chipCount, on && { backgroundColor: K.forest, color: '#fff' }]}>{count}</Text> : null}
    </Pressable>
  );
}

export function Chips({ children }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginHorizontal: -K.pad }} contentContainerStyle={{ gap: 8, paddingHorizontal: K.pad }}>
      {children}
    </ScrollView>
  );
}

export function EmptyState({ icon, title, tint = TINT.emerald }) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: 36, gap: 10 }}>
      <IconTile icon={icon} tint={tint} size={56} />
      <Text style={{ color: K.ink2, fontWeight: '700', fontSize: 15 }}>{title}</Text>
    </View>
  );
}

export function ErrorLine({ message, onRetry }) {
  if (!message) return null;
  return (
    <Pressable onPress={onRetry} style={s.error}>
      <Text style={{ color: TINT.rose[0], fontWeight: '600', flex: 1 }}>{message}</Text>
      {onRetry ? <Text style={{ color: TINT.rose[0], fontWeight: '800' }}>Retry</Text> : null}
    </Pressable>
  );
}

export function Skeleton({ rows = 4 }) {
  return (
    <View style={{ gap: 10 }}>
      {Array.from({ length: rows }).map((_, i) => <View key={i} style={{ height: 62, borderRadius: K.r, backgroundColor: '#eceae3' }} />)}
    </View>
  );
}

// Primary / tinted / ghost buttons.
export function Btn({ title, onPress, icon: Icon, tone = 'primary', loading, disabled, style }) {
  const look = {
    primary: [K.forest, '#ffffff'],
    approve: [TINT.emerald[0], '#ffffff'],
    reject: [TINT.rose[1], TINT.rose[0]],
    soft: [TINT.forest[1], K.forest],
  }[tone] || [K.forest, '#fff'];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [s.btn, { backgroundColor: look[0] }, (disabled || loading) && { opacity: 0.55 }, pressed && s.pressed, style]}
    >
      {Icon ? <Icon size={17} color={look[1]} strokeWidth={2.4} /> : null}
      <Text style={[s.btnText, { color: look[1] }]}>{loading ? 'Please wait…' : title}</Text>
    </Pressable>
  );
}

/* ------------------------------ detail sheet ------------------------------ */
export function DetailSheet({ visible, onClose, icon, tint, avatar, title, subtitle, amount, amountColor, children, footer }) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={s.backdrop} onPress={onClose} accessibilityLabel="Close" />
        <View style={s.sheet}>
          <View style={s.handle} />
          <Pressable onPress={onClose} hitSlop={12} style={s.close} accessibilityLabel="Close"><X size={18} color={K.muted} /></Pressable>
          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ paddingBottom: 8 }} keyboardShouldPersistTaps="handled">
            <View style={{ alignItems: 'center', paddingTop: 4, paddingBottom: 14 }}>
              {avatar ? <Avatar name={avatar} size={60} /> : icon ? <IconTile icon={icon} tint={tint} size={60} /> : null}
              <Text style={s.sheetTitle} numberOfLines={3}>{title}</Text>
              {subtitle ? <Text style={s.sheetSub} numberOfLines={2}>{subtitle}</Text> : null}
              {amount !== undefined && amount !== null ? <Text style={[s.sheetAmount, amountColor && { color: amountColor }]}>{amount}</Text> : null}
            </View>
            {children}
          </ScrollView>
          {footer ? <View style={{ paddingTop: 12 }}>{footer}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// Label / value lines inside a sheet.
export function Facts({ items }) {
  const list = items.filter((x) => x && x[1] !== undefined && x[1] !== null && x[1] !== '');
  if (!list.length) return null;
  return (
    <View style={s.facts}>
      {list.map(([label, value, color], i) => (
        <View key={label} style={[s.fact, i === list.length - 1 && { borderBottomWidth: 0 }]}>
          <Text style={s.factLabel}>{label}</Text>
          <Text style={[s.factValue, color && { color }]} numberOfLines={3}>{String(value)}</Text>
        </View>
      ))}
    </View>
  );
}

export const s = StyleSheet.create({
  pressed: { opacity: 0.85, transform: [{ scale: 0.985 }] },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10, paddingHorizontal: 2 },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: K.ink },
  sectionCount: { fontSize: 12, fontWeight: '800', color: K.muted, backgroundColor: '#ebe9e2', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 99, overflow: 'hidden' },
  group: { backgroundColor: K.card, borderRadius: K.r, borderWidth: 1, borderColor: K.line, overflow: 'hidden' },
  divider: { height: 1, backgroundColor: '#f1f0eb', marginLeft: 66 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 99 },
  pillText: { fontSize: 11.5, fontWeight: '700' },
  tile: { backgroundColor: K.card, borderRadius: K.r, borderWidth: 1, borderColor: K.line, padding: 12, minHeight: 104 },
  tileValue: { fontSize: 20, fontWeight: '800', color: K.ink, marginTop: 10, letterSpacing: -0.3 },
  tileLabel: { fontSize: 12, fontWeight: '600', color: K.muted, marginTop: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12, minHeight: 64 },
  rowTitle: { fontSize: 15, fontWeight: '700', color: K.ink },
  rowSub: { fontSize: 12.5, color: K.muted, marginTop: 2 },
  rowValue: { fontSize: 15, fontWeight: '800', color: K.ink },
  rowMeta: { fontSize: 11.5, color: K.muted, marginTop: 2 },
  segments: { flexDirection: 'row', backgroundColor: '#ebe9e2', borderRadius: 14, padding: 4, gap: 4 },
  segment: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: 9, borderRadius: 11 },
  segmentOn: { backgroundColor: '#ffffff', shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  segmentText: { fontSize: 13, fontWeight: '700', color: K.muted },
  segmentBadge: { fontSize: 11, fontWeight: '800', color: K.muted },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 99, backgroundColor: K.card, borderWidth: 1, borderColor: K.line },
  chipOn: { backgroundColor: K.lime, borderColor: K.lime },
  chipText: { fontSize: 13, fontWeight: '700', color: K.ink2 },
  chipCount: { fontSize: 11, fontWeight: '800', color: K.muted, backgroundColor: '#f1f0eb', paddingHorizontal: 6, paddingVertical: 1, borderRadius: 99, overflow: 'hidden' },
  error: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: TINT.rose[1], borderRadius: 14, padding: 12, marginBottom: 12 },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 50, borderRadius: 15, paddingHorizontal: 16 },
  btnText: { fontSize: 15, fontWeight: '800' },
  backdrop: { flex: 1, backgroundColor: 'rgba(20,32,28,0.35)' },
  sheet: { backgroundColor: K.page, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: K.pad, paddingTop: 10, paddingBottom: 28, maxHeight: '90%' },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: '#d6d4cc', marginBottom: 8 },
  close: { position: 'absolute', right: 14, top: 14, width: 32, height: 32, borderRadius: 16, backgroundColor: '#ebe9e2', alignItems: 'center', justifyContent: 'center', zIndex: 2 },
  sheetTitle: { fontSize: 19, fontWeight: '800', color: K.ink, marginTop: 12, textAlign: 'center', paddingHorizontal: 28 },
  sheetSub: { fontSize: 13.5, color: K.muted, marginTop: 4, textAlign: 'center' },
  sheetAmount: { fontSize: 30, fontWeight: '800', color: K.ink, marginTop: 10, letterSpacing: -0.5 },
  facts: { backgroundColor: K.card, borderRadius: K.r, borderWidth: 1, borderColor: K.line, paddingHorizontal: 14 },
  fact: { flexDirection: 'row', justifyContent: 'space-between', gap: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#f1f0eb' },
  factLabel: { fontSize: 13.5, color: K.muted },
  factValue: { fontSize: 13.5, color: K.ink, fontWeight: '700', flexShrink: 1, textAlign: 'right' },
});
