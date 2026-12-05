import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download } from 'lucide-react';
import { useAdminAuth } from '../../../context/AdminAuthContext';
import { formatNaira } from '../../../context/StorefrontContext';

interface OverviewData {
  stats: {
    totalOrders: number;
    todayOrders: number;
    pendingOrders: number;
    completedOrders: number;
    confirmedRevenue: number;
    pendingVerifications: number;
    totalCustomers: number;
    totalMenuItems: number;
    pricedMenuItems: number;
  };
  popularMeals: Array<{ item_name: string; total_qty: number; total_sales: number }>;
  recentOrders: Array<{
    id: number;
    order_ref: string;
    customer_name: string;
    total_amount: number;
    payment_status: string;
    order_status: string;
    created_at: string;
  }>;
  recentReviews: Array<{
    id: number;
    customer_name: string;
    rating: number;
    comment: string;
    status: string;
    created_at: string;
  }>;
  dailyRevenue: Array<{ day: string; order_count: number; confirmed_revenue: number }>;
  statusBreakdown: Array<{ order_status: string; count: number }>;
  paymentBreakdown: Array<{ payment_method: string; count: number; total: number }>;
}

export function OverviewAndReportsSection({ mode }: { mode: 'overview' | 'reports' }) {
  const { adminFetch } = useAdminAuth();
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    adminFetch('/api/admin/overview')
      .then((r) => r.json())
      .then((json) => {
        if (active) setData(json);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [adminFetch]);

  const exportCsv = () => {
    if (!data) return;
    const rows = [
      ['Date', 'Orders', 'Confirmed Revenue (NGN)'],
      ...data.dailyRevenue.map((d) => [d.day, String(d.order_count), String(d.confirmed_revenue)]),
    ];
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bigname-sales-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return <div className="text-sm text-neutral-400">Loading real-time database metrics...</div>;
  }

  if (!data) {
    return <div className="text-sm text-red-400">Unable to load analytics.</div>;
  }

  const { stats } = data;
  const maxRev = Math.max(1, ...data.dailyRevenue.map((d) => d.confirmed_revenue));

  const statCards = [
    { label: 'Total Orders', value: stats.totalOrders },
    { label: "Today's Orders", value: stats.todayOrders },
    { label: 'Pending Orders', value: stats.pendingOrders },
    { label: 'Completed Orders', value: stats.completedOrders },
    { label: 'Confirmed Revenue (Verified)', value: formatNaira(stats.confirmedRevenue), highlight: true },
    { label: 'Pending Payment Verifications', value: stats.pendingVerifications },
    { label: 'Total Customers', value: stats.totalCustomers },
    { label: 'Menu Items (Priced / Total)', value: `${stats.pricedMenuItems} / ${stats.totalMenuItems}` },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">
            {mode === 'reports' ? 'Reports & Sales Analytics' : 'Dashboard Overview'}
          </h1>
          <p className="text-xs text-neutral-400 mt-1">
            Confirmed revenue includes only orders whose payments have been manually verified.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {stats.pricedMenuItems === 0 && (
            <Link
              to="/admin/pricing"
              className="px-4 py-2 rounded-lg bg-[#FFD700] text-[#080808] text-xs font-semibold"
            >
              Configure Menu Prices
            </Link>
          )}
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-white/15 text-xs font-semibold text-white hover:border-[#FFD700] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map((card) => (
          <div
            key={card.label}
            className="p-5 rounded-xl bg-[#111111] border border-white/10 space-y-2"
          >
            <div className="text-xs text-neutral-400">{card.label}</div>
            <div
              className={`text-2xl font-bold font-sans tabular-nums ${
                card.highlight ? 'text-[#FFD700]' : 'text-white'
              }`}
            >
              {card.value}
            </div>
          </div>
        ))}
      </div>

      {/* 14-Day Confirmed Revenue Chart */}
      <section className="p-6 rounded-xl bg-[#111111] border border-white/10 space-y-4">
        <h2 className="text-base font-bold text-white">Confirmed Revenue Trend (Last 14 Days)</h2>
        {data.dailyRevenue.length === 0 ? (
          <p className="text-xs text-neutral-400 py-8 text-center">
            No orders recorded yet. Sales charts will populate automatically as real customer orders arrive.
          </p>
        ) : (
          <div className="flex items-end gap-2 h-44 pt-4">
            {data.dailyRevenue.map((d) => {
              const pct = Math.max(6, Math.round((d.confirmed_revenue / maxRev) * 100));
              return (
                <div key={d.day} className="flex-1 flex flex-col items-center gap-2 min-w-0">
                  <div className="w-full flex-1 flex items-end">
                    <div
                      title={`${d.day}: ${formatNaira(d.confirmed_revenue)} (${d.order_count} orders)`}
                      style={{ height: `${pct}%` }}
                      className="w-full rounded-t bg-[#FFD700]/80 hover:bg-[#FFD700] transition-colors"
                    />
                  </div>
                  <span className="text-[10px] font-sans text-neutral-400 truncate max-w-full">
                    {d.day.slice(5)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Popular Meals */}
        <section className="p-6 rounded-xl bg-[#111111] border border-white/10 space-y-4">
          <h2 className="text-base font-bold text-white">Top Ordered Meals</h2>
          {data.popularMeals.length === 0 ? (
            <p className="text-xs text-neutral-400">No ordered meals recorded yet.</p>
          ) : (
            <div className="divide-y divide-white/10 text-sm">
              {data.popularMeals.map((m) => (
                <div key={m.item_name} className="py-2.5 flex items-center justify-between gap-4">
                  <span className="text-white font-medium truncate">{m.item_name}</span>
                  <div className="flex items-center gap-4 shrink-0 font-sans tabular-nums text-xs">
                    <span className="text-neutral-400">{m.total_qty} sold</span>
                    <span className="text-[#FFD700] font-semibold">{formatNaira(m.total_sales)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Payment Method & Order Status Breakdown */}
        <section className="p-6 rounded-xl bg-[#111111] border border-white/10 space-y-4">
          <h2 className="text-base font-bold text-white">Order &amp; Payment Breakdown</h2>
          <div className="space-y-3 text-sm">
            {data.paymentBreakdown.length === 0 ? (
              <p className="text-xs text-neutral-400">No payment records yet.</p>
            ) : (
              data.paymentBreakdown.map((p) => (
                <div key={p.payment_method} className="flex justify-between py-2 border-b border-white/10">
                  <span className="text-neutral-300 capitalize">
                    {p.payment_method.replace('_', ' ')} ({p.count})
                  </span>
                  <span className="font-sans tabular-nums text-[#FFD700]">{formatNaira(p.total)}</span>
                </div>
              ))
            )}
            <div className="pt-2 space-y-1.5 text-xs text-neutral-400">
              {data.statusBreakdown.map((s) => (
                <div key={s.order_status} className="flex justify-between">
                  <span>{s.order_status}</span>
                  <span className="font-sans tabular-nums text-white">{s.count}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* Recent Orders & Recent Reviews */}
      {mode === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="p-6 rounded-xl bg-[#111111] border border-white/10 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-white">Recent Orders</h2>
              <Link to="/admin/orders" className="text-xs text-[#FFD700] hover:underline">
                Manage Orders →
              </Link>
            </div>
            {data.recentOrders.length === 0 ? (
              <p className="text-xs text-neutral-400">No orders placed yet.</p>
            ) : (
              <div className="divide-y divide-white/10 text-xs">
                {data.recentOrders.map((o) => (
                  <div key={o.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-sans font-semibold text-white">{o.order_ref}</div>
                      <div className="text-neutral-400">{o.customer_name}</div>
                    </div>
                    <div className="text-right">
                      <div className="font-sans text-[#FFD700]">{formatNaira(o.total_amount)}</div>
                      <div className="text-neutral-400">{o.order_status}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="p-6 rounded-xl bg-[#111111] border border-white/10 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-white">Recent Customer Reviews</h2>
              <Link to="/admin/reviews" className="text-xs text-[#FFD700] hover:underline">
                Moderate Reviews →
              </Link>
            </div>
            {data.recentReviews.length === 0 ? (
              <p className="text-xs text-neutral-400">No reviews submitted yet.</p>
            ) : (
              <div className="divide-y divide-white/10 text-xs">
                {data.recentReviews.map((r) => (
                  <div key={r.id} className="py-2.5 space-y-1">
                    <div className="flex justify-between">
                      <span className="font-semibold text-white">{r.customer_name} ({r.rating}★)</span>
                      <span className="capitalize text-[#FFD700]">{r.status}</span>
                    </div>
                    <p className="text-neutral-400 line-clamp-1">{r.comment}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
