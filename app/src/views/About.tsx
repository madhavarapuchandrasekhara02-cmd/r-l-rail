"use client";
import React from 'react'
import { motion } from 'framer-motion'
import { Droplets, Heart, ShieldCheck, Sparkles, Leaf, Wind, MapPin, Clock, Phone } from 'lucide-react'
import PageWrapper from '@/components/PageWrapper'

const luxuryEase = [0.22, 1, 0.36, 1] as const

const fadeUp = {
  initial: { opacity: 0, y: 30 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true },
  transition: { duration: 0.8, ease: luxuryEase }
}

export default function About() {
  return (
    <PageWrapper>
      {/* ═══ PURPOSE & HERITAGE ═══ */}
      <section className="luxury-section overflow-hidden pt-12 md:pt-20 pb-16">
        <div className="luxury-container">
          <div className="flex flex-col items-center text-center max-w-5xl mx-auto space-y-8 md:space-y-12">
            
            {/* Header Block */}
            <motion.div {...fadeUp} className="space-y-4">
              <span className="label-luxury-small">Our Sacred Journey</span>
              <h1 className="text-2xl md:text-5xl text-[#4A3525] font-serif italic leading-tight">
                Rooted in Tradition,<br />Crafted for You
              </h1>
            </motion.div>

            <div className="grid lg:grid-cols-2 gap-10 md:gap-16 items-center w-full">
              {/* DESKTOP IMAGE COLUMN - Framed & Curated */}
              <motion.div {...fadeUp} className="hidden lg:flex justify-center items-center">
                 <div className="relative w-full lg:max-w-[440px] mx-auto">
                   {/* Secondary Decorative Border */}
                   <div className="absolute -inset-5 border border-[#B37943]/10 rounded-[44px]" />
                   
                   <div className="relative w-full aspect-[4/5] rounded-[36px] overflow-hidden bg-[#EADCC8] shadow-2xl border border-[#E5C492]/10 group">
                    <img 
                      src="/about.jpg" 
                      alt="Roots & Leaves Ayurvedic heritage — traditional South Indian botanical hair care wisdom and pure herbal ingredients" 
                      className="w-full h-full object-cover transition-transform duration-1000 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-black/10 group-hover:bg-transparent transition-colors duration-700" />
                   </div>
                 </div>
              </motion.div>

              {/* MOBILE IMAGE - Full Width & Framed */}
              <motion.div {...fadeUp} className="lg:hidden w-full px-4">
                <div className="relative w-full aspect-square rounded-[24px] overflow-hidden bg-[#FDFBF7] shadow-lg border-2 border-[#E5C492]/20 p-2">
                  <div className="w-full h-full rounded-[18px] overflow-hidden border border-[#E5C492]/10">
                    <img 
                      src="/about.jpg" 
                      alt="Roots & Leaves ancestral herbal wisdom — traditional South Indian women's Ayurvedic hair care rituals" 
                      className="w-full h-full object-contain"
                    />
                  </div>
                </div>
              </motion.div>

              {/* TEXT COLUMN */}
              <motion.div {...fadeUp} className="text-center lg:text-left space-y-6 md:space-y-8">
                 <div className="space-y-4 md:space-y-6">
                   <p className="text-sm md:text-[17px] text-[#8B7355] leading-relaxed font-serif">
                     At Roots & Leaves, our purpose is deeply rooted in the preservation of old and natural Ayurvedic wisdom. We believe that true beauty is not manufactured; it is cultivated through the ancient knowledge of botanical extracts, sun-dried herbs, and the intentional care that only nature can provide.
                   </p>
                   <p className="text-sm md:text-[17px] text-[#8B7355] leading-relaxed font-serif">
                     Our mission is to bring this forgotten sanctity back to every home and every woman in India. We meticulously source our ingredients from the very same lands our ancestors tread, ensuring that the ancient wisdom and sacred knowledge of healing plants feel like home once more.
                   </p>
                   <p className="text-sm md:text-[17px] text-[#8B7355] leading-relaxed font-serif italic opacity-80">
                     Through Roots & Leaves, we strive to make this timeless heritage unforgettable, reaching the heart of every household with the pure, ancestral touch of traditional Ayurveda.
                   </p>
                 </div>
              </motion.div>
            </div>
          </div>
        </div>
      </section>

      {/* ═══ OUR SANCTUARY ═══ */}
      <section className="luxury-section bg-[#FDFBF7]/50 backdrop-blur-sm">
        <div className="luxury-container">
          <div className="text-center mb-12 md:mb-16">
            <span className="label-luxury-small">Visit Our Sanctuary</span>
            <h2 className="text-2xl md:text-5xl text-[#4A3525] mt-6 font-serif italic">Our Location</h2>
          </div>
          
          <div className="flex flex-col-reverse lg:grid lg:grid-cols-2 gap-10 lg:gap-16 lg:items-stretch">
            {/* Store Information */}
            <motion.div 
              {...fadeUp}
              className="bg-white/60 p-8 md:p-12 rounded-[2rem] border border-[#E5C492]/30 shadow-sm relative overflow-hidden"
            >
              {/* Decorative Accent */}
              <div className="absolute top-0 right-0 w-32 h-32 bg-[#E5C492]/10 rounded-full blur-2xl -translate-y-1/2 translate-x-1/2" />
              
              <h3 className="text-3xl font-serif text-[#4A3525] mb-8 italic">Roots & Leaves</h3>
              
              <div className="space-y-8">
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 rounded-full bg-[#FAF9F6] flex items-center justify-center shrink-0 border border-[#E5C492]/20 shadow-sm">
                    <MapPin className="w-5 h-5 text-[#B37943]" />
                  </div>
                  <div className="pt-1">
                    <h4 className="font-bold text-[#4A3525] uppercase tracking-widest text-[10px] md:text-xs mb-1.5">Store Address</h4>
                    <p className="text-[#8B7355] leading-relaxed text-sm md:text-base">
                      10-1-62, Chaitanya Nagar,<br />
                      Gajuwaka, Andhra Pradesh 530026
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 rounded-full bg-[#FAF9F6] flex items-center justify-center shrink-0 border border-[#E5C492]/20 shadow-sm">
                    <Clock className="w-5 h-5 text-[#B37943]" />
                  </div>
                  <div className="pt-1">
                    <h4 className="font-bold text-[#4A3525] uppercase tracking-widest text-[10px] md:text-xs mb-1.5">Opening Hours</h4>
                    <p className="text-[#8B7355] leading-relaxed text-sm md:text-base">
                      Monday - Saturday: 10:00 AM - 8:00 PM<br />
                      Sunday: Closed
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 rounded-full bg-[#FAF9F6] flex items-center justify-center shrink-0 border border-[#E5C492]/20 shadow-sm">
                    <Phone className="w-5 h-5 text-[#B37943]" />
                  </div>
                  <div className="pt-1">
                    <h4 className="font-bold text-[#4A3525] uppercase tracking-widest text-[10px] md:text-xs mb-1.5">Contact</h4>
                    <p className="text-[#8B7355] leading-relaxed text-sm md:text-base">
                      <a href="tel:+916301204845" className="hover:text-[#B37943] transition-colors">+91 63012 04845</a><br />
                      <a href="mailto:rootsandleaves2@gmail.com" className="hover:text-[#B37943] transition-colors">rootsandleaves2@gmail.com</a>
                    </p>
                  </div>
                </div>
              </div>
            </motion.div>

            {/* Google Map */}
            <motion.div 
              {...fadeUp}
              transition={{ delay: 0.2 }}
              className="w-full h-[300px] lg:h-auto rounded-[2rem] overflow-hidden border border-[#E5C492]/30 shadow-[0_8px_30px_rgb(0,0,0,0.04)] relative group bg-[#FAF9F6] min-h-[250px]"
            >
              <iframe 
                src="https://maps.google.com/maps?width=100%25&height=600&hl=en&q=10-1-62,%20Chaitanya%20Nagar,%20Gajuwaka,%20Andhra%20Pradesh%20530026+(Roots%20%26%20Leaves)&t=&z=15&ie=UTF8&iwloc=B&output=embed" 
                width="100%" 
                height="100%" 
                style={{ border: 0 }} 
                allowFullScreen={true} 
                loading="lazy" 
                referrerPolicy="no-referrer-when-downgrade"
                className="grayscale-[25%] contrast-[95%] opacity-90 group-hover:grayscale-0 group-hover:contrast-100 group-hover:opacity-100 transition-all duration-700"
              ></iframe>
            </motion.div>
          </div>
        </div>
      </section>
    </PageWrapper>
  )
}
