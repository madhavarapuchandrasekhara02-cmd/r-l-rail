"use client";
import Link from 'next/link';
import { TrendingUp, Clock, ShoppingCart, ArrowRight, PackageCheck, Truck, ShieldCheck } from 'lucide-react'
import { trpc } from '@/providers/trpc'

export default function AdminDashboard() {
  const { data, isLoading } = trpc.order.getDashboardData.useQuery()

  const currentMonthName = new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' })

  const kpis = {
    monthSales: data?.monthSales || 0,
    monthOrders: data?.monthOrders || 0,
    totalSales: data?.totalSales || 0,
    totalOrders: data?.totalOrders || 0,
    pendingOrders: data?.pendingOrders || 0,
    completionRate: data?.completionRate ?? 100,
    returnRate: data?.returnRate ?? '0.0',
    carrierSplit: data?.carrierSplit || { delhivery: 0, manualDtdc: 0, total: 0 },
  }

  const recentOrders = data?.recentOrders || []
  const loading = isLoading

  return (
    <div className="space-y-6 sm:space-y-8 animate-in fade-in duration-700 max-w-7xl mx-auto">
      {/* Header Bar */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-serif text-[#4A3525] mb-1">Business Overview</h1>
          <p className="text-[#B37943] font-medium tracking-wide uppercase text-[10px] sm:text-xs">
            Operational Health • {currentMonthName}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-xl border border-[#E5C492] shadow-sm">
            <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
            <span className="text-[10px] font-bold text-[#4A3525] uppercase tracking-wider">Live System Active</span>
          </div>

          <Link
            href="/pack-and-ship"
            className="h-9 px-4 bg-[#B37943] text-white hover:bg-[#96612F] rounded-xl text-[10px] font-bold uppercase tracking-wider transition-all flex items-center gap-1.5 shadow-sm active:scale-95"
          >
            <PackageCheck className="w-3.5 h-3.5" /> Pack & Ship
          </Link>
        </div>
      </header>

      {/* Top KPI Cards Grid — 4 Columns on Desktop, 2 on Tablet, 1 on Mobile */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        {/* Card 1: THIS MONTH SALES */}
        <div className="bg-white rounded-2xl border border-[#E5C492] p-5 shadow-xl shadow-[#4A3525]/5 relative overflow-hidden group">
          <div className="absolute -top-10 -right-10 w-24 h-24 bg-[#B37943]/5 rounded-full group-hover:scale-110 transition-transform duration-500" />
          <div className="flex items-center justify-between mb-4">
            <div className="w-10 h-10 bg-[#B37943]/10 rounded-xl flex items-center justify-center text-[#B37943]">
              <TrendingUp className="w-5 h-5" />
            </div>
            <span className="text-[9px] font-bold text-[#B37943] uppercase tracking-widest bg-[#FAF9F6] px-2.5 py-1 rounded-full border border-[#E5C492]">
              {new Date().toLocaleDateString('en-US', { month: 'short' }).toUpperCase()} REVENUE
            </span>
          </div>
          <p className="text-[10px] font-bold text-[#B37943] uppercase tracking-wider mb-1">This Month Sales</p>
          <p className="text-2xl sm:text-3xl font-serif text-[#4A3525]">₹{kpis.monthSales.toLocaleString('en-IN')}</p>
          <p className="text-[10px] text-[#8B7355] mt-2 flex items-center gap-1">
            Lifetime: <span className="font-semibold text-[#4A3525]">₹{kpis.totalSales.toLocaleString('en-IN')}</span>
          </p>
        </div>

        {/* Card 2: THIS MONTH ORDERS */}
        <div className="bg-white rounded-2xl border border-[#E5C492] p-5 shadow-xl shadow-[#4A3525]/5 relative overflow-hidden group">
          <div className="absolute -top-10 -right-10 w-24 h-24 bg-[#B37943]/5 rounded-full group-hover:scale-110 transition-transform duration-500" />
          <div className="flex items-center justify-between mb-4">
            <div className="w-10 h-10 bg-[#B37943]/10 rounded-xl flex items-center justify-center text-[#B37943]">
              <ShoppingCart className="w-5 h-5" />
            </div>
            <span className="text-[9px] font-bold text-[#B37943] uppercase tracking-widest bg-[#FAF9F6] px-2.5 py-1 rounded-full border border-[#E5C492]">
              {new Date().toLocaleDateString('en-US', { month: 'short' }).toUpperCase()} ORDERS
            </span>
          </div>
          <p className="text-[10px] font-bold text-[#B37943] uppercase tracking-wider mb-1">This Month Volume</p>
          <p className="text-2xl sm:text-3xl font-serif text-[#4A3525]">{kpis.monthOrders} <span className="text-xs font-sans text-[#8B7355]">orders</span></p>
          <p className="text-[10px] text-[#8B7355] mt-2 flex items-center gap-1">
            Total All-Time: <span className="font-semibold text-[#4A3525]">{kpis.totalOrders}</span>
          </p>
        </div>

        {/* Card 3: ACTION REQUIRED */}
        <Link href="/pack-and-ship" className="block">
          <div className="bg-white rounded-2xl border border-[#E5C492] p-5 shadow-xl shadow-[#4A3525]/5 relative overflow-hidden group hover:border-[#B37943] transition-all cursor-pointer">
            <div className="absolute -top-10 -right-10 w-24 h-24 bg-rose-500/5 rounded-full group-hover:scale-110 transition-transform duration-500" />
            <div className="flex items-center justify-between mb-4">
              <div className="w-10 h-10 bg-amber-50 rounded-xl flex items-center justify-center text-amber-600">
                <Clock className="w-5 h-5" />
              </div>
              <span className={`text-[9px] font-bold uppercase tracking-widest px-2.5 py-1 rounded-full border ${
                kpis.pendingOrders > 0 ? 'bg-rose-50 text-rose-600 border-rose-200 animate-pulse' : 'bg-emerald-50 text-emerald-600 border-emerald-200'
              }`}>
                {kpis.pendingOrders > 0 ? 'ACTION REQUIRED' : 'ALL CLEAR'}
              </span>
            </div>
            <p className="text-[10px] font-bold text-[#B37943] uppercase tracking-wider mb-1">Pending Dispatch</p>
            <p className="text-2xl sm:text-3xl font-serif text-[#4A3525]">{kpis.pendingOrders} <span className="text-xs font-sans text-[#8B7355]">orders</span></p>
            <p className="text-[10px] text-[#B37943] mt-2 font-bold uppercase tracking-wider flex items-center gap-1">
              Dispatch Now <ArrowRight className="w-3 h-3" />
            </p>
          </div>
        </Link>

        {/* Card 4: LIFETIME REVENUE & VOLUME */}
        <div className="bg-white rounded-2xl border border-[#E5C492] p-5 shadow-xl shadow-[#4A3525]/5 relative overflow-hidden group">
          <div className="absolute -top-10 -right-10 w-24 h-24 bg-[#4A3525]/5 rounded-full group-hover:scale-110 transition-transform duration-500" />
          <div className="flex items-center justify-between mb-4">
            <div className="w-10 h-10 bg-[#4A3525]/10 rounded-xl flex items-center justify-center text-[#4A3525]">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <span className="text-[9px] font-bold text-[#4A3525] uppercase tracking-widest bg-[#FAF9F6] px-2.5 py-1 rounded-full border border-[#E5C492]">
              STORE BENCHMARK
            </span>
          </div>
          <p className="text-[10px] font-bold text-[#B37943] uppercase tracking-wider mb-1">Lifetime Store Revenue</p>
          <p className="text-2xl sm:text-3xl font-serif text-[#4A3525]">₹{kpis.totalSales.toLocaleString('en-IN')}</p>
          <p className="text-[10px] text-[#8B7355] mt-2">
            Completed Orders: <span className="font-semibold text-[#4A3525]">{kpis.totalOrders}</span>
          </p>
        </div>
      </div>

      {/* Split View — Recent Activity & Real Logistics Performance */}
      <div className="grid lg:grid-cols-5 gap-6">
        {/* Recent Orders Activity Feed (3 Columns) */}
        <div className="lg:col-span-3 bg-white rounded-2xl border border-[#E5C492] shadow-xl shadow-[#4A3525]/5 overflow-hidden">
          <div className="p-5 sm:p-6 pb-3 flex items-center justify-between border-b border-[#FAF3E8]">
            <div>
              <h2 className="text-lg sm:text-xl font-serif text-[#4A3525] mb-0.5">Recent Orders Stream</h2>
              <p className="text-[10px] text-[#B37943] font-bold tracking-wide uppercase">Real-Time Store Activity</p>
            </div>
            <Link href="/orders" className="text-[#B37943] hover:text-[#4A3525] transition-colors flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider">
              All Orders <ArrowRight className="w-3 h-3" />
            </Link>
          </div>

          <div className="p-3 sm:p-4">
            {loading ? (
              <div className="p-8 flex flex-col items-center justify-center gap-3 text-[#B37943]">
                <div className="w-6 h-6 border-2 border-[#B37943] border-t-transparent rounded-full animate-spin" />
                <p className="text-xs font-medium">Syncing database stream...</p>
              </div>
            ) : recentOrders.length === 0 ? (
              <div className="p-8 text-center text-[#B37943]">
                <p className="font-serif text-lg mb-0.5">No recent orders found</p>
                <p className="text-xs">Incoming orders will appear here automatically.</p>
              </div>
            ) : (
              <div className="space-y-2">
                {recentOrders.map((order: any) => (
                  <div key={order.id} className="p-3.5 bg-[#FAF9F6]/60 rounded-xl border border-[#FAF3E8] hover:border-[#E5C492] transition-all flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-[#4A3525] font-mono">{order.order_number}</span>
                        {order.status === 'Shipped' && (
                          <span className="text-[8px] font-bold uppercase tracking-wider px-2 py-0.2 bg-blue-50 text-blue-700 rounded-full border border-blue-100">
                            In Transit
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] text-[#B37943] truncate mt-0.5">{order.customer_name} • {order.city || 'India'}</p>
                    </div>

                    <div className="text-right flex-shrink-0">
                      <p className="text-xs font-bold text-[#4A3525]">₹{order.total}</p>
                      <span className={`inline-block text-[8px] font-bold uppercase tracking-widest px-2 py-0.5 rounded-full border mt-0.5 ${
                        order.status === 'Paid' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                        order.status === 'Packed' ? 'bg-amber-50 text-amber-700 border-amber-200' :
                        order.status === 'Shipped' ? 'bg-blue-50 text-blue-700 border-blue-200' :
                        order.status === 'Delivered' ? 'bg-teal-50 text-teal-700 border-teal-200' :
                        order.status === 'Cancelled' ? 'bg-rose-50 text-rose-700 border-rose-200' :
                        'bg-[#FAF3E8] text-[#8B7355] border-[#E5C492]'
                      }`}>
                        {order.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Real Logistics & Carrier Performance (2 Columns) */}
        <div className="lg:col-span-2 space-y-5">
          {/* Delivery Fulfillment Success Rate */}
          <div className="bg-white rounded-2xl border border-[#E5C492] p-5 sm:p-6 shadow-xl shadow-[#4A3525]/5">
            <div className="flex items-center justify-between mb-1">
              <h2 className="text-lg font-serif text-[#4A3525]">Delivery Performance</h2>
              <span className="text-[9px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200 uppercase tracking-wider">
                100% REAL DATA
              </span>
            </div>
            <p className="text-[10px] text-[#B37943] font-bold tracking-wide uppercase mb-5">
              {currentMonthName} Fulfillment Success
            </p>

            <div className="flex items-end justify-between mb-3">
              <span className="text-4xl sm:text-5xl font-serif text-[#4A3525]">{kpis.completionRate}%</span>
              <span className="text-[10px] font-bold text-[#8B7355] uppercase tracking-wider">
                Delivered / Dispatched
              </span>
            </div>

            <div className="w-full bg-[#FAF9F6] h-3 rounded-full overflow-hidden border border-[#E5C492]/40">
              <div className="bg-[#B37943] h-full rounded-full transition-all duration-1000" style={{ width: `${kpis.completionRate}%` }} />
            </div>
          </div>

          {/* RTO & Return Rate */}
          <div className="bg-white rounded-2xl border border-[#E5C492] p-5 sm:p-6 shadow-xl shadow-[#4A3525]/5">
            <div className="flex items-center justify-between mb-1">
              <h2 className="text-lg font-serif text-[#4A3525]">Return & RTO Rate</h2>
              <span className="text-[9px] font-bold text-[#B37943] bg-[#FAF9F6] px-2.5 py-1 rounded-full border border-[#E5C492] uppercase tracking-wider">
                {currentMonthName}
              </span>
            </div>
            <p className="text-[10px] text-[#B37943] font-bold tracking-wide uppercase mb-4">
              Percentage of RTO / Returned Shipments
            </p>

            <div className="flex items-end justify-between">
              <span className="text-4xl sm:text-5xl font-serif text-[#4A3525]">{kpis.returnRate}%</span>
              <span className="text-[10px] font-bold text-[#8B7355] uppercase tracking-wider bg-emerald-50 text-emerald-700 px-2 py-1 rounded-full border border-emerald-100">
                Industry Benchmark: &lt;1.5%
              </span>
            </div>
          </div>

          {/* Carrier Distribution Split */}
          <div className="bg-white rounded-2xl border border-[#E5C492] p-5 shadow-xl shadow-[#4A3525]/5">
            <h3 className="text-xs font-bold text-[#4A3525] uppercase tracking-wider mb-3 flex items-center gap-2">
              <Truck className="w-4 h-4 text-[#B37943]" /> Logistics Carrier Split
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 bg-blue-50/50 rounded-xl border border-blue-100 text-center">
                <p className="text-[10px] font-bold text-blue-800 uppercase tracking-wider">Delhivery API</p>
                <p className="text-xl font-bold text-blue-900 mt-0.5">{kpis.carrierSplit.delhivery}</p>
                <p className="text-[9px] text-blue-600">Waybills Booked</p>
              </div>

              <div className="p-3 bg-rose-50/50 rounded-xl border border-rose-100 text-center">
                <p className="text-[10px] font-bold text-rose-800 uppercase tracking-wider">Manual DTDC</p>
                <p className="text-xl font-bold text-rose-900 mt-0.5">{kpis.carrierSplit.manualDtdc}</p>
                <p className="text-[9px] text-rose-600">Manual Express</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
