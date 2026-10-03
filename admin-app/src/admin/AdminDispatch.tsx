"use client";
import { useEffect, useState, useMemo } from 'react'
import { trpc } from '@/providers/trpc'
import { getPackedWeight } from '@/lib/weight'
import { generateAlternativeCourierPDF } from '@/lib/alternative_pdf'
import { downloadBulkLabels } from '@/lib/pdf'
import { toast } from 'sonner'
import { jsPDF } from 'jspdf'
import {
  Truck,
  Printer,
  Calendar,
  CheckCircle2,
  AlertTriangle,
  Search,
  Loader,
  Check,
  Package,
  RefreshCw,
  AlertCircle,
  Clock,
  Boxes,
  ChevronDown,
  ChevronUp,
  Send,
  X,
  FileText,
  Download
} from 'lucide-react'

export default function AdminDispatch() {
  const isNewException = (order: any) => {
    if (!['Cancelled', 'RTO', 'Returned'].includes(order.status)) return false;
    return !order.is_viewed_exception;
  };

  const [loading, setLoading] = useState(true)
  const [orders, setOrders] = useState<any[]>([])
  const [shipments, setShipments] = useState<any[]>([])
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([])
  const [activeTab, setActiveTab] = useState<'new' | 'ready' | 'on_the_way' | 'delivered' | 'returned' | 'cancelled'>('new')
  const [searchQuery, setSearchQuery] = useState('')
  const [shipmentResults, setShipmentResults] = useState<any>(null)
  const [showResultsModal, setShowResultsModal] = useState(false)
  const [resultsData, setResultsData] = useState<any>(null)
  const [reshipModalData, setReshipModalData] = useState<{ id: string, orderNumber: string } | null>(null)
  
  // Pickup form
  const [showPickupModal, setShowPickupModal] = useState(false)
  const [pickupDate, setPickupDate] = useState(() => {
    const tomorrow = new Date()
    tomorrow.setDate(tomorrow.getDate() + 1)
    return tomorrow.toISOString().split('T')[0]
  })
  const [pickupTime, setPickupTime] = useState('14:00:00')
  const [expectedPkgCount, setExpectedPkgCount] = useState(1)
  const [rangeFrom, setRangeFrom] = useState('')
  const [rangeTo, setRangeTo] = useState('')

  // Alternative Courier states
  const [showAltDropdown, setShowAltDropdown] = useState(false)
  const [showPrintRangeModal, setShowPrintRangeModal] = useState(false)
  const [rangeModalTab, setRangeModalTab] = useState<'date' | 'order'>('date')
  const [rangeModalFromDate, setRangeModalFromDate] = useState('')
  const [rangeModalToDate, setRangeModalToDate] = useState('')
  const [rangeModalFromId, setRangeModalFromId] = useState('')
  const [rangeModalToId, setRangeModalToId] = useState('')

  // Manual dispatch modal states
  const [showManualDispatchModal, setShowManualDispatchModal] = useState(false)
  const [manualDispatchOrderId, setManualDispatchOrderId] = useState<string | null>(null)
  const [manualDispatchOrderNumber, setManualDispatchOrderNumber] = useState<string | null>(null)
  const [manualDispatchTracking, setManualDispatchTracking] = useState('')

  const generateLabelsMutation = trpc.dispatch.generateLabels.useMutation()
  const schedulePickupMutation = trpc.dispatch.schedulePickup.useMutation()
  const getWaybillsMutation = trpc.dispatch.getWaybills.useMutation()
  const markOrderDeliveredMutation = trpc.dispatch.markOrderDelivered.useMutation()
  const deleteOrderMutation = trpc.order.delete.useMutation()
  const reshipOrderMutation = trpc.dispatch.reshipOrder.useMutation()
  const markExceptionViewedMutation = trpc.order.markExceptionViewed.useMutation()

  const { data: listData, refetch: refetchOrders, isLoading: isLoadingOrders } = trpc.order.list.useQuery({ limit: 500 })
  const { data: shipmentsData, refetch: refetchShipments, isLoading: isLoadingShipments } = trpc.dispatch.getRecentShipments.useQuery()

  // Real-time counter for the UI relative time display
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 60000)
    return () => clearInterval(interval)
  }, [])

  useEffect(() => {
    if (listData?.orders) {
      const sorted = [...listData.orders].sort(
        (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      )
      setOrders(sorted)
    }
  }, [listData])

  useEffect(() => {
    if (shipmentsData) {
      const sorted = [...shipmentsData].sort(
        (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      )
      setShipments(sorted)
    }
  }, [shipmentsData])

  useEffect(() => {
    setLoading(isLoadingOrders || isLoadingShipments)
  }, [isLoadingOrders, isLoadingShipments])

  useEffect(() => {
    loadData()
    // Clean up any stray downloadToken cookies from browser storage on mount
    const cookies = document.cookie.split(';')
    cookies.forEach(cookie => {
      const name = cookie.split('=')[0].trim()
      if (name.startsWith('downloadToken_')) {
        document.cookie = `${name}=; Path=/; Max-Age=0`
      }
    })
  }, [])

  const { data: cronStatus } = trpc.dispatch.getCronSyncStatus.useQuery(undefined, {
    refetchInterval: 5 * 60 * 1000, // refresh every 5 minutes
    refetchOnWindowFocus: true, // MUST be true so it fetches immediately when returning to a sleeping browser tab
    refetchIntervalInBackground: true, // Force polling even if tab is in background
  })

  async function loadData() {
    await Promise.all([refetchOrders(), refetchShipments()])
    
    // Ghost Array Preventer: Clean up any IDs that just moved tabs
    setSelectedOrderIds(prev => {
      if (prev.length === 0) return prev
      // allOrdersList is not updated yet, but we will filter against the new orders array on the next render
      // Actually, since this is async, the best place to filter is inside a useEffect depending on allOrdersList.
      return prev
    })
  }

  // Group items by tabs
  const { actionOrders, awaitingOrders, inTransitOrders, deliveredOrders, returnedOrders, cancelledOrders, allOrdersList } = useMemo(() => {
    const q = searchQuery.toLowerCase()
    
    let allOrders = orders.map(o => {
      if (!o.shipments || o.shipments.length === 0) {
        const s = shipments?.filter((x: any) => x.order_id === o.id) || []
        return { ...o, shipments: s }
      }
      return o
    })

    // Default sorting FIFO (oldest first)
    allOrders.sort((a, b) => {
      const aNum = parseInt(a.order_number?.replace(/[^0-9]/g, '') || '0', 10)
      const bNum = parseInt(b.order_number?.replace(/[^0-9]/g, '') || '0', 10)
      return aNum - bNum
    })

    const filtered = allOrders.filter(o => {
      // 1. Search Query Filter
      if (q && !(
        o.customer_name?.toLowerCase().includes(q) ||
        o.order_number?.toLowerCase().includes(q) ||
        o.pincode?.includes(q) ||
        o.customer_phone?.includes(q)
      )) {
        return false;
      }
      
      // 2. Range Filter
      if (rangeFrom || rangeTo) {
        const oNum = parseInt(o.order_number?.replace(/[^0-9]/g, '') || '0', 10);
        const fromNum = rangeFrom ? parseInt(rangeFrom.replace(/[^0-9]/g, ''), 10) : 0;
        const toNum = rangeTo ? parseInt(rangeTo.replace(/[^0-9]/g, ''), 10) : 999999999;
        
        if (!isNaN(fromNum) && !isNaN(toNum)) {
          const start = Math.min(fromNum, toNum);
          const end = Math.max(fromNum, toNum);
          if (oNum < start || oNum > end) return false;
        }
      }

      return true;
    })

    const actionOrders = filtered.filter(o => o.status === 'Paid')
    const awaitingOrders = filtered.filter(o => o.status === 'Packed')
    
    // Sort In Transit, Delivered, and Exceptions NEWEST FIRST (bNum - aNum)
    const inTransitOrders = filtered.filter(o => o.status === 'Shipped').sort((a, b) => {
      const aNum = parseInt(a.order_number?.replace(/[^0-9]/g, '') || '0', 10)
      const bNum = parseInt(b.order_number?.replace(/[^0-9]/g, '') || '0', 10)
      return bNum - aNum
    })

    const deliveredOrders = filtered.filter(o => o.status === 'Delivered').sort((a, b) => {
      const aNum = parseInt(a.order_number?.replace(/[^0-9]/g, '') || '0', 10)
      const bNum = parseInt(b.order_number?.replace(/[^0-9]/g, '') || '0', 10)
      return bNum - aNum
    })
    
    const returnedOrders = filtered.filter(o => {
      if (o.status === 'Returned' || o.status === 'RTO') return true
      const s = o.shipments?.[0]
      if (!s) return false
      const status = (s.tracking_status || '').toLowerCase()
      return status.includes('undelivered') || status.includes('rto') || status.includes('exception')
    }).sort((a, b) => {
      const timeA = new Date(a.updated_at || a.created_at).getTime()
      const timeB = new Date(b.updated_at || b.created_at).getTime()
      if (timeA !== timeB) return timeB - timeA
      
      const aNum = parseInt(a.order_number?.replace(/[^0-9]/g, '') || '0', 10)
      const bNum = parseInt(b.order_number?.replace(/[^0-9]/g, '') || '0', 10)
      return bNum - aNum
    })

    const cancelledOrders = filtered.filter(o => o.status === 'Cancelled').sort((a, b) => {
      const timeA = new Date(a.updated_at || a.created_at).getTime()
      const timeB = new Date(b.updated_at || b.created_at).getTime()
      if (timeA !== timeB) return timeB - timeA
      
      const aNum = parseInt(a.order_number?.replace(/[^0-9]/g, '') || '0', 10)
      const bNum = parseInt(b.order_number?.replace(/[^0-9]/g, '') || '0', 10)
      return bNum - aNum
    })

    return { actionOrders, awaitingOrders, inTransitOrders, deliveredOrders, returnedOrders, cancelledOrders, allOrdersList: filtered }
  }, [orders, searchQuery, shipments, rangeFrom, rangeTo])

  const currentList = 
    activeTab === 'new' ? actionOrders :
    activeTab === 'ready' ? awaitingOrders :
    activeTab === 'on_the_way' ? inTransitOrders :
    activeTab === 'delivered' ? deliveredOrders :
    activeTab === 'returned' ? returnedOrders : cancelledOrders

  // Ghost Array Preventer
  useEffect(() => {
    setSelectedOrderIds(prev => {
      if (prev.length === 0) return prev
      const validIds = new Set(currentList.map(o => o.id))
      const filtered = prev.filter(id => validIds.has(id))
      return filtered.length === prev.length ? prev : filtered
    })
  }, [currentList])

  const toggleOrder = (id: string) => {
    setSelectedOrderIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
  }
  const toggleAll = () => {
    const availableOrders = currentList.filter(o => !o.pickup_date)
    setSelectedOrderIds(prev => prev.length === availableOrders.length && availableOrders.length > 0 ? [] : availableOrders.map(o => o.id))
  }



  const handleClearRangeSelect = () => {
    setRangeFrom('')
    setRangeTo('')
    setSelectedOrderIds([])
  }



  const getFormattedFilename = (prefix: string, extension: string) => {
    const now = new Date()
    const formatter = new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    })
    const parts = formatter.formatToParts(now)
    const partMap = Object.fromEntries(parts.map(p => [p.type, p.value]))
    return `${prefix}_${partMap.day}-${partMap.month}-${partMap.year}_${partMap.hour}.${partMap.minute}.${extension}`
  }

  // Helper to securely trigger PDF downloads bypassing popup blockers & cookie limits on mobile
  const triggerLabelDownload = async (waybills: string[], existingToastId?: string | number) => {
    if (!waybills || waybills.length === 0) return
    const token = Date.now().toString()
    
    const url = `/api/dispatch/labels?waybills=${waybills.join(',')}&download=true&downloadToken=${token}`
    
    const toastId = existingToastId || toast.loading('Compiling and downloading PDF labels...')
    
    // Calculate dynamic timeout: 90 seconds base + 3 seconds per label
    const dynamicTimeout = Math.max(90000, 60000 + (waybills.length * 3000))

    const iframe = document.createElement('iframe')
    iframe.style.display = 'none'
    iframe.src = url
    document.body.appendChild(iframe)
    
    // Poll the document.cookie until the download token cookie is completed or timeout is reached
    const checkInterval = setInterval(() => {
      const cookieName = `downloadToken_${token}=completed`
      if (document.cookie.includes(cookieName)) {
        clearInterval(checkInterval)
        clearTimeout(timeoutId)
        toast.success('Labels downloaded successfully!', { id: toastId })
        if (document.body.contains(iframe)) {
          document.body.removeChild(iframe)
        }
        // Clean up the cookie
        document.cookie = `downloadToken_${token}=; Path=/; Max-Age=0`
      }
    }, 500)

    // Dynamic failsafe timeout
    const timeoutId = setTimeout(() => {
      clearInterval(checkInterval)
      if (document.body.contains(iframe)) {
        document.body.removeChild(iframe)
      }
      if (!existingToastId) {
        toast.dismiss(toastId)
      } else {
        toast.error('Download timed out. Please try again.', { id: toastId })
      }
    }, dynamicTimeout)
  }

  const dispatchViaManualCourierMutation = trpc.dispatch.dispatchViaManualCourier.useMutation()

  const handleAssignToManual = (orderId: string, orderNumber: string) => {
    setManualDispatchOrderId(orderId)
    setManualDispatchOrderNumber(orderNumber)
    setManualDispatchTracking('')
    setShowManualDispatchModal(true)
  }

  const handleConfirmManualDispatch = async () => {
    if (!manualDispatchOrderId || !manualDispatchOrderNumber) return

    const loadingToastId = toast.loading(`Dispatching ${manualDispatchOrderNumber} via manual courier...`)
    try {
      const res = await dispatchViaManualCourierMutation.mutateAsync({ 
        orderId: manualDispatchOrderId, 
        waybill: manualDispatchTracking.trim() || undefined 
      })
      loadData()
      setShowManualDispatchModal(false)
      if (res.success) {
        toast.success(`Dispatched via manual courier with waybill: ${res.waybill}`, { id: loadingToastId })
      } else {
        toast.error(res.error || 'Failed to dispatch', { id: loadingToastId })
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to dispatch', { id: loadingToastId })
    }
  }

  const handleDeleteOrder = async (orderId: string, orderNumber: string) => {
    if (!window.confirm(`Are you sure you want to permanently delete order ${orderNumber}? This will also delete related items and shipments.`)) {
      return
    }
    try {
      const res = await deleteOrderMutation.mutateAsync({ id: orderId })
      if (res.success) {
        toast.success(`Order ${orderNumber} deleted successfully.`)
        await loadData()
      }
    } catch (err: any) {
      console.error(err)
      toast.error(err.message || 'Failed to delete order')
    }
  }

  const handleReship = (orderId: string, orderNumber: string) => {
    setReshipModalData({ id: orderId, orderNumber })
  }

  const executeReship = async () => {
    if (!reshipModalData) return
    const { id } = reshipModalData
    setReshipModalData(null)
    try {
      const res = await reshipOrderMutation.mutateAsync({ orderId: id })
      if (res.success) {
        toast.success(`${res.orderNumber} ready for reshipping in New Orders!`)
        setActiveTab('new')
        await loadData()
      } else {
        toast.error(res.error || 'Failed to reship order')
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to reship order')
    }
  }

  const handlePrintUnserviceableAction = () => {
    let targetOrders = actionOrders;
    
    // 1. If explicit checkboxes are selected, filter them
    if (selectedOrderIds.length > 0) {
      targetOrders = actionOrders.filter(o => selectedOrderIds.includes(o.id));
    } 
    // 2. If range parameters are entered, filter by range
    else if (rangeFrom || rangeTo) {
      const start = rangeFrom ? parseInt(rangeFrom.replace(/[^0-9]/g, ''), 10) : 0;
      const end = rangeTo ? parseInt(rangeTo.replace(/[^0-9]/g, ''), 10) : 999999;
      targetOrders = actionOrders.filter(o => {
        const oNum = parseInt(o.order_number?.replace(/[^0-9]/g, '') || '0', 10);
        return oNum >= start && oNum <= end;
      });
    }

    // 3. Filter only unserviceable ones from target orders
    const unserviceable = targetOrders.filter(o => o.shipments?.[0]?.waybill === 'UNSERVICEABLE');
    
    if (unserviceable.length === 0) {
      toast.error('No unserviceable orders found in selection/range.');
      return;
    }

    const doc = generateAlternativeCourierPDF(unserviceable);
    doc.save(getFormattedFilename('unserviceable-orders', 'pdf'));
    toast.success(`Downloaded layout sheet for ${unserviceable.length} unserviceable orders!`);
  };

  const handlePrintUnserviceablePDF = () => {
    const unserviceable = actionOrders.filter(o => o.shipments?.[0]?.waybill === 'UNSERVICEABLE')
    if (unserviceable.length === 0) {
      toast.error('No unserviceable orders found.')
      return
    }
    const doc = generateAlternativeCourierPDF(unserviceable)
    doc.save(getFormattedFilename('unserviceable-orders', 'pdf'))
    toast.success(`Downloaded layout sheet for ${unserviceable.length} unserviceable orders!`)
  }

  const handleDownloadRangePDF = async () => {
    let matches: any[] = []

    if (rangeModalTab === 'date') {
      if (!rangeModalFromDate || !rangeModalToDate) {
        toast.error("Please enter both start and end dates.")
        return
      }

      const start = new Date(rangeModalFromDate)
      start.setHours(0, 0, 0, 0)
      const end = new Date(rangeModalToDate)
      end.setHours(23, 59, 59, 999)

      matches = allOrdersList.filter(o => {
        const oDate = new Date(o.created_at)
        return oDate >= start && oDate <= end
      })

      if (matches.length === 0) {
        toast.error("No orders found within selected date span.")
        return
      }
    } else {
      if (!rangeModalFromId || !rangeModalToId) {
        toast.error("Please enter both from and to Order IDs.")
        return
      }

      const start = Math.min(parseInt(rangeModalFromId.replace(/[^0-9]/g, ''), 10), parseInt(rangeModalToId.replace(/[^0-9]/g, ''), 10))
      const end = Math.max(parseInt(rangeModalFromId.replace(/[^0-9]/g, ''), 10), parseInt(rangeModalToId.replace(/[^0-9]/g, ''), 10))

      if (isNaN(start) || isNaN(end)) {
        toast.error("Invalid range numbers entered.")
        return
      }

      matches = allOrdersList.filter(o => {
        const oNum = parseInt(o.order_number?.replace(/[^0-9]/g, '') || '0', 10)
        return oNum >= start && oNum <= end
      })

      if (matches.length === 0) {
        toast.error(`No orders found in range ${start} to ${end}.`)
        return
      }
    }

    const toastId = toast.loading('Generating shipping sheet...')
    setShowPrintRangeModal(false)

    try {
      const doc = generateAlternativeCourierPDF(matches)
      doc.save(getFormattedFilename(`courier-export-${rangeModalTab}`, 'pdf'))
      toast.success(`Downloaded shipping sheet for ${matches.length} orders!`, { id: toastId })
    } catch (err) {
      console.error(err)
      toast.error('Failed to generate shipping sheet', { id: toastId })
    }
  }

  // Handle Label Generation (Phase 1)
  const handleGenerateLabels = async () => {
    if (selectedOrderIds.length === 0) { toast.error('Select orders to generate labels'); return }

    const loadingToastId = toast.loading(`Generating labels for ${selectedOrderIds.length} orders...`)
    
    try {
      const res = await generateLabelsMutation.mutateAsync({ orderIds: selectedOrderIds })
      setShipmentResults(res)
      setResultsData(res)
      setShowResultsModal(true)
      loadData()
      setSelectedOrderIds([])
      toast.dismiss(loadingToastId)
    } catch (err: any) {
      toast.error(err.message || 'Failed to generate labels', { id: loadingToastId })
    }
  }

  // Print bulk labels for selection
  const handlePrintSelected = async () => {
    if (selectedOrderIds.length === 0) return toast.error('Select orders first')
    const toastId = toast.loading('Fetching waybills...')
    try {
      const waybills = await getWaybillsMutation.mutateAsync({ orderIds: selectedOrderIds })
      if (!waybills || waybills.length === 0) {
        toast.error('No labels found for selected orders. Generate labels first.', { id: toastId })
        return
      }
      toast.loading('Compiling and downloading PDF labels...', { id: toastId })
      triggerLabelDownload(waybills, toastId)
    } catch (err) {
      toast.error('Failed to fetch labels', { id: toastId })
    }
  }

  const handlePickup = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      const res = await schedulePickupMutation.mutateAsync({
        expectedPackageCount: expectedPkgCount,
        pickupDate,
        pickupTime,
        orderIds: selectedOrderIds,
      })
      if (res.success) {
        toast.success('Pickup scheduled successfully!')
        setShowPickupModal(false)
        loadData()
        setSelectedOrderIds([])
      } else {
        toast.error(res.error || 'Failed to schedule pickup')
      }
    } catch (err: any) {
      toast.error(err.message || 'Pickup scheduling failed')
    }
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-700 max-w-6xl mx-auto selection:bg-[#B37943]/20 selection:text-[#B37943]">
      {/* Header */}
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[#B37943] text-xs font-bold uppercase tracking-[0.22em] font-sans">
            <Boxes className="w-3.5 h-3.5" /> Dispatch Center
          </div>
          <h1 className="text-3xl md:text-4xl font-serif text-[#4A3525] font-semibold">Fulfillment</h1>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 w-4 h-4 text-[#B37943]" />
            <input
              type="text"
              placeholder="Search..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="h-10 pl-9 pr-4 bg-white border border-[#E5C492] rounded-xl text-xs outline-none focus:border-[#4A3525] text-[#4A3525] shadow-sm w-48 focus:w-64 transition-all"
            />
          </div>
          <button onClick={loadData} className="w-10 h-10 bg-white border border-[#E5C492] hover:bg-[#FAF3E8] rounded-xl flex items-center justify-center text-[#B37943] active:scale-[0.98] transition-all shadow-sm cursor-pointer" title="Refresh">
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Cron Sync Health Banner */}
      {cronStatus && (() => {
        const ls = cronStatus.lastSync
        if (!cronStatus.configured) {
          return (
            <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-sans">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>Cron sync not configured. Set <code className="bg-amber-100 px-1 rounded">CRON_SECRET</code> and add VPS crontab for automatic delivery tracking.</span>
            </div>
          )
        }
        if (!ls) {
          return (
            <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-sans">
              <Clock className="w-4 h-4 flex-shrink-0" />
              <span>Cron sync configured but hasn't run yet. Waiting for first sync cycle...</span>
            </div>
          )
        }
        const minutesAgo = Math.round((now - new Date(ls.ran_at).getTime()) / 60000)
        const isStale = minutesAgo > 30
        const isFailed = !ls.success

        if (isFailed) {
          return (
            <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-sans">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>Cron sync failed {minutesAgo}m ago: {ls.error || 'Unknown error'}</span>
            </div>
          )
        }
        if (isStale) {
          return (
            <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-sans">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>Last sync was {minutesAgo}m ago — refresh the page to update.</span>
            </div>
          )
        }
        const changes = (ls.shipped_count || 0) + (ls.delivered_count || 0) + (ls.rto_count || 0)
        return (
          <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-sans">
            <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse flex-shrink-0" />
            <span>
              Synced {minutesAgo === 0 ? 'just now' : `${minutesAgo}m ago`}
              {changes > 0 ? ` · ${changes} order${changes > 1 ? 's' : ''} updated` : ' · All orders up to date'}
              {(ls.stale_cleaned || 0) > 0 ? ` · ${ls.stale_cleaned} stale cancelled` : ''}
              {ls.duration_ms ? ` · ${ls.duration_ms}ms` : ''}
            </span>
          </div>
        )
      })()}

      {/* Responsive Tabs & Alternative Courier Dropdown Row */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 mb-2">
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2 w-full flex-1">
          {[
            { id: 'new', label: 'New Orders', count: actionOrders.length, desc: 'To Pack' },
            { id: 'ready', label: 'Ready for Pickup', count: awaitingOrders.length, desc: 'Packed' },
            { id: 'on_the_way', label: 'On the Way', count: inTransitOrders.length, desc: 'Shipped' },
            { id: 'delivered', label: 'Delivered', count: deliveredOrders.length, desc: 'Done' },
            { id: 'returned', label: 'Returned / RTO', count: returnedOrders.length, desc: 'Failed Delivery', badge: returnedOrders.filter(o => isNewException(o)).length },
            { id: 'cancelled', label: 'Cancelled', count: cancelledOrders.length, desc: 'Client Cancelled', badge: cancelledOrders.filter(o => isNewException(o)).length },
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => { setActiveTab(tab.id as any); setSelectedOrderIds([]) }}
              className={`relative flex flex-col p-2.5 sm:p-3 rounded-2xl border transition-all text-left cursor-pointer ${
                activeTab === tab.id 
                  ? 'bg-[#4A3525] border-[#4A3525] text-white shadow-md' 
                  : 'bg-white border-[#E5C492]/80 text-[#4A3525] hover:bg-[#FAF9F6]'
              }`}
            >
              {(tab.badge && tab.badge > 0) ? (
                <div className="absolute -top-1.5 -right-1.5 bg-rose-600 text-white text-[10px] font-bold w-5 h-5 flex items-center justify-center rounded-full shadow-md animate-in zoom-in ring-2 ring-white">
                  {tab.badge}
                </div>
              ) : null}
              <div className="flex items-center justify-between w-full gap-1">
                <span className={`text-[9px] sm:text-[10px] font-bold uppercase tracking-wider font-sans truncate ${activeTab === tab.id ? 'text-[#E5C492]' : 'text-[#B37943]'}`}>{tab.label}</span>
                <span className={`text-[10px] sm:text-xs font-bold px-1.5 sm:px-2 py-0.5 rounded-full shrink-0 ${activeTab === tab.id ? 'bg-white/10 text-white' : 'bg-[#FAF3E8] text-[#B37943]'}`}>{tab.count}</span>
              </div>
              <span className={`text-[9px] sm:text-[10px] mt-1.5 opacity-80 ${activeTab === tab.id ? 'text-gray-300' : 'text-[#7B6856]'}`}>{tab.desc}</span>
            </button>
          ))}
        </div>

        {/* Alternative Courier Dropdown */}
        <div className="relative shrink-0 self-end xl:self-center w-full xl:w-auto mt-2 xl:mt-0">
          <button 
            onClick={() => setShowAltDropdown(!showAltDropdown)}
            className="w-full xl:w-auto h-[4.5rem] px-6 bg-white border border-[#E5C492] hover:bg-[#FAF9F6] text-[#4A3525] rounded-2xl text-[11px] font-sans font-bold uppercase tracking-wider transition-all flex items-center justify-between xl:justify-center gap-2 cursor-pointer shadow-sm"
          >
            DTDC
            <span className={`transition-transform duration-200 ${showAltDropdown ? 'rotate-180' : ''}`}>▼</span>
          </button>
          
          {showAltDropdown && (
            <div className="absolute right-0 mt-2 w-full lg:w-48 bg-white border border-[#E5C492] rounded-2xl shadow-xl z-30 py-2 animate-in fade-in slide-in-from-top-2 duration-150">
              <button
                onClick={() => {
                  handlePrintUnserviceablePDF()
                  setShowAltDropdown(false)
                }}
                className="w-full text-left px-4 py-2.5 text-[10px] font-sans font-bold uppercase tracking-wider text-[#4A3525] hover:bg-[#FAF3E8]/50 transition-colors cursor-pointer"
              >
                Print Unserviceable
              </button>
              <button
                onClick={() => {
                  setShowPrintRangeModal(true)
                  setShowAltDropdown(false)
                }}
                className="w-full text-left px-4 py-2.5 text-[10px] font-sans font-bold uppercase tracking-wider text-[#4A3525] hover:bg-[#FAF3E8]/50 transition-colors border-t border-[#FAF3E8] cursor-pointer"
              >
                Print Range
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Courier Serviceability Warnings */}
      {shipmentResults?.errors && shipmentResults.errors.length > 0 && (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 mb-4 text-rose-700 relative">
          <div className="flex items-center justify-between mb-2">
            <h4 className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 text-rose-500" /> Courier Serviceability Warnings ({shipmentResults.errors.length})
            </h4>
            <button 
              onClick={() => setShipmentResults(null)}
              className="text-[10px] font-bold uppercase tracking-widest text-rose-500 hover:text-rose-700 underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
          <ul className="space-y-1.5 text-[10px] font-sans font-semibold list-disc list-inside">
            {shipmentResults.errors.map((err: any, idx: number) => (
              <li key={idx}>
                {err.orderNumber ? (
                  <>
                    <span className="font-bold text-rose-800">{err.orderNumber}</span>: {err.reason} — <span className="italic text-[9px] text-rose-500">Please use another courier service.</span>
                  </>
                ) : (
                  err.reason
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Action Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between bg-white p-3 md:p-4 rounded-2xl border border-[#E5C492] shadow-sm sticky top-4 z-20 gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4 w-full md:w-auto">
          <div className="flex items-center justify-between sm:justify-start gap-3 w-full sm:w-auto">
            <div className="flex items-center gap-3">
              <input type="checkbox" checked={selectedOrderIds.length > 0 && selectedOrderIds.length === currentList.filter(o => !o.pickup_date).length} onChange={toggleAll} className="rounded border-[#E5C492] text-[#4A3525] focus:ring-[#4A3525] cursor-pointer w-5 h-5 md:w-4 md:h-4" />
              <span className="text-xs font-bold text-[#4A3525] uppercase tracking-widest font-sans">{selectedOrderIds.length} Selected</span>
            </div>
            
            {(rangeFrom || rangeTo) && (
              <button 
                onClick={handleClearRangeSelect}
                className="h-8 px-2 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-lg text-[10px] font-sans font-bold uppercase tracking-wider active:scale-[0.98] transition-all cursor-pointer border border-rose-100 sm:hidden"
              >
                Clear
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 border-t sm:border-t-0 sm:border-l border-[#E5C492]/60 pt-3 sm:pt-0 sm:pl-4 w-full sm:w-auto">
            <span className="text-[10px] font-bold text-[#B37943] uppercase tracking-widest font-sans shrink-0">Range:</span>
            <input 
              type="number" 
              placeholder="" 
              value={rangeFrom} 
              onChange={e => setRangeFrom(e.target.value)} 
              className="w-16 h-8 px-2 bg-[#FAF9F6] border border-[#E5C492] rounded-lg text-xs outline-none text-[#4A3525] font-semibold text-center"
            />
            <span className="text-[10px] font-bold text-[#B37943] uppercase tracking-widest font-sans shrink-0">to</span>
            <input 
              type="number" 
              placeholder="" 
              value={rangeTo} 
              onChange={e => setRangeTo(e.target.value)} 
              className="w-16 h-8 px-2 bg-[#FAF9F6] border border-[#E5C492] rounded-lg text-xs outline-none text-[#4A3525] font-semibold text-center"
            />
            {(rangeFrom || rangeTo) && (
              <button 
                onClick={handleClearRangeSelect}
                className="h-8 px-2 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-lg text-[10px] font-sans font-bold uppercase tracking-wider active:scale-[0.98] transition-all cursor-pointer border border-rose-100 hidden sm:block"
              >
                Clear
              </button>
            )}
          </div>
        </div>
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full md:w-auto">
          {activeTab === 'new' && (
            <button
              onClick={handleGenerateLabels}
              disabled={selectedOrderIds.length === 0 || generateLabelsMutation.isPending}
              className="h-9 px-4 bg-[#4A3525] text-white hover:bg-[#32241b] rounded-xl text-[10px] font-sans font-bold uppercase tracking-wider transition-all disabled:opacity-30 disabled:cursor-not-allowed flex items-center gap-2 active:scale-[0.98] flex-1 sm:flex-none justify-center"
            >
              {generateLabelsMutation.isPending ? <Loader className="w-3.5 h-3.5 animate-spin" /> : <Printer className="w-3.5 h-3.5" />}
              Generate Labels
            </button>
          )}

          {activeTab === 'ready' && (
            <button
              onClick={() => {
                setExpectedPkgCount(selectedOrderIds.length || 1)
                setShowPickupModal(true)
              }}
              disabled={selectedOrderIds.length === 0}
              className="h-9 px-4 bg-white border border-[#E5C492] text-[#4A3525] hover:bg-[#FAF3E8] rounded-xl text-[10px] font-sans font-bold uppercase tracking-wider transition-all disabled:opacity-30 disabled:cursor-not-allowed flex items-center gap-2 active:scale-[0.98] flex-1 sm:flex-none justify-center"
            >
              <Calendar className="w-3.5 h-3.5 text-[#B37943]" /> Schedule Pickup
            </button>
          )}
          
          {activeTab === 'new' && (
            <button
              onClick={handlePrintUnserviceableAction}
              className="h-9 px-4 bg-white border border-[#E5C492] text-[#4A3525] hover:bg-[#FAF3E8] rounded-xl text-[10px] font-sans font-bold uppercase tracking-wider transition-all flex items-center gap-2 active:scale-[0.98] flex-1 sm:flex-none justify-center"
            >
              <FileText className="w-3.5 h-3.5 text-rose-500" /> Print Unserviceable
            </button>
          )}

          {activeTab === 'ready' && (
            <button
              onClick={handlePrintSelected}
              disabled={selectedOrderIds.length === 0}
              className="h-9 px-4 bg-white border border-[#E5C492] text-[#4A3525] hover:bg-[#FAF3E8] rounded-xl text-[10px] font-sans font-bold uppercase tracking-wider transition-all disabled:opacity-30 disabled:cursor-not-allowed flex items-center gap-2 active:scale-[0.98] flex-1 sm:flex-none justify-center"
            >
              <FileText className="w-3.5 h-3.5 text-[#B37943]" /> PDF Labels
            </button>
          )}
          

        </div>
      </div>

      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 text-[#B37943]">
          <Loader className="w-8 h-8 animate-spin mb-3" />
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#E5C492] shadow-sm flex flex-col min-h-[400px]">
          <div className="md:hidden divide-y divide-[#FAF3E8] overflow-y-auto max-h-[65vh] custom-scrollbar">
            {currentList.length === 0 && (
              <div className="py-12 text-center text-xs font-semibold text-[#B37943] font-sans uppercase tracking-widest">
                No orders found
              </div>
            )}
            {currentList.map(o => {
              const s = o.shipments?.[0]
              const waybill = s?.waybill
              const courier = s?.courier_partner || 'Delhivery'
              const isManualShipment = courier === 'DTDC' || courier === 'Manual' || waybill?.startsWith('MANUAL-') || waybill === 'UNSERVICEABLE'

              return (
                <div 
                  key={o.id} 
                  onClick={() => { if (!o.pickup_date) toggleOrder(o.id) }}
                  className={`p-3.5 sm:p-4 flex items-start gap-3 transition-colors ${o.pickup_date ? 'opacity-70' : 'cursor-pointer'} border-b border-[#FAF3E8] ${
                    isManualShipment 
                      ? 'bg-rose-50/40 border-l-4 border-l-rose-400 font-medium' 
                      : o.pickup_date ? 'bg-white' : 'hover:bg-[#FAF9F6]/30'
                  } ${selectedOrderIds.includes(o.id) ? 'bg-[#FAF3E8]/50' : ''}`}
                >
                  <input 
                    type="checkbox" 
                    disabled={!!o.pickup_date}
                    checked={selectedOrderIds.includes(o.id)} 
                    onChange={(e) => {
                      e.stopPropagation();
                      if (!o.pickup_date) toggleOrder(o.id);
                    }} 
                    className="mt-1 rounded border-[#E5C492] text-[#4A3525] focus:ring-[#4A3525] cursor-pointer shrink-0 w-5 h-5 disabled:opacity-50 disabled:cursor-not-allowed" 
                    title={o.pickup_date ? "Already Scheduled" : ""}
                  />
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 overflow-hidden">
                        <span className="text-xs font-bold text-[#4A3525] truncate">{o.order_number}</span>
                        {o.pickup_date && (
                          <span className="shrink-0 bg-emerald-50 text-emerald-700 border border-emerald-200 text-[7px] sm:text-[8px] font-bold uppercase px-1.5 py-0.5 rounded-full flex items-center gap-1">
                            <span className="w-1 h-1 rounded-full bg-emerald-500 animate-pulse" />
                            Scheduled: {o.pickup_date?.replace(/\/\d{4}/, '')} {o.pickup_time}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`text-[9px] font-bold font-sans uppercase tracking-wider px-2 py-0.5 rounded-full border shrink-0 ${
                          o.status === 'Packed' ? 'bg-orange-50 text-orange-700 border-orange-100' :
                          o.status === 'Shipped' ? 'bg-blue-50 text-blue-700 border-blue-100' :
                          o.status === 'Paid' ? 'bg-green-50 text-green-700 border-green-100' :
                          o.status === 'Returned' ? 'bg-purple-50 text-purple-700 border-purple-200' :
                          o.status === 'RTO' ? 'bg-rose-50 text-rose-700 border-rose-200' :
                          o.status === 'Cancelled' ? 'bg-red-50 text-red-700 border-red-200' :
                          'bg-gray-50 text-gray-700 border-gray-100'
                        }`}>{o.status}</span>
                        {isNewException(o) && (
                          <div className="flex items-center gap-2">
                            <span className="shrink-0 bg-red-100 text-red-700 border border-red-200 text-[8px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full shadow-sm animate-pulse">
                              NEW
                            </span>
                            <button
                              onClick={async (e) => {
                                e.stopPropagation();
                                try {
                                  await markExceptionViewedMutation.mutateAsync({ id: o.id });
                                  loadData();
                                } catch (err) {
                                  console.error(err);
                                }
                              }}
                              className="text-[9px] px-2 py-0.5 bg-white border border-gray-200 rounded text-gray-600 hover:bg-gray-50 uppercase tracking-widest font-bold"
                            >
                              Viewed
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="text-[11px] text-[#4A3525] font-semibold">{o.customer_name} <span className="text-[9px] text-[#B37943] font-normal">({o.customer_phone})</span></div>
                    <div className="text-[10px] text-[#7B6856] leading-relaxed break-words">{o.address}, {o.city}, {o.state} - <strong>{o.pincode}</strong></div>
                    
                    {/* Waybill & Actions Row */}
                    <div className="pt-1.5 flex items-center justify-between flex-wrap gap-2">
                      {waybill === 'UNSERVICEABLE' ? (
                        <div className="flex items-center gap-1.5 flex-wrap w-full justify-between">
                          <span className="text-[9px] font-sans font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-rose-100 border border-rose-200 text-rose-800">⚠️ Unserviceable</span>
                          <button
                            onClick={(e) => { e.stopPropagation(); handleAssignToManual(o.id, o.order_number) }}
                            className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-[9px] font-sans font-bold uppercase tracking-wider active:scale-[0.98] transition-all cursor-pointer flex items-center gap-1"
                          >
                            Dispatch (Manual)
                          </button>
                        </div>
                      ) : isManualShipment ? (
                        <div className="flex items-center justify-between w-full flex-wrap gap-1.5">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[8px] font-sans font-bold uppercase tracking-widest px-2 py-0.5 rounded bg-rose-100 text-rose-900 border border-rose-300 font-semibold">
                              {courier === 'Manual' ? 'DTDC Express' : courier}
                            </span>
                            <span className="font-mono text-[9px] text-rose-900 font-bold">
                              {waybill.startsWith('MANUAL-') ? `Code: ${waybill}` : `AWB: ${waybill}`}
                            </span>
                          </div>
                          {activeTab === 'on_the_way' && (
                            <button
                              onClick={async (e) => {
                                e.stopPropagation()
                                try {
                                  const res = await markOrderDeliveredMutation.mutateAsync({ orderId: o.id })
                                  if (res.success) {
                                    toast.success(`Order ${o.order_number} marked as Delivered`)
                                    loadData()
                                  } else {
                                    toast.error(res.error || 'Failed to mark as delivered')
                                  }
                                } catch (err: any) {
                                  toast.error(err.message || 'Network error marking order delivered')
                                }
                              }}
                              className="px-2 py-0.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[8px] font-sans font-bold uppercase tracking-wider cursor-pointer shadow-sm"
                            >
                              Mark Delivered
                            </button>
                          )}
                        </div>
                      ) : waybill ? (
                        <div className="flex items-center justify-between w-full flex-wrap gap-1.5">
                          <span className="font-mono text-[9px] text-[#B37943] font-bold">AWB: {waybill}</span>
                          <div className="flex items-center gap-2">
                            {activeTab === 'on_the_way' && (
                              <button
                                onClick={async (e) => {
                                  e.stopPropagation()
                                  try {
                                    const res = await markOrderDeliveredMutation.mutateAsync({ orderId: o.id })
                                    if (res.success) {
                                      toast.success(`Order ${o.order_number} marked as Delivered`)
                                      loadData()
                                    } else {
                                      toast.error(res.error || 'Failed to mark as delivered')
                                    }
                                  } catch (err: any) {
                                    toast.error(err.message || 'Network error marking order delivered')
                                  }
                                }}
                                className="px-2 py-0.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[8px] font-sans font-bold uppercase tracking-wider cursor-pointer shadow-sm"
                              >
                                Mark Delivered
                              </button>
                            )}
                            <button 
                              onClick={(e) => { e.stopPropagation(); triggerLabelDownload([waybill]) }} 
                              className="text-[9px] text-[#4A3525] hover:text-[#B37943] uppercase tracking-widest font-bold underline cursor-pointer"
                            >
                              Download
                            </button>
                          </div>
                        </div>
                      ) : null}

                      {(o.status === 'Cancelled' || o.status === 'RTO') && (
                        <button
                          onClick={(e) => { e.stopPropagation(); handleReship(o.id, o.order_number) }}
                          className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[9px] font-sans font-bold uppercase tracking-wider active:scale-[0.98] transition-all cursor-pointer"
                        >
                          Reship Order
                        </button>
                      )}
                      {o.status === 'Returned' && (
                        <button
                          onClick={(e) => { e.stopPropagation(); handleDeleteOrder(o.id, o.order_number) }}
                          className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-[9px] font-sans font-bold uppercase tracking-wider active:scale-[0.98] transition-all cursor-pointer ml-auto"
                        >
                          Delete Order
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
          <div className="hidden md:block overflow-auto max-h-[60vh] custom-scrollbar">
            <table className="w-full text-left border-collapse relative">
              <thead className="bg-[#FAF9F6] border-b border-[#E5C492] sticky top-0 z-10 shadow-sm">
                <tr className="text-[10px] uppercase font-sans tracking-widest text-[#B37943]">
                  <th className="py-4 px-5 w-12 text-center"></th>
                  <th className="py-4 px-4 font-semibold">Order</th>
                  <th className="py-4 px-4 font-semibold">Customer</th>
                  <th className="py-4 px-4 font-semibold">Destination</th>
                  <th className="py-4 px-4 font-semibold text-center">Status</th>
                  <th className="py-4 px-4 font-semibold text-right">Waybill</th>
                </tr>
              </thead>
              <tbody>
                {currentList.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-xs font-semibold text-[#B37943] font-sans uppercase tracking-widest">No orders found</td>
                  </tr>
                )}
                {currentList.map(o => {
                  const s = o.shipments?.[0]
                  const waybill = s?.waybill
                  const courier = s?.courier_partner || 'Delhivery'
                  const isManualShipment = courier === 'DTDC' || courier === 'Manual' || waybill?.startsWith('MANUAL-') || waybill === 'UNSERVICEABLE'

                  return (
                    <tr 
                      key={o.id} 
                      className={`border-b border-[#FAF3E8] hover:bg-[#FAF9F6]/30 text-xs text-[#4A3525] transition-colors ${isManualShipment ? 'bg-rose-50/40 font-medium border-l-4 border-l-rose-400' : ''} ${!o.pickup_date ? 'md:cursor-pointer' : ''}`}
                      onClick={(e) => {
                        if (window.innerWidth < 768) return;
                        const target = e.target as HTMLElement;
                        if (target.tagName === 'BUTTON' || target.tagName === 'INPUT' || target.closest('button') || target.tagName === 'A') return;
                        if (!o.pickup_date) toggleOrder(o.id);
                      }}
                    >
                      <td className="py-4 px-5 text-center">
                        <input type="checkbox" disabled={!!o.pickup_date} checked={selectedOrderIds.includes(o.id)} onChange={() => toggleOrder(o.id)} className="rounded border-[#E5C492] text-[#4A3525] focus:ring-[#4A3525] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed" title={o.pickup_date ? "Already Scheduled" : ""} />
                      </td>
                      <td className="py-4 px-4 font-bold">
                        <div>{o.order_number}</div>
                        {o.pickup_date && (
                          <div className="mt-1 flex items-center gap-1 text-[8px] font-bold uppercase tracking-widest text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-100 w-fit">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                            Scheduled: {o.pickup_date?.replace(/\/\d{4}/, '')} {o.pickup_time ? `${o.pickup_time}` : ''}
                          </div>
                        )}
                      </td>
                      <td className="py-4 px-4">
                        <div className="font-semibold">{o.customer_name}</div>
                        <div className="text-[10px] text-[#B37943]">{o.customer_phone}</div>
                      </td>
                      <td className="py-4 px-4">
                        <div className="truncate max-w-[220px] font-medium">{o.address}</div>
                        <div className="text-[10px] text-[#B37943]">{o.city}, {o.state} - <strong>{o.pincode}</strong></div>
                      </td>
                      <td className="py-4 px-4 text-center">
                        <div className="flex flex-col items-center gap-1.5 justify-center">
                          <span className={`px-2 py-1 rounded-full font-bold text-[9px] tracking-wider uppercase border ${
                            o.status === 'Packed' ? 'bg-orange-50 text-orange-700 border-orange-100' :
                            o.status === 'Shipped' ? 'bg-blue-50 text-blue-700 border-blue-100' :
                            o.status === 'Paid' ? 'bg-green-50 text-green-700 border-green-100' :
                            o.status === 'Returned' ? 'bg-purple-50 text-purple-700 border-purple-200' :
                            o.status === 'RTO' ? 'bg-rose-50 text-rose-700 border-rose-200' :
                            o.status === 'Cancelled' ? 'bg-red-50 text-red-700 border-red-200' :
                            'bg-gray-50 text-gray-700 border-gray-100'
                          }`}>
                            {o.status}
                          </span>
                          {isNewException(o) && (
                            <div className="flex items-center gap-1 mt-1.5">
                              <span className="shrink-0 bg-red-100 text-red-700 border border-red-200 text-[8px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full shadow-sm animate-pulse">
                                NEW
                              </span>
                              <button
                                onClick={async (e) => {
                                  e.stopPropagation();
                                  try {
                                    await markExceptionViewedMutation.mutateAsync({ id: o.id });
                                    loadData();
                                  } catch (err) {
                                    console.error(err);
                                  }
                                }}
                                className="px-1.5 py-0.5 bg-white border border-gray-200 text-gray-500 rounded text-[7px] font-bold uppercase tracking-wider hover:bg-gray-50 cursor-pointer shadow-sm"
                              >
                                Viewed
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="py-4 px-4 text-right">
                        {(() => {
                          if (!waybill) {
                            return (
                              <div className="flex flex-col items-end gap-1">
                                <span className="text-[9px] text-gray-400 font-sans uppercase tracking-widest">None</span>
                                {(o.status === 'Cancelled' || o.status === 'RTO') && (
                                  <button
                                    onClick={() => handleReship(o.id, o.order_number)}
                                    className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[9px] font-sans font-bold uppercase tracking-wider active:scale-[0.98] transition-all cursor-pointer flex items-center gap-1 shrink-0 shadow-sm"
                                  >
                                    Reship Order
                                  </button>
                                )}
                                {o.status === 'Returned' && (
                                  <button
                                    onClick={() => handleDeleteOrder(o.id, o.order_number)}
                                    className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-[9px] font-sans font-bold uppercase tracking-wider active:scale-[0.98] transition-all cursor-pointer flex items-center gap-1 shrink-0 shadow-sm"
                                  >
                                    Delete Order
                                  </button>
                                )}
                              </div>
                            )
                          }

                          if (waybill === 'UNSERVICEABLE') {
                            return (
                              <div className="flex items-center gap-1.5 justify-end">
                                <span className="text-[9px] font-sans font-bold uppercase tracking-wider px-2 py-1 rounded border bg-rose-100 border-rose-200 text-rose-800">⚠️ Unserviceable</span>
                                <button
                                  onClick={() => handleAssignToManual(o.id, o.order_number)}
                                  className="px-2 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-[9px] font-sans font-bold uppercase tracking-wider active:scale-[0.98] transition-all cursor-pointer flex items-center gap-1"
                                >
                                  Dispatch (Manual)
                                </button>
                              </div>
                            )
                          }

                          if (isManualShipment) {
                            return (
                              <div className="flex flex-col items-end gap-1">
                                <span className="text-[8px] font-sans font-bold uppercase tracking-widest px-2 py-0.5 rounded bg-rose-100 text-rose-900 border border-rose-300 font-semibold">
                                  {courier === 'Manual' ? 'DTDC Express' : courier}
                                </span>
                                <span className="font-mono text-[9px] text-rose-900 font-bold">
                                  {waybill.startsWith('MANUAL-') ? `Code: ${waybill}` : `AWB: ${waybill}`}
                                </span>
                                {activeTab === 'on_the_way' && (
                                  <button
                                    onClick={async () => {
                                      try {
                                        const res = await markOrderDeliveredMutation.mutateAsync({ orderId: o.id })
                                        if (res.success) {
                                          toast.success(`Order ${o.order_number} marked as Delivered`)
                                          loadData()
                                        } else {
                                          toast.error(res.error || 'Failed to mark as delivered')
                                        }
                                      } catch (err: any) {
                                        toast.error(err.message || 'Network error marking order delivered')
                                      }
                                    }}
                                    className="mt-1 px-2 py-0.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[8px] font-sans font-bold uppercase tracking-wider cursor-pointer shadow-sm"
                                  >
                                    Mark Delivered
                                  </button>
                                )}
                              </div>
                            )
                          }

                        return (
                          <div className="flex flex-col items-end gap-1">
                            <span className="font-mono text-[9px] text-[#B37943] font-bold">AWB: {waybill}</span>
                            <button onClick={() => triggerLabelDownload([waybill])} className="text-[9px] text-[#4A3525] hover:text-[#B37943] uppercase tracking-widest font-bold underline cursor-pointer">Download</button>
                            {activeTab === 'on_the_way' && (
                              <button
                                onClick={async () => {
                                  try {
                                    const res = await markOrderDeliveredMutation.mutateAsync({ orderId: o.id })
                                    if (res.success) {
                                      toast.success(`Order ${o.order_number} marked as Delivered`)
                                      loadData()
                                    } else {
                                      toast.error(res.error || 'Failed to mark as delivered')
                                    }
                                  } catch (err: any) {
                                    toast.error(err.message || 'Network error marking order delivered')
                                  }
                                }}
                                className="mt-1 px-2 py-0.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[8px] font-sans font-bold uppercase tracking-wider cursor-pointer"
                              >
                                Mark Delivered
                              </button>
                            )}
                            {(o.status === 'Cancelled' || o.status === 'RTO') && (
                              <button
                                onClick={() => handleReship(o.id, o.order_number)}
                                className="mt-1 px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[9px] font-sans font-bold uppercase tracking-wider active:scale-[0.98] transition-all cursor-pointer flex items-center gap-1 shrink-0 shadow-sm"
                              >
                                Reship Order
                              </button>
                            )}
                            {o.status === 'Returned' && (
                              <button
                                onClick={() => handleDeleteOrder(o.id, o.order_number)}
                                className="mt-1 px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-[9px] font-sans font-bold uppercase tracking-wider active:scale-[0.98] transition-all cursor-pointer flex items-center gap-1 shrink-0 shadow-sm"
                              >
                                Delete Order
                              </button>
                            )}
                          </div>
                        )
                      })()}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Label Generation Results Summary Modal */}
      {showResultsModal && resultsData && (
        <div className="fixed inset-0 bg-[#4A3525]/40 backdrop-blur-sm z-[9999] flex items-center justify-center p-4" style={{ top: 0, left: 0, right: 0, bottom: 0, position: 'fixed' }}>
          <div className="bg-white rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden border border-[#E5C492] animate-in zoom-in-95 duration-200">
            <div className="p-6 bg-[#FAF9F6] border-b border-[#E5C492] flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-[#FAF3E8] rounded-full flex items-center justify-center text-[#B37943]">
                  <Printer className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-serif text-[#4A3525] text-xl font-bold">Label Generation Summary</h3>
                  <p className="text-[10px] uppercase tracking-widest font-sans font-bold text-[#B37943]">Processing Results</p>
                </div>
              </div>
              <button 
                onClick={() => {
                  setShowResultsModal(false)
                  setResultsData(null)
                }} 
                className="p-2 hover:bg-white rounded-xl transition-colors cursor-pointer"
              >
                <X className="w-5 h-5 text-[#4A3525]" />
              </button>
            </div>
            
            <div className="p-6 space-y-6">
              {/* Success / Error Info Banner */}
              {(resultsData.packages?.length || 0) > 0 ? (
                <div className="bg-emerald-50 border border-emerald-100 rounded-2xl p-4 flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <h4 className="text-xs font-bold text-emerald-800 uppercase tracking-wide">
                      {resultsData.packages?.length || 0} Labels Successfully Generated
                    </h4>
                    <p className="text-[10px] text-emerald-600 font-medium mt-1 font-sans">
                      These orders have been moved to the <strong className="text-emerald-700">Ready for Pickup</strong> tab.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="bg-rose-50 border border-rose-100 rounded-2xl p-4 flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <h4 className="text-xs font-bold text-rose-800 uppercase tracking-wide">
                      0 Labels Successfully Generated
                    </h4>
                    <p className="text-[10px] text-rose-600 font-medium mt-1 font-sans">
                      No new shipping labels were generated in this batch. Please review the errors below.
                    </p>
                  </div>
                </div>
              )}

              {/* Lists section */}
              {resultsData.errors && resultsData.errors.length > 0 && (
                <div className="space-y-2">
                  <span className="text-[9px] font-bold uppercase tracking-widest text-rose-500">Unserviceable / Failed Orders ({resultsData.errors.length})</span>
                  <div className="space-y-1.5 max-h-[160px] overflow-y-auto custom-scrollbar pr-1">
                    {resultsData.errors.map((err: any, idx: number) => (
                      <div key={idx} className="bg-rose-50/50 border border-rose-100 rounded-xl p-2.5 text-[10px] font-semibold text-rose-700 flex items-start gap-1.5 leading-normal">
                        <span className="font-bold text-rose-800">{err.orderNumber || 'System'}:</span>
                        <span className="flex-1 font-sans">{err.reason}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              
              {/* Footer action buttons */}
              <div className="flex items-center gap-3 pt-4 border-t border-[#FAF3E8]">
                {resultsData.waybills && resultsData.waybills.length > 0 && (
                  <button
                    onClick={() => {
                      triggerLabelDownload(resultsData.waybills)
                    }}
                    className="flex-1 h-11 bg-[#4A3525] text-white hover:bg-[#32241b] rounded-2xl text-[10px] font-sans font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-2 active:scale-[0.98] shadow-md cursor-pointer"
                  >
                    <Download className="w-4 h-4" /> Download PDF Labels
                  </button>
                )}
                <button
                  onClick={() => {
                    setShowResultsModal(false)
                    setResultsData(null)
                  }}
                  className="flex-1 h-11 bg-white border border-[#E5C492] text-[#4A3525] hover:bg-[#FAF9F6] rounded-2xl text-[10px] font-sans font-bold uppercase tracking-wider transition-all flex items-center justify-center active:scale-[0.98] cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Pickup Modal */}
      {showPickupModal && (
        <div className="fixed inset-0 bg-[#4A3525]/40 backdrop-blur-sm z-[9999] flex items-center justify-center p-4" style={{ top: 0, left: 0, right: 0, bottom: 0, position: 'fixed' }}>
          <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl overflow-hidden border border-[#E5C492] animate-in zoom-in-95 duration-200">
            <div className="p-6 bg-[#FAF9F6] border-b border-[#E5C492] flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-[#FAF3E8] rounded-full flex items-center justify-center text-[#B37943]">
                  <Truck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-serif text-[#4A3525] text-xl font-bold">Schedule Pickup</h3>
                  <p className="text-[10px] uppercase tracking-widest font-sans font-bold text-[#B37943]">Delhivery Courier</p>
                </div>
              </div>
              <button onClick={() => setShowPickupModal(false)} className="p-2 hover:bg-white rounded-xl transition-colors">
                <X className="w-5 h-5 text-[#4A3525]" />
              </button>
            </div>
            <form onSubmit={handlePickup} className="p-6 space-y-5">
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold uppercase tracking-widest font-sans text-[#7B6856]">Expected Packages</label>
                <div className="relative">
                  <Package className="absolute left-3 top-3 w-4 h-4 text-[#B37943]" />
                  <input
                    type="number"
                    min="1"
                    value={expectedPkgCount}
                    onChange={(e) => setExpectedPkgCount(parseInt(e.target.value) || 1)}
                    className="w-full h-10 pl-10 pr-4 bg-[#FAF9F6] border border-[#E5C492] rounded-xl text-sm font-semibold text-[#4A3525] focus:outline-none focus:border-[#4A3525] transition-colors"
                  />
                </div>
                <p className="text-[10px] text-[#B37943]">Currently waiting: {awaitingOrders.length}</p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold uppercase tracking-widest font-sans text-[#7B6856]">Date</label>
                  <div className="relative">
                    <Calendar className="absolute left-3 top-3 w-4 h-4 text-[#B37943]" />
                    <input
                      type="date"
                      value={pickupDate}
                      onChange={(e) => setPickupDate(e.target.value)}
                      className="w-full h-10 pl-10 pr-3 bg-[#FAF9F6] border border-[#E5C492] rounded-xl text-xs font-semibold text-[#4A3525] focus:outline-none focus:border-[#4A3525] transition-colors cursor-pointer"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold uppercase tracking-widest font-sans text-[#7B6856]">Time</label>
                  <div className="relative">
                    <Clock className="absolute left-3 top-3 w-4 h-4 text-[#B37943]" />
                    <select
                      value={pickupTime}
                      onChange={(e) => setPickupTime(e.target.value)}
                      className="w-full h-10 pl-10 pr-8 bg-[#FAF9F6] border border-[#E5C492] rounded-xl text-xs font-semibold text-[#4A3525] focus:outline-none focus:border-[#4A3525] transition-colors cursor-pointer appearance-none"
                    >
                      <option value="10:00:00">10:00 AM</option>
                      <option value="12:00:00">12:00 PM</option>
                      <option value="14:00:00">02:00 PM</option>
                      <option value="16:00:00">04:00 PM</option>
                      <option value="18:00:00">06:00 PM</option>
                    </select>
                    <ChevronDown className="absolute right-3 top-3.5 w-3 h-3 text-[#B37943] pointer-events-none" />
                  </div>
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={schedulePickupMutation.isPending}
                  className="w-full h-11 bg-[#4A3525] text-white rounded-xl text-xs font-bold uppercase tracking-widest font-sans hover:bg-[#32241b] transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {schedulePickupMutation.isPending ? <Loader className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  Schedule Request
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reship Confirmation Modal */}
      {reshipModalData && (
        <div className="fixed inset-0 bg-[#4A3525]/40 backdrop-blur-sm z-[9999] flex items-center justify-center p-4" style={{ top: 0, left: 0, right: 0, bottom: 0, position: 'fixed' }}>
          <div className="bg-white rounded-3xl w-full max-w-sm shadow-2xl overflow-hidden border border-[#E5C492] animate-in zoom-in-95 duration-200">
            <div className="p-5 bg-[#FAF9F6] border-b border-[#E5C492] flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-[#E5C492]/20 flex items-center justify-center">
                  <RefreshCw className="w-5 h-5 text-[#B37943]" />
                </div>
                <div>
                  <h3 className="font-serif text-[#4A3525] text-lg font-bold leading-tight">Reship Order</h3>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#B37943]">
                    {reshipModalData.orderNumber}
                  </p>
                </div>
              </div>
              <button 
                onClick={() => setReshipModalData(null)} 
                className="p-1.5 hover:bg-white rounded-xl transition-colors cursor-pointer text-[#4A3525]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="p-6">
              <p className="text-sm text-[#735A47] font-medium leading-relaxed mb-8">
                Are you sure you want to reship <strong className="text-[#4A3525]">{reshipModalData.orderNumber}</strong>?<br/><br/>
                This will move the order back to <strong>New Orders</strong> so you can generate a new shipping label and schedule a new pickup.
              </p>
              
              <div className="flex gap-3">
                <button
                  onClick={() => setReshipModalData(null)}
                  className="flex-1 py-3 px-4 bg-[#FAF3E8] hover:bg-[#F2E8D5] text-[#4A3525] text-sm font-bold rounded-2xl transition-all border border-[#E5C492] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={executeReship}
                  className="flex-1 py-3 px-4 bg-[#4A3525] hover:bg-[#3A2A1D] text-white text-sm font-bold rounded-2xl shadow-md transition-all shadow-[#4A3525]/20 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  Reship
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Print Range Modal */}
      {showPrintRangeModal && (
        <div className="fixed inset-0 bg-[#4A3525]/40 backdrop-blur-sm z-[9999] flex items-center justify-center p-4" style={{ top: 0, left: 0, right: 0, bottom: 0, position: 'fixed' }}>
          <div className="bg-white rounded-3xl w-full max-w-sm shadow-2xl overflow-hidden border border-[#E5C492] animate-in zoom-in-95 duration-200">
            <div className="p-5 bg-[#FAF9F6] border-b border-[#E5C492] flex items-center justify-between">
              <h3 className="font-serif text-[#4A3525] text-lg font-bold">Print Custom Range</h3>
              <button 
                onClick={() => setShowPrintRangeModal(false)} 
                className="p-1.5 hover:bg-white rounded-xl transition-colors cursor-pointer text-[#4A3525]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            
            <div className="p-5 space-y-5">
              {/* Tab selector */}
              <div className="flex bg-[#FAF3E8]/50 p-1 rounded-xl border border-[#E5C492]/40">
                <button
                  onClick={() => setRangeModalTab('date')}
                  className={`flex-1 py-1.5 text-[10px] font-bold uppercase tracking-wider rounded-lg transition-all cursor-pointer ${
                    rangeModalTab === 'date' 
                      ? 'bg-[#4A3525] text-white shadow-sm' 
                      : 'text-[#B37943] hover:text-[#4A3525]'
                  }`}
                >
                  Date Span
                </button>
                <button
                  onClick={() => setRangeModalTab('order')}
                  className={`flex-1 py-1.5 text-[10px] font-bold uppercase tracking-wider rounded-lg transition-all cursor-pointer ${
                    rangeModalTab === 'order' 
                      ? 'bg-[#4A3525] text-white shadow-sm' 
                      : 'text-[#B37943] hover:text-[#4A3525]'
                  }`}
                >
                  Order Range
                </button>
              </div>

              {/* Form fields based on active tab */}
              {rangeModalTab === 'date' ? (
                <div className="space-y-3">
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[10px] font-bold text-[#B37943] uppercase tracking-widest font-sans">Date Span:</span>
                    <input
                      type="date"
                      value={rangeModalFromDate}
                      onChange={e => setRangeModalFromDate(e.target.value)}
                      className="w-full h-10 px-3 bg-[#FAF9F6] border border-[#E5C492] rounded-xl text-xs outline-none text-[#4A3525] font-semibold"
                    />
                  </div>
                  <div className="text-center text-[10px] font-bold text-[#B37943] uppercase tracking-widest font-sans">to</div>
                  <div className="flex flex-col gap-1.5">
                    <input
                      type="date"
                      value={rangeModalToDate}
                      onChange={e => setRangeModalToDate(e.target.value)}
                      className="w-full h-10 px-3 bg-[#FAF9F6] border border-[#E5C492] rounded-xl text-xs outline-none text-[#4A3525] font-semibold"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[10px] font-bold text-[#B37943] uppercase tracking-widest font-sans">Order Range:</span>
                    <input
                      type="number"
                      placeholder="e.g. 54"
                      value={rangeModalFromId}
                      onChange={e => setRangeModalFromId(e.target.value)}
                      className="w-full h-10 px-3 bg-[#FAF9F6] border border-[#E5C492] rounded-xl text-xs outline-none text-[#4A3525] font-semibold text-center"
                    />
                  </div>
                  <div className="text-center text-[10px] font-bold text-[#B37943] uppercase tracking-widest font-sans">to</div>
                  <div className="flex flex-col gap-1.5">
                    <input
                      type="number"
                      placeholder="e.g. 65"
                      value={rangeModalToId}
                      onChange={e => setRangeModalToId(e.target.value)}
                      className="w-full h-10 px-3 bg-[#FAF9F6] border border-[#E5C492] rounded-xl text-xs outline-none text-[#4A3525] font-semibold text-center"
                    />
                  </div>
                </div>
              )}

              {/* Actions */}
              <div className="flex gap-2.5 pt-3 border-t border-[#FAF3E8]">
                <button
                  onClick={() => setShowPrintRangeModal(false)}
                  className="flex-1 h-10 bg-white border border-[#E5C492] text-[#4A3525] hover:bg-[#FAF9F6] rounded-xl text-[10px] font-bold uppercase tracking-wider transition-all active:scale-[0.98] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={handleDownloadRangePDF}
                  className="flex-1 h-10 bg-[#4A3525] text-white hover:bg-[#32241b] rounded-xl text-[10px] font-bold uppercase tracking-wider transition-all active:scale-[0.98] cursor-pointer"
                >
                  Download
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Manual Dispatch Modal */}
      {showManualDispatchModal && (
        <div className="fixed inset-0 bg-[#4A3525]/40 backdrop-blur-sm z-[9999] flex items-center justify-center p-4" style={{ top: 0, left: 0, right: 0, bottom: 0, position: 'fixed' }}>
          <div className="bg-white rounded-3xl w-full max-w-sm shadow-2xl overflow-hidden border border-[#E5C492] animate-in zoom-in-95 duration-200">
            <div className="p-5 bg-[#FAF9F6] border-b border-[#E5C492] flex items-center justify-between">
              <div>
                <span className="text-[9px] font-bold text-[#B37943] uppercase tracking-widest block font-sans">Courier Partner: DTDC Express</span>
                <h3 className="font-serif text-[#4A3525] text-lg font-bold">DTDC Dispatch</h3>
              </div>
              <button 
                onClick={() => setShowManualDispatchModal(false)} 
                className="p-1.5 hover:bg-white rounded-xl transition-colors cursor-pointer text-[#4A3525]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            
            <div className="p-5 space-y-4">
              <p className="text-xs text-[#8B7355] leading-relaxed">
                Enter DTDC tracking number for order <strong className="text-[#4A3525]">{manualDispatchOrderNumber}</strong>. Leave blank to generate a default manual dispatch code.
              </p>
              
              <div className="flex flex-col gap-1.5">
                <span className="text-[10px] font-bold text-[#B37943] uppercase tracking-widest font-sans">DTDC Tracking Number / AWB:</span>
                <input
                  type="text"
                  placeholder="e.g. D8472910"
                  value={manualDispatchTracking}
                  onChange={e => setManualDispatchTracking(e.target.value)}
                  className="w-full h-10 px-3 bg-[#FAF9F6] border border-[#E5C492] rounded-xl text-xs outline-none text-[#4A3525] font-semibold font-mono"
                />
              </div>

              {/* Actions */}
              <div className="flex gap-2.5 pt-3 border-t border-[#FAF3E8]">
                <button
                  onClick={() => setShowManualDispatchModal(false)}
                  className="flex-1 h-10 bg-white border border-[#E5C492] text-[#4A3525] hover:bg-[#FAF9F6] rounded-xl text-[10px] font-bold uppercase tracking-wider transition-all active:scale-[0.98] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={handleConfirmManualDispatch}
                  className="flex-1 h-10 bg-[#4A3525] text-white hover:bg-[#32241b] rounded-xl text-[10px] font-bold uppercase tracking-wider transition-all active:scale-[0.98] cursor-pointer"
                >
                  Dispatch
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

