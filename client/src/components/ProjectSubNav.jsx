import { useState, useRef, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Building2,
  ChevronDown,
  FileBarChart2,
  Landmark,
  Scale,
  Share2,
  UserSquare2,
} from 'lucide-react';
import { PROJECT_SUBPAGES, menuContainsRoute } from './navConfig';

const ICONS = {
  project: Building2,
  'project-financials': Scale,
  'units-sales': Landmark,
  'flat-land': Landmark,
  parties: UserSquare2,
  agreement: UserSquare2,
  'party-list': UserSquare2,
  'share-project': Share2,
  reports: FileBarChart2,
};

function visibleItems(items) {
  return (items || [])
    .map((item) => {
      if (item.comingSoon || item.hidden) return null;
      if (item.children?.length) {
        const children = visibleItems(item.children);
        if (!children.length) return item.route ? { ...item, children: [] } : null;
        return { ...item, children };
      }
      return item;
    })
    .filter(Boolean);
}

function isItemActive(item, pathname) {
  if (item.route && (pathname === item.route || pathname.startsWith(`${item.route}/`))) return true;
  if (!item.children) return false;
  return item.children.some((c) => isItemActive(c, pathname));
}

export default function ProjectSubNav() {
  const location = useLocation();
  const navigate = useNavigate();
  const [openKey, setOpenKey] = useState(null);
  const containerRef = useRef(null);
  const items = visibleItems(PROJECT_SUBPAGES);

  useEffect(() => {
    function handleClickOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpenKey(null);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  function handleTopClick(item) {
    if (item.children?.length) {
      setOpenKey((k) => (k === item.key ? null : item.key));
    } else if (item.route) {
      navigate(item.route);
      setOpenKey(null);
    }
  }

  return (
    <nav ref={containerRef} className="relative flex items-center gap-1 overflow-x-auto rounded-xl border border-stone-200 bg-white px-2 py-1.5">
      {items.map((item) => {
        const Icon = item.icon || ICONS[item.key] || Building2;
        const active = isItemActive(item, location.pathname);
        const isOpen = openKey === item.key;

        return (
          <div key={item.key} className="relative shrink-0">
            <button
              type="button"
              onClick={() => handleTopClick(item)}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors ${
                active ? 'bg-forest text-lime-200' : 'text-slate-600 hover:bg-stone-50 hover:text-forest'
              }`}
            >
              <Icon size={15} />
              {item.label}
              {item.children?.length > 0 && (
                <ChevronDown size={13} className={`transition-transform ${isOpen ? 'rotate-180' : ''}`} />
              )}
            </button>
            {isOpen && item.children?.length > 0 && (
              <div className="absolute left-0 z-30 mt-1 min-w-[220px] rounded-xl border border-stone-200 bg-white py-1 shadow-[0_8px_24px_rgba(15,61,51,0.08)]">
                {item.children.map((child) => {
                  const childActive = child.route && menuContainsRoute
                    ? (location.pathname === child.route || location.pathname.startsWith(`${child.route}/`))
                    : location.pathname === child.route;
                  return (
                    <Link
                      key={child.key}
                      to={child.route}
                      onClick={() => setOpenKey(null)}
                      className={`block px-3.5 py-2 text-sm ${
                        childActive ? 'bg-forest-50 font-medium text-forest' : 'text-slate-600 hover:bg-stone-50'
                      }`}
                    >
                      {child.label}
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}
