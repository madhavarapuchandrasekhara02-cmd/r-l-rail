"use client";
import { useEffect, useState, useMemo } from 'react'
import { Truck, Eye, CheckCircle, Search, Filter, Calendar, MapPin, Phone, User, Package, ChevronRight, ChevronDown, ChevronUp, X, ExternalLink, MoreVertical, RefreshCw, AlertCircle, Printer, ArrowUpDown } from 'lucide-react'
import { getPackedWeight, TARE_WEIGHT } from '@/lib/weight'
import { trpc } from '@/providers/trpc'
import { downloadBulkLabels } from '@/lib/pdf'
import { toast } from 'sonner'
import { formatDate } from '@/lib/utils'

const STATUS_OPTIONS = [
  { value: 'Pending', label: 'Pending', color: 'bg-amber-50 text-amber-700 border-amber-200' },
  { value: 'Paid', label: 'Paid', color: 'bg-green-50 text-green-700 border-green-200' },
  { value: 'Packed', label: 'Packed', color: 'bg-orange-50 text-orange-700 border-orange-200' },
  { value: 'Shipped', label: 'Shipped', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  { value: 'Delivered', label: 'Delivered', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { value: 'Cancelled', label: 'Cancelled', color: 'bg-rose-50 text-rose-700 border-rose-200' },
  { value: 'Returned', label: 'Returned', color: 'bg-purple-50 text-purple-700 border-purple-200' },
  { value: 'RTO', label: 'RTO', color: 'bg-red-50 text-red-700 border-red-200' },
]

const SELECTABLE_STATUS_OPTIONS = STATUS_OPTIONS.filter(opt => opt.value !== 'Returned' && opt.value !== 'RTO')

export default function AdminOrders() {
  const [orders, setOrders] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedOrder, setSelectedOrder] = useState<any>(null)
  const [statusFilter, setStatusFilter] = useState('Paid')
  const [searchQuery, setSearchQuery] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [isSummaryOpen, setIsSummaryOpen] = useState(false)
  const [fromOrderNum, setFromOrderNum] = useState('')
  const [toOrderNum, setToOrderNum] = useState('')
  const [filterTab, setFilterTab] = useState<'date' | 'range'>('date')
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc')
  const [cancelConfirm, setCancelConfirm] = useState<{ id: string, orderNumber: string } | null>(null)

  const handleStatusChange = (orderId: string, newStatus: string) => {
    if (newStatus === 'Cancelled') {
      const order = orders.find(o => o.id === orderId);
      setCancelConfirm({ id: orderId, orderNumber: order?.order_number || 'Unknown' });
    } else {
      updateStatus(orderId, newStatus);
    }
  }

  const updateStatusMutation = trpc.order.updateStatus.useMutation()

  const { data: listData, refetch, isFetching } = trpc.order.list.useQuery({
    status: statusFilter || undefined,
    startDate: startDate || undefined,
    endDate: endDate || undefined,
    limit: 1000,
  })

  useEffect(() => {
    if (listData?.orders) {
      setOrders(listData.orders)
    }
  }, [listData])

  useEffect(() => {
    setLoading(isFetching)
  }, [isFetching])

  // Helper to securely trigger PDF downloads bypassing popup blockers & cookie limits on mobile
  const triggerLabelDownload = async (waybills: string[]) => {
    try {
      await downloadBulkLabels(waybills)
    } catch (err) {
      console.error('Download failed', err)
    }
  }

  async function fetchOrders() {
    await refetch()
  }

  async function updateStatus(orderId: string, newStatus: string) {
    setUpdatingId(orderId)
    try {
      const res = await updateStatusMutation.mutateAsync({
        id: orderId,
        status: newStatus as any
      })

      // Reload local state to synchronize
      await fetchOrders()

      // Update selectedOrder if it was active
      if (selectedOrder?.id === orderId) {
        setSelectedOrder((prev: any) => prev ? { ...prev, ...res.order } : res.order)
      }
      toast.success(`Order status updated to ${newStatus}`)
    } catch (err: any) {
      console.error(err)
      toast.error(err.message || 'Failed to update order status')
    } finally {
      setUpdatingId(null)
    }
  }

  const generatePrepSummaryPDF = async () => {
    try {
      const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib')
      const doc = await PDFDocument.create()
      const font = await doc.embedFont(StandardFonts.Helvetica)
      const fontBold = await doc.embedFont(StandardFonts.HelveticaBold)
      
      let page = doc.addPage([595.28, 841.89]) // A4
      const { width, height } = page.getSize()
      
      let y = height - 50 // starting margin from top
      
      // Header Banner Box
      page.drawRectangle({
        x: 40,
        y: y - 25,
        width: width - 80,
        height: 60,
        color: rgb(0.98, 0.97, 0.95),
        borderColor: rgb(0.9, 0.77, 0.57),
        borderWidth: 1,
      })
      
      // Header Title
      page.drawText('ROOTS & LEAVES', { x: 55, y: y + 10, size: 18, font: fontBold, color: rgb(0.29, 0.21, 0.15) })
      page.drawText('Kitchen & Stock Preparation Summary', { x: 55, y: y - 10, size: 11, font: fontBold, color: rgb(0.7, 0.47, 0.26) })
      y -= 45
      
      // Filter details
      let filterText = `Generated: ${new Date().toLocaleDateString('en-IN')} ${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`
      if (startDate || endDate) {
        filterText += `   |   Dates: ${startDate || 'Any'} to ${endDate || 'Any'}`
      }
      if (fromOrderNum || toOrderNum) {
        filterText += `   |   Orders: RAL-${fromOrderNum || 'Min'} to RAL-${toOrderNum || 'Max'}`
      }
      page.drawText(filterText, { x: 50, y, size: 8, font: font, color: rgb(0.5, 0.5, 0.5) })
      y -= 15
      
      // Horizontal Rule
      page.drawLine({
        start: { x: 40, y },
        end: { x: width - 40, y },
        thickness: 0.8,
        color: rgb(0.9, 0.77, 0.57)
      })
      y -= 25
      
      // Section 1: Total Stock to Prepare (Aggregated)
      page.drawText('TOTAL STOCK TO PREPARE', { x: 50, y: y + 2, size: 11, font: fontBold, color: rgb(0.29, 0.21, 0.15) })
      y -= 15
      
      const items = Object.entries(bottleAggregation)
      if (items.length === 0) {
        page.drawText('No items to prepare.', { x: 60, y, size: 10, font: font, color: rgb(0.4, 0.4, 0.4) })
        y -= 20
      } else {
        // Table Header
        page.drawRectangle({
          x: 50,
          y: y - 5,
          width: width - 100,
          height: 18,
          color: rgb(0.96, 0.95, 0.92)
        })
        page.drawText('Product Description', { x: 60, y: y - 1, size: 8.5, font: fontBold, color: rgb(0.29, 0.21, 0.15) })
        page.drawText('Qty Required', { x: 320, y: y - 1, size: 8.5, font: fontBold, color: rgb(0.29, 0.21, 0.15) })
        page.drawText('Est. Weight', { x: 440, y: y - 1, size: 8.5, font: fontBold, color: rgb(0.29, 0.21, 0.15) })
        y -= 22

        for (const [key, data] of items as any) {
          if (y < 60) {
            page = doc.addPage([595.28, 841.89])
            y = height - 50
          }
          
          // Draw Row line
          page.drawLine({
            start: { x: 50, y: y + 10 },
            end: { x: width - 50, y: y + 10 },
            thickness: 0.5,
            color: rgb(0.95, 0.95, 0.95)
          })

          page.drawText(key, { x: 60, y, size: 9, font: font, color: rgb(0.2, 0.2, 0.2) })
          page.drawText(`${data.count} Units`, { x: 320, y, size: 9, font: fontBold, color: rgb(0.7, 0.47, 0.26) })
          page.drawText(`${((data.weight + TARE_WEIGHT) / 1000).toFixed(1)} Kg`, { x: 440, y, size: 8.5, font: font, color: rgb(0.5, 0.5, 0.5) })
          y -= 18
        }
      }
      y -= 15
      
      // Horizontal Rule
      page.drawLine({
        start: { x: 40, y },
        end: { x: width - 40, y },
        thickness: 0.8,
        color: rgb(0.9, 0.77, 0.57)
      })
      y -= 25
      
      // Section 2: Order-wise breakdown
      page.drawText('ORDER-WISE PRODUCT BREAKDOWN', { x: 50, y: y + 2, size: 11, font: fontBold, color: rgb(0.29, 0.21, 0.15) })
      y -= 20
      
      if (prepOrders.length === 0) {
        page.drawText('No orders to prepare.', { x: 60, y, size: 10, font: font, color: rgb(0.4, 0.4, 0.4) })
        y -= 20
      } else {
        for (const order of prepOrders) {
          // Check space for header + at least one item row (approx 45 points)
          if (y < 80) {
            page = doc.addPage([595.28, 841.89])
            y = height - 50
          }
          
          // Draw order row header background
          page.drawRectangle({
            x: 50,
            y: y - 4,
            width: width - 100,
            height: 18,
            color: rgb(0.96, 0.95, 0.92) // warm light grey
          })
          
          // Draw Order ID
          page.drawText(order.order_number || `RAL-${order.id.slice(0, 4)}`, { 
            x: 58, 
            y: y + 1, 
            size: 9, 
            font: fontBold, 
            color: rgb(0.29, 0.21, 0.15) 
          })
          
          // Draw Customer Name
          page.drawText(`Customer: ${order.customer_name || 'N/A'}`, { 
            x: 180, 
            y: y + 1, 
            size: 8.5, 
            font: fontBold, 
            color: rgb(0.4, 0.4, 0.4) 
          })
          
          y -= 22 // space under header
          
          // Draw vertical checklist items
          const items = order.order_items || []
          for (const item of items) {
            if (y < 60) {
              page = doc.addPage([595.28, 841.89])
              y = height - 50
            }
            
            // Draw Checkbox Box
            page.drawRectangle({
              x: 65,
              y: y,
              width: 8,
              height: 8,
              borderColor: rgb(0.5, 0.5, 0.5),
              borderWidth: 0.8,
            })
            
            // Draw Quantity "1 x"
            page.drawText(`${item.quantity} x`, { 
              x: 82, 
              y: y, 
              size: 8.5, 
              font: fontBold, 
              color: rgb(0.7, 0.47, 0.26) 
            })
            
            // Draw Product Name
            const labelText = `${item.product_name} (${item.variant_label || 'Standard'})`
            page.drawText(labelText, { 
              x: 110, 
              y: y, 
              size: 8.5, 
              font: font, 
              color: rgb(0.2, 0.2, 0.2) 
            })
            
            y -= 16 // line margin
          }
          
          y -= 10 // gap between order cards
        }
      }
      
      const pdfBytes = await doc.save()
      const blob = new Blob([pdfBytes] as any, { type: 'application/pdf' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `stock-preparation-summary-${new Date().toISOString().split('T')[0]}.pdf`
      a.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      console.error('Failed to generate summary PDF:', err)
      alert('Failed to generate PDF')
    }
  }

  const filteredOrders = orders.filter(o => {
    const matchesSearch = 
      o.order_number?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      o.customer_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      o.customer_phone?.includes(searchQuery)

    if (!matchesSearch) return false

    if (fromOrderNum || toOrderNum) {
      const numStr = o.order_number?.replace(/[^0-9]/g, '')
      if (!numStr) return false
      const num = parseInt(numStr, 10)
      if (fromOrderNum) {
        const min = parseInt(fromOrderNum, 10)
        if (!isNaN(min) && num < min) return false
      }
      if (toOrderNum) {
        const max = parseInt(toOrderNum, 10)
        if (!isNaN(max) && num > max) return false
      }
    }

    return true
  })

  const sortedOrders = useMemo(() => {
    return [...filteredOrders].sort((a, b) => {
      const dateA = new Date(a.created_at || 0).getTime()
      const dateB = new Date(b.created_at || 0).getTime()
      return sortOrder === 'asc' ? dateA - dateB : dateB - dateA
    })
  }, [filteredOrders, sortOrder])

  // Filter for orders that need to be prepared (Paid)
  const prepOrders = sortedOrders.filter(o => o.status === 'Paid')

  // Group and count bottles across the prep orders
  const bottleAggregation = prepOrders.reduce((acc: {[key: string]: { count: number; weight: number }}, order) => {
    order.order_items?.forEach((item: any) => {
      const key = `${item.product_name} (${item.variant_label || 'Standard'})`
      
      // Calculate weight based on variant name or defaults
      const itemWeight = getPackedWeight(item.variant_label || '')
      
      const totalItemWeight = itemWeight * item.quantity
      
      if (!acc[key]) {
        acc[key] = { count: 0, weight: 0 }
      }
      acc[key].count += item.quantity
      acc[key].weight += totalItemWeight
    })
    return acc
  }, {})
  return (
    <div className="space-y-6 sm:space-y-8 animate-in fade-in duration-700 pb-10 px-4 sm:px-0">
      {/* Header */}
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-6 mt-4 sm:mt-0">
        <div>
          <h1 className="text-3xl font-bold text-[#4A3525] mb-1">Order Management</h1>
          <p className="text-[#B37943] font-medium tracking-wide uppercase text-[10px]">
            Oversee fulfillment and track customer happiness
          </p>
        </div>
      </header>

      {/* Controls Bar: Calendar Filters & Batch Print */}
      <div className="bg-white border border-[#E5C492] rounded-2xl md:rounded-[2rem] p-4 md:p-5 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-5 shadow-sm">
        
        {/* Toggle buttons for Mobile View only */}
        <div className="flex border border-[#E5C492] p-1 rounded-xl bg-[#FAF9F6] md:hidden w-full">
          <button
            onClick={() => setFilterTab('date')}
            type="button"
            className={`flex-1 py-2 text-[10px] font-bold uppercase tracking-wider rounded-lg text-center transition-all ${filterTab === 'date' ? 'bg-[#4A3525] text-white shadow-sm' : 'text-[#B37943]'}`}
          >
            Date Span
          </button>
          <button
            onClick={() => setFilterTab('range')}
            type="button"
            className={`flex-1 py-2 text-[10px] font-bold uppercase tracking-wider rounded-lg text-center transition-all ${filterTab === 'range' ? 'bg-[#4A3525] text-white shadow-sm' : 'text-[#B37943]'}`}
          >
            Order Range
          </button>
        </div>

        <div className={`flex-wrap items-center gap-4 w-full md:w-auto ${filterTab === 'date' ? 'flex' : 'hidden md:flex'}`}>
          <div className="flex items-center gap-2">
            <Calendar className="w-5 h-5 text-[#B37943]" />
            <span className="text-xs font-bold text-[#4A3525] uppercase tracking-wider">Date Span:</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr_auto] items-stretch md:items-center gap-2 w-full md:w-auto">
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="bg-[#FAF9F6] border border-[#E5C492] rounded-xl px-3 py-2 text-xs font-bold text-[#4A3525] focus:outline-none focus:ring-2 focus:ring-[#B37943]/20 cursor-pointer w-full text-center min-w-0"
            />
            <span className="text-xs text-[#B37943] font-bold px-1 text-center">to</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="bg-[#FAF9F6] border border-[#E5C492] rounded-xl px-3 py-2 text-xs font-bold text-[#4A3525] focus:outline-none focus:ring-2 focus:ring-[#B37943]/20 cursor-pointer w-full text-center min-w-0"
            />
            {(startDate || endDate) && (
              <button
                onClick={() => {
                  setStartDate('')
                  setEndDate('')
                }}
                className="py-2.5 bg-rose-50 text-rose-600 rounded-xl border border-rose-100 hover:bg-rose-100 transition-colors flex items-center justify-center gap-2 text-xs font-bold uppercase tracking-widest md:p-2"
                title="Clear Dates"
              >
                <X className="w-4 h-4" /> <span className="md:hidden">Clear Span</span>
              </button>
            )}
          </div>
        </div>
        
        {/* Order Range Filter */}
        <div className={`flex-wrap items-center gap-4 w-full md:w-auto border-t md:border-t-0 md:border-l border-[#E5C492]/60 pt-4 md:pt-0 md:pl-4 ${filterTab === 'range' ? 'flex' : 'hidden md:flex'}`}>
          <div className="flex items-center gap-2">
            <Package className="w-5 h-5 text-[#B37943]" />
            <span className="text-xs font-bold text-[#4A3525] uppercase tracking-wider">Order Range:</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr_auto] items-stretch md:items-center gap-2 w-full md:w-auto">
            <input
              type="number"
              placeholder=""
              value={fromOrderNum}
              onChange={(e) => setFromOrderNum(e.target.value)}
              className="bg-[#FAF9F6] border border-[#E5C492] rounded-xl px-3 py-2 text-xs font-bold text-[#4A3525] focus:outline-none focus:ring-2 focus:ring-[#B37943]/20 w-full text-center md:w-28 min-w-0"
            />
            <span className="text-xs text-[#B37943] font-bold px-1 text-center">to</span>
            <input
              type="number"
              placeholder=""
              value={toOrderNum}
              onChange={(e) => setToOrderNum(e.target.value)}
              className="bg-[#FAF9F6] border border-[#E5C492] rounded-xl px-3 py-2 text-xs font-bold text-[#4A3525] focus:outline-none focus:ring-2 focus:ring-[#B37943]/20 w-full text-center md:w-28 min-w-0"
            />
            {(fromOrderNum || toOrderNum) && (
              <button
                onClick={() => {
                  setFromOrderNum('')
                  setToOrderNum('')
                }}
                className="py-2.5 bg-rose-50 text-rose-600 rounded-xl border border-rose-100 hover:bg-rose-100 transition-colors flex items-center justify-center gap-2 text-xs font-bold uppercase tracking-widest md:p-2"
                title="Clear Range"
              >
                <X className="w-4 h-4" /> <span className="md:hidden">Clear Range</span>
              </button>
            )}
          </div>
        </div>

        {/* Sort Order Toggle */}
        <div className="flex items-center justify-between md:justify-end gap-2.5 border-t md:border-t-0 md:border-l border-[#E5C492]/60 pt-4 md:pt-0 md:pl-4 w-full md:w-auto">
          <div className="flex items-center gap-2">
            <ArrowUpDown className="w-5 h-5 text-[#B37943]" />
            <span className="text-xs font-bold text-[#4A3525] uppercase tracking-wider">Sort:</span>
          </div>
          <button
            onClick={() => setSortOrder(prev => prev === 'asc' ? 'desc' : 'asc')}
            type="button"
            className="px-4 py-2.5 bg-[#FAF9F6] border border-[#E5C492] text-[#4A3525] hover:bg-[#FAF3E8] rounded-xl text-[10px] font-bold uppercase tracking-wider transition-all active:scale-[0.98] shadow-sm flex items-center gap-1.5"
          >
            {sortOrder === 'asc' ? 'Oldest' : 'Newest'}
          </button>
        </div>
      </div>

      {/* Stock Prep Aggregator */}
      {filteredOrders.length > 0 && (
        <div className="bg-[#FAF9F6] border border-[#E5C492] rounded-2xl sm:rounded-3xl p-3 sm:p-6 shadow-sm space-y-3 sm:space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 sm:pb-3 border-b border-[#E5C492]/30 sm:border-b-0">
            <div 
              className="flex items-center justify-between sm:justify-start gap-2.5 cursor-pointer group select-none flex-1"
              onClick={() => setIsSummaryOpen(!isSummaryOpen)}
            >
              <div className="flex items-center gap-1.5 sm:gap-2">
                <Package className="w-4 h-4 sm:w-5 h-5 text-[#B37943]" />
                <span className="text-[11px] sm:text-sm font-bold text-[#4A3525] uppercase tracking-wider font-sans group-hover:text-[#B37943] transition-colors">Kitchen & Stock Preparation Summary</span>
              </div>
              <div className="flex items-center gap-2 sm:ml-4">
                <span className="text-[9px] sm:text-[10px] bg-[#B37943]/10 text-[#4A3525] font-extrabold uppercase px-2 py-0.5 sm:px-3 sm:py-1 rounded-full border border-[#E5C492]">
                  {prepOrders.length} Orders
                </span>
                <div className="text-[#B37943] group-hover:text-[#4A3525] transition-colors">
                  {isSummaryOpen ? <ChevronUp className="w-4 h-4 sm:w-5 h-5" /> : <ChevronDown className="w-4 h-4 sm:w-5 h-5" />}
                </div>
              </div>
            </div>
            
            <button
              onClick={(e) => {
                e.stopPropagation()
                generatePrepSummaryPDF()
              }}
              className="w-full sm:w-auto flex items-center justify-center gap-1.5 bg-[#B37943] hover:bg-[#4A3525] text-white transition-all px-4 py-2.5 rounded-xl text-[10px] font-bold uppercase tracking-widest shadow-sm active:scale-[0.98]"
            >
              <Printer className="w-3.5 h-3.5" /> Summary PDF
            </button>
          </div>
          
          {isSummaryOpen && (
            <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-4 pt-2 border-t border-[#E5C492]/50 animate-in fade-in slide-in-from-top-2 duration-300">
              {Object.entries(bottleAggregation).map(([key, data]: any) => (
                <div key={key} className="bg-white border border-[#E5C492] rounded-xl sm:rounded-2xl p-2.5 sm:p-4 flex flex-col justify-between hover:shadow-md transition-shadow">
                  <span className="text-[10px] sm:text-xs font-bold text-[#4A3525] leading-tight mb-1 sm:mb-2">{key}</span>
                  <div className="flex items-baseline justify-between mt-auto gap-1">
                    <span className="text-base sm:text-2xl font-black text-[#B37943]">{data.count} <span className="text-[9px] sm:text-xs font-bold text-[#4A3525]">Units</span></span>
                    <span className="text-[8px] sm:text-[10px] font-bold text-gray-500 uppercase">Est: {((data.weight + TARE_WEIGHT) / 1000).toFixed(1)} Kg</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Status Filter Bar */}
      <div className="bg-white border border-[#E5C492] p-1.5 rounded-2xl shadow-sm flex items-center justify-start md:justify-center gap-2 overflow-x-auto no-scrollbar w-full">
        <button 
          onClick={() => setStatusFilter('')}
          className={`px-4 py-2 text-[10px] font-bold uppercase tracking-widest rounded-xl transition-all flex-shrink-0 ${statusFilter === '' ? 'bg-[#4A3525] text-white shadow-lg' : 'text-[#B37943] hover:text-[#4A3525]'}`}
        >
          All Logs
        </button>
        {['Pending', 'Paid', 'Packed', 'Shipped', 'Delivered', 'Cancelled', 'Returned', 'RTO'].map(status => (
          <button 
            key={status}
            onClick={() => setStatusFilter(status)}
            className={`px-4 py-2 text-[10px] font-bold uppercase tracking-widest rounded-xl transition-all flex-shrink-0 ${statusFilter === status ? 'bg-[#4A3525] text-white shadow-lg' : 'text-[#B37943] hover:text-[#4A3525]'}`}
          >
            {status}
          </button>
        ))}
      </div>

      {/* Search Bar */}
      <div className="relative group">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 sm:w-5 sm:h-5 text-[#B37943] group-focus-within:text-[#4A3525] transition-colors" />
        <input
          type="text"
          placeholder="Search by order number, customer name, or phone..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full pl-10 sm:pl-14 pr-4 sm:pr-6 py-3 sm:py-4 bg-white border border-[#E5C492] rounded-xl sm:rounded-2xl text-xs sm:text-sm focus:outline-none focus:ring-4 focus:ring-[#B37943]/5 transition-all shadow-sm"
        />
      </div>

      {/* Mobile Card View (hidden on lg) */}
      <div className="lg:hidden space-y-4 max-h-[80vh] overflow-y-auto no-scrollbar pb-10">
        {loading ? (
          <div className="py-20 text-center">
             <div className="w-10 h-10 border-4 border-[#B37943] border-t-transparent rounded-full animate-spin mx-auto mb-4" />
             <p className="text-[#B37943] font-medium">Fetching orders...</p>
          </div>
        ) : sortedOrders.length === 0 ? (
          <div className="bg-white rounded-3xl p-10 text-center border border-[#E5C492]">
            <AlertCircle className="w-10 h-10 text-[#B37943] mx-auto mb-3 opacity-20" />
            <p className="text-lg font-bold text-[#4A3525]">No orders found</p>
            <p className="text-xs text-[#B37943]">Try adjusting your search or filters.</p>
          </div>
        ) : (
          sortedOrders.map(order => (
            <div key={order.id} className="bg-white rounded-xl border border-[#E5C492] p-3 shadow-sm active:scale-[0.98] transition-transform">
              <div className="flex justify-between items-center mb-2">
                <div>
                  <h3 className="text-sm font-bold text-[#4A3525]">{order.order_number}</h3>
                  <p className="text-[9px] text-[#B37943] uppercase font-bold tracking-tighter">{formatDate(order.created_at)}</p>
                </div>
                <div className="flex items-center gap-3">
                   <select 
                    value={order.status}
                    onChange={(e) => handleStatusChange(order.id, e.target.value)}
                    disabled={updatingId === order.id}
                    className={`text-[8px] font-bold uppercase tracking-widest px-2 py-1 rounded border focus:outline-none appearance-none cursor-pointer text-center ${
                      STATUS_OPTIONS.find(s => s.value === order.status)?.color || 'bg-[#F0E6D9]'
                    }`}
                  >
                    {SELECTABLE_STATUS_OPTIONS.map(opt => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </div>
              </div>
              
              <div className="flex items-center justify-between pt-2 border-t border-[#FAF9F6]">
                <div>
                  <p className="text-xs font-bold text-[#4A3525] truncate max-w-[150px]">{order.customer_name}</p>
                  <p className="text-[9px] text-[#B37943]">{order.customer_phone}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm font-black text-[#4A3525]">₹{order.total}</span>
                  <button 
                    onClick={() => setSelectedOrder(order)}
                    className="p-2 bg-[#FAF9F6] text-[#4A3525] rounded-lg border border-[#E5C492] hover:bg-[#E5C492] transition-colors flex items-center justify-center"
                    title="View Protocol"
                  >
                    <Eye className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Desktop Table View (hidden on small screens) */}
      <div className="hidden lg:block bg-white rounded-[2rem] border border-[#E5C492] shadow-2xl shadow-[#4A3525]/5 overflow-hidden max-h-[800px] overflow-y-auto no-scrollbar">
        <div className="min-w-full">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#FAF9F6]/50 border-b border-[#E5C492]">
                <th className="px-8 py-5 text-[10px] font-bold text-[#B37943] uppercase tracking-[0.2em]">Manifest ID</th>
                <th className="px-8 py-5 text-[10px] font-bold text-[#B37943] uppercase tracking-[0.2em]">Customer</th>
                <th className="px-8 py-5 text-[10px] font-bold text-[#B37943] uppercase tracking-[0.2em]">Transaction</th>
                <th className="px-8 py-5 text-[10px] font-bold text-[#B37943] uppercase tracking-[0.2em]">Status Control</th>
                <th className="px-8 py-5 text-right"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#FAF9F6]">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-8 py-24 text-center">
                    <div className="w-10 h-10 border-4 border-[#B37943] border-t-transparent rounded-full animate-spin mx-auto mb-4" />
                    <p className="text-[#B37943] italic font-medium">Synchronizing with central archive...</p>
                  </td>
                </tr>
              ) : sortedOrders.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-8 py-24 text-center">
                    <p className="text-xl font-bold text-[#4A3525] mb-1">Archive Empty</p>
                    <p className="text-xs text-[#B37943]">The current parameters yielded no records.</p>
                  </td>
                </tr>
              ) : (
                sortedOrders.map((order) => (
                  <tr key={order.id} className="group hover:bg-[#FAF9F6]/30 transition-all duration-300">
                    <td className="px-8 py-5">
                      <div className="flex flex-col">
                        <span className="text-sm font-bold text-[#4A3525] group-hover:text-[#B37943] transition-colors">{order.order_number}</span>
                        <span className="text-[10px] font-bold text-[#B37943] uppercase tracking-widest mt-1.5 flex items-center gap-1.5">
                          <Calendar className="w-3 h-3" /> {formatDate(order.created_at)}
                        </span>
                      </div>
                    </td>
                    <td className="px-8 py-5">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 bg-[#FAF9F6] rounded-xl flex items-center justify-center text-[#B37943] group-hover:scale-110 transition-transform">
                          <User className="w-4.5 h-4.5" />
                        </div>
                        <div className="flex flex-col">
                          <span className="text-xs font-bold text-[#4A3525]">{order.customer_name}</span>
                          <span className="text-[10px] text-[#B37943]">{order.customer_phone}</span>
                        </div>
                      </div>
                    </td>
                    <td className="px-8 py-5">
                      <span className="text-base font-bold text-[#4A3525]">₹{order.total}</span>
                    </td>
                    <td className="px-8 py-5">
                      <div className="relative inline-block">
                        <select 
                          value={order.status}
                          onChange={(e) => handleStatusChange(order.id, e.target.value)}
                          disabled={updatingId === order.id}
                          className={`text-[10px] font-bold uppercase tracking-widest px-4 py-2 rounded-xl border focus:outline-none appearance-none cursor-pointer hover:shadow-md transition-all pr-8 ${
                            STATUS_OPTIONS.find(s => s.value === order.status)?.color || 'bg-[#F0E6D9]'
                          }`}
                        >
                          {SELECTABLE_STATUS_OPTIONS.map(opt => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                          ))}
                        </select>
                        <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-current opacity-50">
                           {updatingId === order.id ? <RefreshCw className="w-3 h-3 animate-spin" /> : <ChevronRight className="w-3 h-3 rotate-90" />}
                        </div>
                      </div>
                    </td>
                    <td className="px-8 py-5 text-right">
                      <button
                        onClick={() => setSelectedOrder(order)}
                        className="p-3 bg-white text-[#B37943] hover:text-[#4A3525] border border-[#E5C492] rounded-2xl shadow-sm transition-all group-hover:bg-[#FAF9F6] group-hover:shadow-md hover:scale-110"
                      >
                        <Eye className="w-5 h-5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Order Details Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-[#4A3525]/60 backdrop-blur-sm" onClick={() => setSelectedOrder(null)} />
          
          <div className="relative w-full max-w-2xl bg-[#FAF9F6] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-200 border border-[#E5C492]">
            {/* Modal Header */}
            <div className="px-5 py-4 flex flex-col gap-2 border-b border-[#E5C492] bg-white">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <h2 className="text-lg font-bold text-[#4A3525]">{selectedOrder.order_number}</h2>
                  <select 
                    value={selectedOrder.status}
                    onChange={(e) => handleStatusChange(selectedOrder.id, e.target.value)}
                    className={`text-[9px] font-bold uppercase tracking-widest px-2 py-1 rounded border focus:outline-none appearance-none cursor-pointer ${
                      STATUS_OPTIONS.find(s => s.value === selectedOrder.status)?.color || 'bg-white'
                    }`}
                  >
                    {[...SELECTABLE_STATUS_OPTIONS, ...(['Returned', 'RTO', 'Delivered'].includes(selectedOrder.status) ? [{ value: selectedOrder.status, label: selectedOrder.status }] : [])].map(opt => (
                      <option key={opt.value} value={opt.value} disabled={['Returned', 'RTO', 'Delivered'].includes(opt.value)}>{opt.label}</option>
                    ))}
                  </select>
                </div>
                <button
                  onClick={() => setSelectedOrder(null)}
                  className="w-8 h-8 flex items-center justify-center bg-white rounded-lg text-[#4A3525] border border-[#E5C492] hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 transition-colors shadow-sm cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-[9px] text-[#B37943] font-bold tracking-widest uppercase">
                Customer Ordered: {
                  (() => {
                    const d = new Date(selectedOrder.created_at);
                    return `${d.getDate().toString().padStart(2, '0')}/${(d.getMonth()+1).toString().padStart(2, '0')}/${d.getFullYear()} ${d.toLocaleTimeString()}`;
                  })()
                }
              </p>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {/* Customer & Shipping Info - Ultra Compact */}
              <div className="bg-white p-4 rounded-xl border border-[#E5C492] shadow-sm space-y-3">
                <div className="flex items-start gap-3">
                  <User className="w-4 h-4 text-[#B37943] mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#4A3525] truncate">{selectedOrder.customer_name}</p>
                    <p className="text-xs text-[#4A3525] truncate">{selectedOrder.customer_phone}</p>
                  </div>
                </div>
                <div className="w-full h-px bg-[#FAF9F6]"></div>
                <div className="flex items-start gap-3">
                  <MapPin className="w-4 h-4 text-[#B37943] mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#4A3525] leading-snug">{selectedOrder.address}</p>
                    <p className="text-[10px] text-[#B37943] font-medium mt-0.5">{selectedOrder.city}, {selectedOrder.state} - {selectedOrder.pincode}</p>
                  </div>
                </div>
              </div>

              {/* Order Items */}
              <div className="bg-white rounded-xl border border-[#E5C492] overflow-hidden shadow-sm">
                <div className="divide-y divide-[#FAF9F6]">
                  {(selectedOrder.order_items || []).map((item: any) => (
                    <div key={item.id} className="p-3 sm:px-4 flex items-center justify-between hover:bg-[#FAF9F6]/20 transition-colors">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 bg-[#FAF9F6] rounded-lg flex items-center justify-center text-[#B37943] border border-[#E5C492] shrink-0">
                          <Package className="w-4 h-4 opacity-40" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#4A3525] line-clamp-1">{item.product_name}</p>
                          <p className="text-[9px] text-[#B37943] font-bold uppercase tracking-widest mt-0.5">{item.variant_label} • {item.quantity} Units</p>
                        </div>
                      </div>
                      <p className="text-sm font-bold text-[#4A3525] ml-2 shrink-0">₹{item.price * item.quantity}</p>
                    </div>
                  ))}
                </div>
                <div className="px-4 py-3 bg-[#FAF9F6]/80 flex items-center justify-between border-t border-[#E5C492]">
                  <span className="text-[10px] font-bold text-[#B37943] uppercase tracking-widest">Total</span>
                  <p className="text-lg font-black text-[#4A3525]">₹{selectedOrder.total}</p>
                </div>
              </div>

              {/* Action & Shipment Section */}
              {selectedOrder.shipments && selectedOrder.shipments.length > 0 && (
                <div className="bg-white p-3 sm:p-4 rounded-xl border border-[#E5C492] flex flex-row items-center justify-between gap-3 shadow-sm">
                  <div className="flex items-center gap-2 min-w-0">
                      <div className="w-8 h-8 bg-blue-50 text-blue-600 rounded-lg flex items-center justify-center border border-blue-100 shrink-0">
                        <Truck className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[9px] font-bold text-[#B37943] uppercase tracking-widest mb-0.5">Waybill</p>
                        <p className="text-xs font-bold text-[#4A3525] truncate">{selectedOrder.shipments[0].waybill}</p>
                      </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button 
                      onClick={() => triggerLabelDownload([selectedOrder.shipments[0].waybill])}
                      className="px-3 sm:px-4 py-2 bg-[#B37943] text-white font-bold rounded-lg hover:bg-[#96612F] transition-colors flex items-center justify-center gap-1.5 uppercase tracking-widest text-[9px] shadow-sm cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" /> <span className="hidden sm:inline">Print</span>
                    </button>
                    {selectedOrder.shipments[0].tracking_url && (
                      <a 
                        href={selectedOrder.shipments[0].tracking_url} 
                        target="_blank" 
                        rel="noreferrer"
                        className="px-3 sm:px-4 py-2 bg-white text-[#4A3525] font-bold rounded-lg border border-[#E5C492] hover:bg-[#FAF9F6] transition-colors flex items-center justify-center gap-1.5 uppercase tracking-widest text-[9px] shadow-sm"
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> <span className="hidden sm:inline">Track</span>
                      </a>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {cancelConfirm && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-white rounded-[2rem] max-w-md w-full overflow-hidden shadow-2xl animate-in fade-in zoom-in duration-200">
            <div className="p-8 text-center space-y-4 bg-gradient-to-b from-rose-50/50 to-white">
              <div className="mx-auto w-16 h-16 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mb-6 shadow-sm">
                <AlertCircle className="w-8 h-8" />
              </div>
              <h2 className="text-2xl font-serif text-[#4A3525]">Cancel Order {cancelConfirm.orderNumber}?</h2>
              <p className="text-[#B37943] text-sm leading-relaxed">
                Are you sure you want to cancel this order? This action <strong className="text-rose-600">cannot be undone</strong>. 
                If a shipping label has already been generated, please go to your Delhivery Partner Portal to cancel the delivery in order to get your shipping charge refunded.
              </p>
            </div>
            <div className="p-4 bg-[#FAF9F6] border-t border-[#E5C492]/20 flex gap-3">
              <button
                onClick={() => setCancelConfirm(null)}
                className="flex-1 px-4 py-3.5 bg-white border border-[#E5C492] text-[#4A3525] rounded-xl font-bold uppercase tracking-wider text-[10px] hover:bg-[#FAF3E8] transition-colors"
              >
                No, Keep Order
              </button>
              <button
                onClick={() => {
                  updateStatus(cancelConfirm.id, 'Cancelled')
                  setCancelConfirm(null)
                }}
                className="flex-1 px-4 py-3.5 bg-rose-600 text-white rounded-xl font-bold uppercase tracking-wider text-[10px] hover:bg-rose-700 transition-colors shadow-md shadow-rose-600/20"
              >
                Yes, Cancel Order
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}


