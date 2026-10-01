"use client";
import React, { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Search, Package, MapPin, Calendar, Clock, AlertCircle, ShoppingBag, Truck, CheckCircle2, ChevronRight, ArrowLeft, RotateCcw, XCircle } from 'lucide-react'
// Removed direct supabase client import for security hardening
import PageWrapper from '@/components/PageWrapper'
import { trpc } from '@/providers/trpc'
import { formatDate } from '@/lib/utils'

const fadeUp = {
  initial: { opacity: 0, y: 20 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.6, ease: [0.22, 1, 0.36, 1] as const }
}

export default function TrackOrder() {
  const [searchQuery, setSearchQuery] = useState('')
  const [order, setOrder] = useState<any>(null)
  const [ordersList, setOrdersList] = useState<any[] | null>(null)
  const [error, setError] = useState('')
  const [submittedQuery, setSubmittedQuery] = useState('')
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  const { data: trackData, isLoading: trackLoading, refetch } = trpc.order.track.useQuery(
    { query: submittedQuery },
    { enabled: !!submittedQuery }
  )

  const loading = trackLoading

  // Construct queries for trpc live shipment tracking, enabled if waybill exists
  const waybill = order?.shipments?.[0]?.waybill || ''
  const isDelivered = order?.status === 'Delivered'
  const isUnserviceable = waybill === 'UNSERVICEABLE' || order?.shipments?.[0]?.courier_partner?.toUpperCase() === 'UNSERVICEABLE'
  const isManual = (waybill.startsWith('MANUAL-') || order?.shipments?.[0]?.courier_partner === 'Manual' || order?.shipments?.[0]?.courier_partner === 'DTDC') && !isUnserviceable

  const { data: trackingData, isLoading: trackingLoading } = trpc.shipping.trackShipment.useQuery(
    { waybill },
    { enabled: !!waybill && !isManual && !isUnserviceable }
  )

  // Calculate active steps for timeline
  const shipment = order?.shipments?.[0]
  
  // Normalize live status (with trim to handle Delhivery trailing spaces)
  const liveStatus = (trackingData?.success ? trackingData.status?.toLowerCase().trim() : '') || ''
  const dbStatus = shipment?.tracking_status?.toLowerCase().trim() || ''
  const ordStatus = order?.status?.toLowerCase().trim() || ''
  
  // Scan statuses and locations
  const scanStatuses = (trackingData?.activity || []).map((s: any) => s.status?.toLowerCase() || '')
  const scanLocations = (trackingData?.activity || []).map((s: any) => s.location?.toLowerCase() || '')

  // Helper: was this order ever physically shipped via Delhivery?
  const wasEverShipped = !!waybill && waybill !== 'UNSERVICEABLE' && !waybill.startsWith('MANUAL-')

  // 1. Order Confirmed: always true if order exists
  const step1Active = true

  // 2. Packed: packed, shipped, delivered, or post-shipping terminal states (RTO/Returned must have been packed)
  const step2Active = ['packed', 'shipped', 'delivered', 'rto', 'returned'].includes(ordStatus) || (ordStatus === 'cancelled' && wasEverShipped) || ['packed', 'shipped', 'delivered'].includes(dbStatus)

  // 3. Pickup Scheduled: schedule created
  const step3Active = 
    ['shipped', 'delivered', 'rto', 'returned'].includes(ordStatus) ||
    (ordStatus === 'cancelled' && wasEverShipped) ||
    ['shipped', 'delivered'].includes(dbStatus) ||
    shipment?.pickup_status?.toLowerCase() === 'scheduled' || 
    !!shipment?.pickup_scheduled_time ||
    scanStatuses.some((s: string) => s.includes('pickup') || s.includes('manifest'))

  // 4. Dispatched: marked dispatched in admin
  const step4Active = 
    ['shipped', 'delivered', 'rto', 'returned'].includes(ordStatus) ||
    (ordStatus === 'cancelled' && wasEverShipped) ||
    ['shipped', 'delivered'].includes(dbStatus) ||
    scanStatuses.some((s: string) => s.includes('shipped') || s.includes('dispatched') || s.includes('transit'))

  // 5. Delivered: successfully received (EXACT match to prevent "RTO Delivered" false positive)
  const step5Active = ordStatus === 'delivered' || liveStatus === 'delivered' || dbStatus === 'delivered'

  const steps = [
    { status: 'Order Confirmed', icon: ShoppingBag, active: step1Active },
    { status: 'Packed', icon: Package, active: step2Active },
    { status: 'Pickup Scheduled', icon: Calendar, active: step3Active },
    { status: 'Dispatched', icon: Truck, active: step4Active },
    { status: 'Delivered', icon: CheckCircle2, active: step5Active }
  ]

  React.useEffect(() => {
    if (!submittedQuery) return
    if (trackData) {
      if (!trackData.success) {
        setError(trackData.error || 'No orders found. Please check your inputs and try again.')
        setOrder(null)
        setOrdersList(null)
      } else {
        const data = trackData.orders || []
        if (data.length === 0) {
          setError('No orders found. Please check your inputs and try again.')
          setOrder(null)
          setOrdersList(null)
        } else if (data.length > 1) {
          setOrdersList(data)
          setOrder(null)
          setError('')
        } else {
          setOrder(data[0])
          setOrdersList(null)
          setError('')
        }
      }
    }
  }, [trackData, submittedQuery])

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanQ = searchQuery.trim()
    if (!cleanQ) {
      setError('Phone Number is required.')
      return
    }
    setError('')
    setOrder(null)
    setOrdersList(null)
    if (submittedQuery === cleanQ) {
      refetch()
    } else {
      setSubmittedQuery(cleanQ)
    }
  }

  const getStatusColor = (status: string) => {
    switch (status?.toLowerCase()) {
      case 'delivered': return 'text-green-600 bg-green-100'
      case 'shipped': return 'text-blue-600 bg-blue-100'
      case 'processing': return 'text-orange-600 bg-orange-100'
      case 'paid': return 'text-emerald-600 bg-emerald-100'
      case 'packed': return 'text-orange-600 bg-orange-100'
      case 'rto': return 'text-red-600 bg-red-100'
      case 'returned': return 'text-purple-600 bg-purple-100'
      case 'cancelled': return 'text-gray-600 bg-gray-200'
      default: return 'text-gray-600 bg-gray-100'
    }
  }

  return (
    <PageWrapper>
      <section className="py-20">
        <div className="max-w-4xl mx-auto px-4 sm:px-6">
          <motion.div {...fadeUp} className="text-center mb-12">
            <span className="label-luxury-small">Ritual Journey</span>
            <h1 className="text-4xl md:text-5xl text-[#4A3525] mt-6 font-serif">Track Your Order</h1>
            <p className="mt-6 text-[#8B7355] font-sans">
              Please enter the phone number which you used to order.
            </p>
          </motion.div>

          {/* Search Form */}
          <motion.div {...fadeUp} transition={{ delay: 0.1 }} className="max-w-xl mx-auto">
            <form onSubmit={handleTrack} className="bg-white/80 backdrop-blur-md rounded-3xl border border-[#E5C492]/30 shadow-xl p-8 space-y-5">
              <div>
                <label className="block text-xs font-bold text-[#4A3525] uppercase tracking-wider mb-2 font-sans">Phone Number</label>
                <input 
                  type="text" 
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="e.g. 9876543210"
                  className="w-full h-12 px-6 rounded-2xl bg-[#FBF8F3] border border-[#E5C492]/20 focus:border-[#B37943] focus:bg-white outline-none transition-all font-sans text-sm text-[#4A3525]"
                />
              </div>

              <button 
                type="submit"
                disabled={loading}
                className="w-full h-12 bg-[#B37943] hover:bg-[#96612F] text-white rounded-2xl font-bold uppercase tracking-widest text-xs transition-all flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {loading ? 'Searching...' : (
                  <>
                    Track Ritual <Search className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
            {error && (
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mt-4 flex items-center gap-2 text-red-500 bg-red-50 p-4 rounded-2xl text-sm border border-red-100 font-sans">
                <AlertCircle className="w-4 h-4" /> {error}
              </motion.div>
            )}
          </motion.div>

          {/* Order Status Result */}
          <AnimatePresence mode="wait">
            {/* 1. Multiple Orders List Selection (Queried by phone number) */}
            {ordersList && !order && (
              <motion.div 
                initial={{ opacity: 0, y: 30 }} 
                animate={{ opacity: 1, y: 0 }} 
                exit={{ opacity: 0, y: 20 }}
                className="mt-12 space-y-6"
              >
                <div className="bg-white/80 backdrop-blur-md rounded-[32px] border border-[#E5C492]/20 shadow-2xl p-8 md:p-12">
                  <h2 className="text-2xl text-[#4A3525] font-serif mb-2">Multiple Orders Found</h2>
                  <p className="text-[#8B7355] text-sm mb-8 font-sans">
                    Here are all the orders placed under your phone number. Select one to track its real-time progress.
                  </p>
                  
                  <div className="space-y-6">
                    {ordersList.map((ord: any) => (
                      <div key={ord.id} className="p-6 rounded-2xl bg-[#F3E9D7]/20 border border-[#EADCC8]/40 hover:bg-[#F3E9D7]/40 hover:border-[#B37943]/40 transition-all flex flex-col md:flex-row md:items-center justify-between gap-6 group">
                        <div className="space-y-2">
                          <div className="flex items-center gap-3">
                            <span className="text-sm font-bold text-[#4A3525] font-sans">#{ord.order_number}</span>
                            <span className={`px-3 py-1 rounded-full text-[9px] font-bold uppercase tracking-wider ${getStatusColor(ord.status)}`}>
                              {ord.status}
                            </span>
                          </div>
                          
                          <p className="text-xs text-[#8B7355] mt-1 font-sans">
                            Placed {mounted ? formatDate(ord.created_at) : '...'}
                          </p>
                          
                          <p className="text-xs text-[#4A3525] font-serif truncate max-w-[280px] md:max-w-md">
                            {ord.order_items?.map((item: any) => `${item.product_name} (${item.variant_label}) x${item.quantity}`).join(', ')}
                          </p>
                        </div>
                        
                        <div className="flex items-center justify-between md:justify-end gap-6">
                          <div className="text-right font-sans">
                            <p className="text-[10px] text-[#8B7355] uppercase tracking-tighter">Value</p>
                            <p className="text-sm font-bold text-[#4A3525]">₹{ord.total}</p>
                          </div>
                          
                          <button 
                            onClick={() => setOrder(ord)}
                            className="h-12 px-6 bg-[#B37943] text-white rounded-xl font-bold uppercase tracking-widest text-[10px] hover:bg-[#96612F] shadow-md hover:shadow-lg transition-all flex items-center gap-2 group-hover:translate-x-1"
                          >
                            Track Shipment <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}

            {/* 2. Detailed Single Order Tracking View */}
            {order && (
              <motion.div 
                initial={{ opacity: 0, y: 30 }} 
                animate={{ opacity: 1, y: 0 }} 
                exit={{ opacity: 0, y: 20 }}
                className="mt-12 space-y-8"
              >
                {/* Back Button if we have a multi-order list cached */}
                {ordersList && (
                  <button 
                    onClick={() => setOrder(null)} 
                    className="flex items-center gap-2 text-xs text-[#B37943] hover:underline font-bold uppercase tracking-widest mb-2"
                  >
                    <ArrowLeft className="w-4 h-4" /> Back to My Orders List
                  </button>
                )}

                <div className="bg-white/80 backdrop-blur-md rounded-[32px] border border-[#E5C492]/20 shadow-2xl overflow-hidden flex flex-col md:flex-row">
                  
                  {/* Left Column: Vertical Timeline */}
                  <div className="w-full md:w-[42%] bg-[#F3E9D7]/20 p-6 md:p-8 border-b md:border-b-0 md:border-r border-[#EADCC8]/40">
                    <h2 className="text-xl text-[#4A3525] font-serif italic mb-8 flex items-center gap-3">
                      <Clock className="w-5 h-5 text-[#B37943]" /> Ritual Progress
                    </h2>
                    
                    <div className="relative">
                      {/* Vertical Progress Line */}
                      <div className="absolute left-[18px] top-4 bottom-4 w-[1px] bg-[#EADCC8]" />
                      
                      <div className="space-y-6">
                        {steps.map((step, i) => (
                          <div key={i} className="relative flex items-center gap-4 group">
                            <div className={`w-9 h-9 rounded-full flex items-center justify-center z-10 border-2 border-white shadow-sm transition-all duration-500 ${step.active ? 'bg-[#B37943] text-white scale-110 shadow-[#B37943]/20' : 'bg-white text-[#EADCC8] border-[#EADCC8]/50'}`}>
                              <step.icon className="w-3.5 h-3.5" />
                            </div>
                            <div className="flex flex-col">
                              <h4 className={`text-[11px] font-bold uppercase tracking-widest ${step.active ? 'text-[#4A3525]' : 'text-[#8B7355]/40'}`}>
                                {step.status}
                              </h4>

                            </div>
                            {step.active && i < 4 && steps[i + 1].active && (
                               <div className="absolute left-[18px] top-9 h-6 w-[1px] bg-[#B37943] z-0" />
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Right Column: Order Info & Items */}
                  <div className="flex-1 p-8 md:p-12 flex flex-col">
                    <div className="flex flex-wrap justify-between items-start gap-8 mb-12">
                      <div className="space-y-4">
                        <div className={`inline-block px-4 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-[0.2em] shadow-sm ${getStatusColor(order.status)}`}>
                          {order.status || 'Active'}
                        </div>
                        <p className="text-sm text-[#8B7355] font-sans">
                          Manifest ID: <span className="text-[#4A3525] font-bold">#{order.order_number}</span>
                        </p>
                      </div>
                      <div className="flex items-center gap-8 text-[11px] font-sans border-l border-[#EADCC8]/40 pl-8">
                        <div className="flex flex-col">
                          <span className="text-[#8B7355] opacity-60 uppercase tracking-tighter mb-0.5">Ritual Date</span>
                          <span className="text-[#4A3525] font-bold">{mounted ? formatDate(order.created_at) : '...'}</span>
                        </div>
                        <div className="flex flex-col">
                          <span className="text-[#8B7355] opacity-60 uppercase tracking-tighter mb-0.5">Total Value</span>
                          <span className="text-[#4A3525] font-bold">₹{order.total}</span>
                        </div>
                      </div>
                    </div>

                    {/* Inventory List */}
                    <div className="flex-1">
                      <h3 className="text-xs font-bold text-[#4A3525] uppercase tracking-[0.2em] mb-6 flex items-center gap-2 opacity-60">
                        <Package className="w-3.5 h-3.5" /> Ritual Inventory
                      </h3>
                      <div className="space-y-4 max-h-[300px] overflow-y-auto pr-4 custom-scrollbar">
                        {order.order_items?.map((item: any) => (
                          <div key={item.id} className="flex justify-between items-center pb-4 border-b border-[#EADCC8]/20 last:border-0 last:pb-0">
                            <div>
                              <p className="text-[13px] font-bold text-[#4A3525]">{item.product_name}</p>
                              <p className="text-[10px] text-[#8B7355] uppercase tracking-wider">{item.variant_label} × {item.quantity}</p>
                            </div>
                            <p className="text-[13px] font-bold text-[#4A3525]">₹{item.price * item.quantity}</p>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="mt-8 pt-8 border-t border-[#EADCC8]/40">
                      <p className="text-[10px] text-[#8B7355] italic leading-relaxed">
                        Your product is being delivered to your doorstep. Standard delivery across India takes 5 to 7 business days.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Expected Delivery Date — below Ritual Progress bar */}
                {trackingData?.expectedDeliveryDate && ordStatus !== 'delivered' && !isManual && !isUnserviceable && (
                  <motion.div 
                    initial={{ opacity: 0, y: 10 }} 
                    animate={{ opacity: 1, y: 0 }}
                    className="bg-gradient-to-r from-[#5B8C5A]/8 to-[#5B8C5A]/4 rounded-2xl md:rounded-[28px] border border-[#5B8C5A]/15 p-4 md:p-6 flex items-center gap-3 md:gap-4"
                  >
                    <div className="w-10 h-10 md:w-11 md:h-11 rounded-xl bg-[#5B8C5A]/10 flex items-center justify-center shrink-0">
                      <Calendar className="w-5 h-5 md:w-5.5 md:h-5.5 text-[#5B8C5A]" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[9px] md:text-[10px] text-[#5B8C5A] font-bold uppercase tracking-[0.15em]">Expected Delivery</p>
                      <p className="text-sm md:text-base text-[#4A3525] font-serif font-bold mt-0.5 truncate">
                        {trackingData.expectedDeliveryDate}
                      </p>
                    </div>
                  </motion.div>
                )}

                {/* Alternative / DTDC Courier Message */}
                {/* RTO Alert Banner */}
                {ordStatus === 'rto' && (
                  <motion.div 
                    initial={{ opacity: 0, scale: 0.95 }} 
                    animate={{ opacity: 1, scale: 1 }} 
                    className="bg-red-50 rounded-[32px] border border-red-200 shadow-xl p-8 md:p-10"
                  >
                    <div className="flex items-start gap-4">
                      <div className="w-12 h-12 rounded-2xl bg-red-100 flex items-center justify-center text-red-600 shrink-0">
                        <RotateCcw className="w-6 h-6" />
                      </div>
                      <div>
                        <h3 className="text-lg text-red-800 font-serif font-bold">Return to Origin (RTO)</h3>
                        <p className="text-xs text-red-700 leading-relaxed mt-2 font-medium">
                          Unfortunately, our courier partner was unable to deliver this order and the package is being returned to our warehouse. This can happen due to an incorrect address, the recipient being unavailable, or a delivery attempt failure. Please contact us at <strong>rootsleaves02@gmail.com</strong> or call <strong>6301204845</strong> for a re-shipment.
                        </p>
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* Returned Alert Banner */}
                {ordStatus === 'returned' && (
                  <motion.div 
                    initial={{ opacity: 0, scale: 0.95 }} 
                    animate={{ opacity: 1, scale: 1 }} 
                    className="bg-purple-50 rounded-[32px] border border-purple-200 shadow-xl p-8 md:p-10"
                  >
                    <div className="flex items-start gap-4">
                      <div className="w-12 h-12 rounded-2xl bg-purple-100 flex items-center justify-center text-purple-600 shrink-0">
                        <RotateCcw className="w-6 h-6" />
                      </div>
                      <div>
                        <h3 className="text-lg text-purple-800 font-serif font-bold">Order Returned</h3>
                        <p className="text-xs text-purple-700 leading-relaxed mt-2 font-medium">
                          This order has been returned. If you did not request a return, please contact us at <strong>rootsleaves02@gmail.com</strong> or call <strong>6301204845</strong> and we will arrange a re-shipment immediately.
                        </p>
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* Cancelled Alert Banner */}
                {ordStatus === 'cancelled' && (
                  <motion.div 
                    initial={{ opacity: 0, scale: 0.95 }} 
                    animate={{ opacity: 1, scale: 1 }} 
                    className="bg-gray-50 rounded-[32px] border border-gray-300 shadow-xl p-8 md:p-10"
                  >
                    <div className="flex items-start gap-4">
                      <div className="w-12 h-12 rounded-2xl bg-gray-200 flex items-center justify-center text-gray-600 shrink-0">
                        <XCircle className="w-6 h-6" />
                      </div>
                      <div>
                        <h3 className="text-lg text-gray-800 font-serif font-bold">Order Cancelled</h3>
                        <p className="text-xs text-gray-600 leading-relaxed mt-2 font-medium">
                          This order has been cancelled. If you believe this is a mistake, please contact us at <strong>rootsleaves02@gmail.com</strong> or call <strong>6301204845</strong>.
                        </p>
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* Alternative / DTDC Courier Message */}
                {waybill && isManual && (
                  <motion.div 
                    initial={{ opacity: 0, scale: 0.95 }} 
                    animate={{ opacity: 1, scale: 1 }} 
                    className="bg-white/80 backdrop-blur-md rounded-[32px] border border-[#E5C492]/20 shadow-2xl p-8 md:p-10 space-y-6"
                  >
                    {!waybill.startsWith('MANUAL-') ? (
                      /* Enhanced DTDC Tracking Display when Tracking ID is Provided */
                      <div className="space-y-6">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 w-full">
                          <div className="flex items-center gap-4">
                            <div className="w-12 h-12 rounded-2xl bg-[#B37943]/10 flex items-center justify-center text-[#B37943]">
                              <Truck className="w-6 h-6" />
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="text-[9px] font-bold text-[#B37943] uppercase tracking-widest bg-[#B37943]/10 px-2 py-0.5 rounded-full font-sans">
                                  {order?.shipments?.[0]?.courier_partner || 'DTDC Express'}
                                </span>
                              </div>
                              <h3 className="text-xl text-[#4A3525] font-serif font-bold mt-1">DTDC Courier Journey</h3>
                              <p className="text-[10px] text-[#8B7355] font-bold uppercase tracking-wider mt-0.5 flex items-center gap-2">
                                Tracking AWB: <span className="text-[#4A3525] bg-[#FAF3E8] px-2 py-0.5 rounded font-mono select-all cursor-pointer" onClick={() => navigator.clipboard.writeText(waybill)} title="Click to copy">{waybill}</span>
                              </p>
                            </div>
                          </div>
                          <a
                            href={shipment?.tracking_url || "https://www.dtdc.com/track-your-shipment/"}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="h-10 px-6 bg-[#B37943] hover:bg-[#96612F] text-white rounded-full text-[10px] font-sans font-bold uppercase tracking-widest transition-all flex items-center justify-center cursor-pointer shadow-sm shrink-0 gap-1.5"
                          >
                            Track Package on DTDC Portal <ChevronRight className="w-3.5 h-3.5" />
                          </a>
                        </div>

                        <p className="text-[11px] text-[#8B7355] italic bg-[#FAF9F6] p-4 rounded-2xl border border-[#E5C492]/30 leading-relaxed">
                          Your order has been dispatched via <strong className="text-[#4A3525] font-sans">DTDC Express</strong>. Expected delivery is within 4 to 6 business days. Click the button above to view live scan updates directly on DTDC&apos;s official portal using your Tracking ID (<strong className="select-all text-[#4A3525] cursor-pointer" onClick={() => navigator.clipboard.writeText(waybill)}>{waybill}</strong>).
                        </p>
                      </div>
                    ) : (
                      /* Standard Fallback when Tracking ID is left blank */
                      <div className="flex items-start gap-4">
                        <div className="w-12 h-12 rounded-2xl bg-[#B37943]/10 flex items-center justify-center text-[#B37943] shrink-0">
                          <Truck className="w-6 h-6" />
                        </div>
                        <div>
                          <h3 className="text-lg text-[#4A3525] font-serif font-bold">Alternative Courier Dispatch</h3>
                          <p className="text-xs text-[#8B7355] leading-relaxed mt-2 font-medium">
                            As Delhivery does not deliver to your current address, we are using another courier partner (DTDC), so the order will arrive within 5 to 6 days.
                          </p>
                        </div>
                      </div>
                    )}
                  </motion.div>
                )}

                {/* Unserviceable Alternative Courier Message */}
                {isUnserviceable && (
                  <motion.div 
                    initial={{ opacity: 0, scale: 0.95 }} 
                    animate={{ opacity: 1, scale: 1 }} 
                    className="bg-[#FAF9F6] rounded-[32px] border border-[#E5C492]/40 shadow-xl p-8 md:p-10 space-y-4"
                  >
                    <div className="flex items-start gap-4">
                      <div className="w-12 h-12 rounded-2xl bg-[#B37943]/10 flex items-center justify-center text-[#B37943] shrink-0">
                        <Truck className="w-6 h-6" />
                      </div>
                      <div>
                        <h3 className="text-lg text-[#4A3525] font-serif font-bold">Alternative Courier Dispatch</h3>
                        <p className="text-xs text-[#8B7355] leading-relaxed mt-2 font-medium">
                          Our Delhivery courier partner does not deliver products to your current address, so we are delivering your product using other delivery partners like DTDC or Shiprocket etc. So your product will be received within 4 to 6 days of the dispatch.
                        </p>
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* Delhivery One Live Tracking Scans */}
                {waybill && !isManual && !isUnserviceable && (
                  <motion.div 
                    initial={{ opacity: 0, scale: 0.95 }} 
                    animate={{ opacity: 1, scale: 1 }} 
                    className="bg-white/80 backdrop-blur-md rounded-2xl md:rounded-[32px] border border-[#E5C492]/20 shadow-2xl p-5 md:p-12 space-y-6 md:space-y-8"
                  >
                      <div className="flex flex-col gap-4 w-full">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 w-full">
                          <div className="flex items-center gap-4">
                            <div className="w-12 h-12 rounded-2xl bg-[#B37943] flex items-center justify-center text-white shadow-sm">
                              <Truck className="w-6 h-6" />
                            </div>
                            <div>
                              <h3 className="text-xl text-[#4A3525] font-serif">Delhivery Live Courier Journey</h3>
                              <p className="text-[10px] text-[#B37943] font-bold uppercase tracking-wider mt-0.5 flex items-center gap-2">
                                Waybill: <span className="text-[#4A3525] bg-[#B37943]/10 px-1.5 py-0.5 rounded select-all cursor-pointer" onClick={() => navigator.clipboard.writeText(waybill)} title="Click to copy">{waybill}</span>
                              </p>
                            </div>
                          </div>
                          <a
                            href="https://www.delhivery.com/tracking"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="h-10 px-6 bg-[#B37943] hover:bg-[#96612F] text-white rounded-full text-[10px] font-sans font-bold uppercase tracking-widest transition-all flex items-center justify-center cursor-pointer shadow-sm shrink-0"
                          >
                            Open Live Portal
                          </a>
                        </div>
                        <p className="text-[11px] text-[#8B7355] italic bg-[#FAF9F6] p-3 rounded-xl border border-[#E5C492]/30 mt-2">
                          <strong className="font-sans uppercase tracking-wider text-[#B37943] text-[9px] block mb-1">To track on Delhivery&apos;s official portal:</strong>
                          Click the button above and copy-paste your Waybill ID (<strong className="select-all text-[#4A3525] cursor-pointer" onClick={() => navigator.clipboard.writeText(waybill)}>{waybill}</strong>), or simply enter your registered mobile number on their website.
                        </p>
                      </div>

                    {trackingLoading ? (
                      <div className="py-12 text-center flex flex-col items-center">
                        <div className="w-8 h-8 border-4 border-[#B37943] border-t-transparent rounded-full animate-spin mb-3" />
                        <p className="text-sm text-[#8B7355] italic">Syncing live scanner activity log...</p>
                      </div>
                    ) : trackingData?.success ? (
                      <div className="pt-2">
                        {/* Headers */}
                        <div className="hidden md:grid grid-cols-[40px_1fr_1fr_1fr] gap-4 mb-4 pb-3 border-b border-[#EADCC8]/50 px-2 text-[10px] font-bold text-[#4A3525] uppercase tracking-widest">
                          <div></div>
                          <div>Status</div>
                          <div>Location</div>
                          <div className="text-right">Time</div>
                        </div>

                        <div className="relative pl-5 md:pl-6 space-y-5 md:space-y-8 max-h-[400px] overflow-y-auto custom-scrollbar">
                          <div className="absolute left-[7px] top-2 bottom-2 w-[2px] bg-[#FAF3E8]" />
                          
                          {trackingData.activity?.map((scan: any, sIdx: number) => (
                            <div key={sIdx} className="relative flex gap-4 md:gap-6 items-start group">
                              {/* Bullet dot */}
                              <div className={`rounded-full absolute ring-[3px] ring-white transition-all duration-300 ${sIdx === 0 ? 'w-3 h-3 bg-[#B37943] left-[-1px] top-0.5' : 'w-2.5 h-2.5 bg-[#EADCC8] left-0 top-1'}`} />
                              
                              <div className="pl-4 w-full">
                                <div className="md:grid md:grid-cols-3 md:gap-4 md:items-center">
                                  <div>
                                    <span className={`text-[11px] md:text-xs font-bold uppercase tracking-wider ${sIdx === 0 ? 'text-[#B37943]' : 'text-[#4A3525]'}`}>{scan.status}</span>
                                  </div>
                                  <div className="flex items-center gap-1.5 text-[11px] md:text-xs text-[#8B7355] md:text-[#4A3525] font-medium mt-0.5 md:mt-0">
                                    <MapPin className="w-3 h-3 text-[#B37943] md:text-[#4A3525] shrink-0" />
                                    <span className="truncate">{scan.location}</span>
                                  </div>
                                  <div className="text-[10px] md:text-[11px] text-[#8B7355] font-mono md:text-right mt-0.5 md:mt-0">
                                    {scan.time}
                                  </div>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="p-6 bg-amber-50/50 border border-amber-100 rounded-2xl flex gap-3 text-sm text-[#8B7355]">
                        <AlertCircle className="w-5 h-5 text-[#B37943] shrink-0" />
                        <div>
                          <p className="font-bold text-[#4A3525]">Tracking status synchronization delay</p>
                          <p className="mt-1 text-xs">{trackingData?.error || 'Delhivery One database records are currently updating. Live scan logs will load momentarily.'}</p>
                        </div>
                      </div>
                    )}
                  </motion.div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </section>
    </PageWrapper>
  )
}
