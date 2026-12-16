import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Boxes, Clock3, PackageSearch, ShoppingBag, ShoppingCart } from 'lucide-react';
import InventoryTopNav from '../components/InventoryTopNav';
import {
  DashFrame, DataTable, ErrorState, Kpi, KpiRow, KpiSkeleton, MoneyBars, Panel, RangeTabs,
  RefreshButton, TextLink, formatCount, formatTaka, useBoard,
} from '../components/dashboard/ModuleShell';
import { StatusPill } from '../components/workspace/workspaceKit';

export default function InventoryDashboard() {
  const [range, setRange] = useState('all');
  const { data, error, loading, refreshing, reload } = useBoard('/dashboard/inventory-board', range);
  const period = data?.label || 'All time';

  return (
    <DashFrame
      nav={<InventoryTopNav />}
      title="Inventory"
      description={`Purchases, sales and material usage for ${period.toLowerCase()}. On-hand stock matches the stock report.`}
      actions={(
        <>
          <RangeTabs value={range} onChange={setRange} />
          <Link to="/inventory-module/purchase" className="inline-flex h-10 items-center gap-2 rounded-full bg-forest px-4 text-sm font-semibold text-white hover:bg-forest-900">
            New purchase
          </Link>
          <RefreshButton refreshing={refreshing} onClick={reload} />
        </>
      )}
    >
      {loading && !data ? <KpiSkeleton /> : error && !data ? (
        <Panel><ErrorState message={error} onRetry={reload} /></Panel>
      ) : data && (
        <>
          <KpiRow>
            <Kpi label="Purchases" value={formatTaka(data.purchases?.amount)} hint={`${formatCount(data.purchases?.count)} bills · ${period}`} icon={ShoppingBag} tone="blue" to="/inventory-module/purchase-list" />
            <Kpi label="Sales" value={formatTaka(data.sales?.amount)} hint={`${formatCount(data.sales?.count)} bills · ${period}`} icon={ShoppingCart} tone="green" to="/billing/item_sale_list" />
            <Kpi label="Material usage" value={formatTaka(data.usage?.amount)} hint={`${formatCount(data.usage?.count)} records · ${period}`} icon={PackageSearch} tone="amber" to="/inventory-module/material_usage" />
            <Kpi label="On-hand stock" value={formatTaka(data.stockValue)} hint={`${formatCount(data.stockItems)} items with quantity`} icon={Boxes} tone="green" to="/inventory-module/reports/stock" />
            <Kpi label="Pending vouchers" value={formatCount(data.pendingVouchers)} hint={period} icon={Clock3} tone="red" to="/accounts-module/approval-center" />
          </KpiRow>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <Panel title="Purchases and sales" subtitle={data.chartNote}>
              <MoneyBars
                data={data.trend}
                bars={[
                  { key: 'purchases', name: 'Purchases', color: '#0d5965' },
                  { key: 'sales', name: 'Sales', color: '#1a8291' },
                ]}
              />
            </Panel>
            <Panel title="Purchases and usage" subtitle={data.chartNote}>
              <MoneyBars
                data={data.comparison}
                bars={[
                  { key: 'purchases', name: 'Purchases', color: '#0d5965' },
                  { key: 'usage', name: 'Usage', color: '#f29a0f' },
                ]}
              />
            </Panel>
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-5">
            <Panel
              title="On-hand stock"
              subtitle={data.onHandMore ? `Top 12 by value · ${data.onHandMore} more in the stock report` : 'Closing quantity from the stock report'}
              right={<TextLink to="/inventory-module/reports/stock">Stock report</TextLink>}
              className="xl:col-span-3"
              bodyClassName=""
            >
              {data.onHand?.length ? (
                <DataTable
                  columns={[
                    { key: 'name', label: 'Item', render: (r) => (
                      <span>
                        <span className="block font-semibold text-slate-900">{r.name}</span>
                        <span className="block text-xs text-slate-400">{r.code}</span>
                      </span>
                    ) },
                    { key: 'qty', label: 'On hand', align: 'right', render: (r) => `${formatCount(r.qty)} ${r.unit || ''}`.trim() },
                    { key: 'value', label: 'Value', align: 'right', render: (r) => formatTaka(r.value) },
                  ]}
                  rows={data.onHand}
                />
              ) : (
                <p className="px-5 pb-5 text-sm text-slate-500">No quantity on hand.</p>
              )}
            </Panel>

            <div className="space-y-5 xl:col-span-2">
              <Panel title="Short stock" subtitle="Used more than was received" bodyClassName="">
                {data.short?.length ? (
                  <DataTable
                    columns={[
                      { key: 'name', label: 'Item', render: (r) => <span className="font-semibold text-slate-900">{r.name}</span> },
                      { key: 'qty', label: 'Short', align: 'right', render: (r) => <StatusPill tone="red">{formatCount(r.qty)} {r.unit}</StatusPill> },
                    ]}
                    rows={data.short}
                  />
                ) : (
                  <p className="px-5 pb-5 text-sm text-slate-500">No item is short.</p>
                )}
              </Panel>
              <Panel title="Pending vouchers" subtitle={period} right={<TextLink to="/accounts-module/approval-center">Approval center</TextLink>} bodyClassName="">
                <VoucherList rows={data.vouchers} />
              </Panel>
            </div>
          </div>
        </>
      )}
    </DashFrame>
  );
}

function VoucherList({ rows }) {
  if (!rows?.length) return <p className="px-5 pb-5 text-sm text-slate-500">No vouchers are waiting in this period.</p>;
  return (
    <DataTable
      columns={[
        { key: 'reference', label: 'Voucher', render: (v) => (
          <span>
            <span className="block font-semibold text-slate-900">{v.reference || v.type}</span>
            <span className="block text-xs text-slate-400">{[v.project, v.contact].filter(Boolean).join(' · ') || v.type}</span>
          </span>
        ) },
        { key: 'status', label: 'Status', render: () => <StatusPill tone="amber">Pending</StatusPill> },
        { key: 'amount', label: 'Amount', align: 'right', render: (v) => formatTaka(v.amount) },
      ]}
      rows={rows}
    />
  );
}
