import { useState, useRef, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Box, Contact, ShoppingBasket, ShoppingBag, ArrowLeftRight,
  ClipboardList, FileBarChart, ChevronDown,
} from 'lucide-react';

const NAV_ITEMS = [
  {
    key: 'inventory',
    label: 'Inventory',
    icon: Box,
    route: '/dashboard/inventory',
  },
  {
    key: 'contact',
    label: 'Contact',
    icon: Contact,
    children: [
      { key: 'customer-accounts', label: 'Customer Accounts', route: '/accounts-module/customer-accounts' },
      { key: 'supplier-accounts', label: 'Supplier Accounts', route: '/accounts-module/supplier-accounts' },
    ],
  },
  {
    key: 'products',
    label: 'Products',
    icon: ShoppingBasket,
    route: '/inventory-module/products/item-entry',
  },
  {
    key: 'purchase',
    label: 'Purchase',
    icon: ShoppingBag,
    children: [
      { key: 'add-purchase', label: 'Add Purchase', route: '/inventory-module/purchase' },
      { key: 'purchase-list', label: 'Purchase List', route: '/inventory-module/purchase-list' },
      { key: 'purchase-order', label: 'Purchase Order', route: '/procurement-module/purchase-order' },
      { key: 'purchase-order-list', label: 'Purchase Order List', route: '/procurement-module/purchase-order-list' },
      { key: 'goods-receipts', label: 'Goods Receipts', route: '/procurement-module/goods-receipts' },
    ],
  },
  {
    key: 'sales',
    label: 'Sales',
    icon: ShoppingBasket,
    route: '/billing/item_sale_list',
  },
  {
    key: 'adjustment',
    label: 'Adjustment',
    icon: ArrowLeftRight,
    children: [
      { key: 'material-usage', label: 'Material Usage', route: '/inventory-module/material_usage' },
      { key: 'stock-transfer', label: 'Stock Transfer', route: '/inventory-module/stock_adjustment_list' },
    ],
  },
  {
    key: 'material-requisition',
    label: 'Material Requisition',
    icon: ClipboardList,
    route: '/requisition-module/material-requisition-list',
  },
  {
    key: 'reports',
    label: 'Reports',
    icon: FileBarChart,
    children: [
      { key: 'purchase-details', label: 'Purchase Details', route: '/inventory-module/reports/purchase-details' },
      { key: 'purchase-order-receive-details', label: 'Purchase Order Receive Details', route: '/inventory-module/reports/purchase-order-receive-details' },
      { key: 'stock-report', label: 'Stock Report', route: '/inventory-module/reports/stock' },
      { key: 'material-usage-report', label: 'Material Usage Report', route: '/inventory-module/reports/material-usage' },
    ],
  },
];

function isItemActive(item, pathname) {
  if (item.route === pathname) return true;
  if (!item.children) return false;
  return item.children.some((c) => c.route === pathname);
}

export default function InventoryTopNav() {
  const location = useLocation();
  const navigate = useNavigate();
  const [openKey, setOpenKey] = useState(null);
  const [menuPos, setMenuPos] = useState(null);
  const containerRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpenKey(null);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  function handleTopClick(item, event) {
    if (item.children) {
      if (openKey === item.key) {
        setOpenKey(null);
        setMenuPos(null);
        return;
      }
      const rect = event.currentTarget.getBoundingClientRect();
      setMenuPos({ top: rect.bottom + 6, left: rect.left });
      setOpenKey(item.key);
    } else if (item.route) {
      navigate(item.route);
      setOpenKey(null);
      setMenuPos(null);
    }
  }

  return (
    <nav ref={containerRef} className="relative flex items-center gap-1 overflow-x-auto rounded-xl border border-stone-200 bg-white px-2 py-1.5">
      <div className="flex items-center gap-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = isItemActive(item, location.pathname);
          const isOpen = openKey === item.key;

          return (
            <div key={item.key} className="relative shrink-0">
              <button
                onClick={(event) => handleTopClick(item, event)}
                className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-forest text-lime-200'
                    : 'text-slate-600 hover:bg-stone-50 hover:text-forest'
                }`}
              >
                <Icon size={15} />
                {item.label}
                {item.children && (
                  <ChevronDown
                    size={13}
                    className={`transition-transform ${isOpen ? 'rotate-180' : ''}`}
                  />
                )}
              </button>

              {item.children && isOpen && menuPos && (
                <div
                  className="fixed z-50 mt-0 w-64 rounded-xl border border-stone-200 bg-white py-1.5 shadow-lg"
                  style={{ top: menuPos.top, left: menuPos.left }}
                >
                  {item.children.map((child) => {
                    const childActive = child.route === location.pathname;
                    return (
                      <Link
                        key={child.key}
                        to={child.route}
                        onClick={() => setOpenKey(null)}
                        className={`block px-4 py-2 text-sm font-medium transition-colors ${
                          childActive
                            ? 'bg-forest-50 font-medium text-forest'
                            : 'text-slate-600 hover:bg-stone-50'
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
      </div>
    </nav>
  );
}