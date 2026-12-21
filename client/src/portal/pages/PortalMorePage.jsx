import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Banknote, CalendarCheck, CalendarDays, Camera, ClipboardList, IdCard, ListChecks, LogOut, NotebookPen, PackageOpen, UtensilsCrossed,
} from 'lucide-react';
import PortalLayout from '../components/PortalLayout';
import IdCardModal from '../components/IdCardModal';
import { getEmployeeProfile } from '../api/portalEmployee';
import { getPortalUser, portalLogout } from '../api/portalAuth';

const TAP = '[-webkit-tap-highlight-color:transparent] touch-manipulation';

// Every employee feature as an icon. The bottom bar only keeps Dashboard, Tasks and More.
const FEATURES = [
  { to: '/portal/employee/attendance', label: 'Attendance', icon: CalendarCheck, tint: 'bg-emerald-50 text-emerald-700' },
  { to: '/portal/employee/leave', label: 'Day Off', icon: CalendarDays, tint: 'bg-sky-50 text-sky-700' },
  { to: '/portal/employee/advance', label: 'Advance', icon: Banknote, tint: 'bg-amber-50 text-amber-700' },
  { to: '/portal/employee/requests', label: 'My Requests', icon: ListChecks, tint: 'bg-forest-50 text-forest' },
  { to: '/portal/employee/work-log', label: 'Work Log', icon: NotebookPen, tint: 'bg-sky-50 text-sky-700' },
  { to: '/portal/employee/supplies', label: 'Supplies', icon: PackageOpen, tint: 'bg-lime-200 text-forest' },
  { to: '/portal/employee/lunch', label: 'Lunch', icon: UtensilsCrossed, tint: 'bg-lime-200 text-forest' },
  { to: '/portal/employee/site-work', label: 'Site Work', icon: ClipboardList, tint: 'bg-amber-50 text-amber-700' },
  { action: 'idcard', label: 'ID Card', icon: IdCard, tint: 'bg-amber-50 text-amber-700' },
  { to: '/portal/employee/profile', label: 'Profile & Photo', icon: Camera, tint: 'bg-forest-50 text-forest' },
];

const tileCls = `flex flex-col items-center justify-center gap-2 bg-white border border-slate-200 rounded-2xl py-4 min-h-[96px] active:bg-slate-50 hover:shadow-sm transition ${TAP}`;

export default function PortalMorePage() {
  const navigate = useNavigate();
  const user = getPortalUser();
  const [profile, setProfile] = useState(null);
  const [idOpen, setIdOpen] = useState(false);

  useEffect(() => {
    getEmployeeProfile().then(setProfile).catch(() => {});
  }, []);

  const logout = () => {
    if (!window.confirm('Log out of the portal?')) return;
    portalLogout();
    navigate('/portal/login');
  };

  return (
    <PortalLayout>
      <div className="mb-5">
        <h1 className="text-xl font-bold text-slate-900">More</h1>
        <p className="text-sm text-slate-500">{user?.name ? `${user.name} · ` : ''}everything in your portal</p>
      </div>

      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2.5">
        {FEATURES.map(({ to, action, label, icon: Icon, tint }) => {
          const inner = (
            <>
              <span className={`w-11 h-11 rounded-2xl flex items-center justify-center ${tint}`}><Icon size={20} /></span>
              <span className="text-xs font-semibold text-slate-700 text-center leading-tight px-1">{label}</span>
            </>
          );
          return action === 'idcard' ? (
            <button key={label} type="button" onClick={() => setIdOpen(true)} className={tileCls}>{inner}</button>
          ) : (
            <Link key={to} to={to} className={tileCls}>{inner}</Link>
          );
        })}
        <button type="button" onClick={logout} className={tileCls}>
          <span className="w-11 h-11 rounded-2xl flex items-center justify-center bg-rose-50 text-rose-600"><LogOut size={20} /></span>
          <span className="text-xs font-semibold text-rose-600">Log out</span>
        </button>
      </div>

      <IdCardModal open={idOpen} profile={profile} onClose={() => setIdOpen(false)} />
    </PortalLayout>
  );
}
