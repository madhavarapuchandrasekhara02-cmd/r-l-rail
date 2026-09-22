"use client";
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { type Product, type ProductVariant } from '@/lib/types'
import { trpc } from '@/providers/trpc'
import ProductCard from '@/components/ProductCard'
import PageWrapper from '@/components/PageWrapper'
import { CATEGORY_LIST } from '@/constants/categories'
import { Sparkles, ArrowRight } from 'lucide-react'

export default function Shop() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()

  const updateSearchParams = (newParams: URLSearchParams) => {
    const query = newParams.toString() ? `?${newParams.toString()}` : '';
    router.replace(`${pathname}${query}`, { scroll: false });
  };
  const [products, setProducts] = useState<Array<Product & { variants: ProductVariant[] }>>([])
  const [loading, setLoading] = useState(true)
  const [counts, setCounts] = useState({ all: 0, hair: 0, wellness: 0, face: 0, baby: 0 })

  const category = searchParams?.get('category') || ''
  const search = searchParams?.get('search') || ''

  const { data: countsData } = trpc.product.getCategoryCounts.useQuery()
  const { data: listProducts, isFetching } = trpc.product.list.useQuery({
    category: category || undefined,
    search: search || undefined,
  })

  // Fetch category counts once on page mount
  useEffect(() => {
    if (countsData) {
      const countsMap: Record<string, number> = { all: 0, hair: 0, wellness: 0, face: 0, baby: 0 }
      let total = 0
      
      countsData.forEach((row: { category: string; count: number }) => {
        total += Number(row.count)
        if (row.category === 'hair-rituals') countsMap.hair = Number(row.count)
        else if (row.category === 'wellness-rituals') countsMap.wellness = Number(row.count)
        else if (row.category === 'face-rituals') countsMap.face = Number(row.count)
        else if (row.category === 'baby-rituals') countsMap.baby = Number(row.count)
      })
      countsMap.all = total

      setCounts({
        all: countsMap.all,
        hair: countsMap.hair,
        wellness: countsMap.wellness,
        face: countsMap.face,
        baby: countsMap.baby,
      })
    }
  }, [countsData])

  // Fetch product list dynamically when filters or searches change
  useEffect(() => {
    if (listProducts) {
      const mapped = listProducts.map((p: any) => ({ ...p, variants: p.product_variants || [] }))
      setProducts(mapped)
    }
  }, [listProducts])

  useEffect(() => {
    setLoading(isFetching)
  }, [isFetching])

  const tabs = [
    { label: 'All', value: '', count: counts.all },
    { label: 'Hair', value: 'hair-rituals', count: counts.hair },
    { label: 'Face', value: 'face-rituals', count: counts.face },
    { label: 'Wellness', value: 'wellness-rituals', count: counts.wellness },
    { label: 'Baby', value: 'baby-rituals', count: counts.baby },
  ]


  return (
    <PageWrapper>
      <section className="pt-1 pb-4 md:pt-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-center mb-8"
          >
            <span className="label-luxury-small">
              Natural &amp; Handmade
            </span>
            <h1 className="text-4xl md:text-5xl text-[#4A3525] mt-4 font-serif">
              Our Rituals
            </h1>
            <p className="text-[#8B7355] max-w-xl mx-auto mt-4 font-sans">
              Explore our collection of 100% natural botanical rituals
            </p>
          </motion.div>

          {/* Tabs - Balanced 3+2 Grid on Mobile, Centered on Desktop */}
          <div className="flex flex-wrap justify-center gap-x-2.5 gap-y-4 mb-12 px-2 sm:px-0 max-w-[380px] mx-auto md:max-w-none relative z-20">
            {tabs.map((tab) => (
              <button
                key={tab.value}
                onClick={() => {
                  const currentParams = new URLSearchParams(Array.from(searchParams?.entries() || []));
                  if (tab.value) currentParams.set('category', tab.value);
                  else currentParams.delete('category');
                  updateSearchParams(currentParams);
                }}
                className={`ritual-tab !px-4 sm:!px-7 relative z-30 touch-manipulation ${
                  category === tab.value ? 'ritual-tab--active' : 'ritual-tab--inactive'
                }`}
              >
                <span className="relative z-10 pointer-events-none">{tab.label}</span>
                <span className={`relative z-10 text-[9px] px-2 py-0.5 rounded-full font-sans tracking-normal pointer-events-none ${
                  category === tab.value ? 'bg-[#FAF9F6]/20 text-[#F3E9D7]' : 'bg-[#C5A059]/10 text-[#8B7355]'
                }`}>
                  {tab.count}
                </span>
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="pb-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5 sm:gap-6">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="bg-[#F0E6D9] rounded-3xl animate-pulse aspect-[3/4]" />
              ))}
            </div>
          ) : products.length > 0 ? (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-8">
              {products.map((product, idx) => (
                <motion.div
                  key={product.id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: idx * 0.05 }}
                >
                  <ProductCard
                    id={product.id}
                    name={product.name}
                    slug={product.slug}
                    category={product.category}
                    images={product.images}
                    minPrice={Math.min(...product.variants.map((v) => v.price))}
                    maxPrice={Math.max(...product.variants.map((v) => v.price))}
                    variants={product.variants}
                    isOutOfStock={(product as any).is_out_of_stock === true}
                  />
                </motion.div>
              ))}
            </div>
          ) : !search ? (
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.5, ease: 'easeOut' }}
              className="max-w-2xl mx-auto text-center py-16 px-6 bg-white/40 backdrop-blur-md rounded-[32px] border border-[#E5C492]/20 shadow-2xl mt-4 relative overflow-hidden"
            >
              {/* Decorative faint background element */}
              <div className="absolute inset-0 bg-gradient-to-br from-[#FAF9F6] to-[#F5EFE6] opacity-35 -z-10" />
              
              <div className="w-16 h-16 rounded-full bg-[#B37943]/10 text-[#B37943] flex items-center justify-center mx-auto mb-8 animate-pulse">
                <Sparkles className="w-7 h-7" />
              </div>

              <h2 className="text-3xl md:text-4xl font-serif text-[#4A3525] mb-4 tracking-wide">
                {category === 'baby-rituals'
                  ? 'Baby Care Coming Soon'
                  : category === 'wellness-rituals'
                  ? 'Wellness Rituals Coming Soon'
                  : category === 'face-rituals'
                  ? 'Face Care Coming Soon'
                  : 'Rituals Coming Soon'}
              </h2>

              <p className="text-[#8B7355] text-sm md:text-base leading-relaxed max-w-lg mx-auto mb-10 font-sans font-medium">
                {category === 'baby-rituals'
                  ? 'We are carefully handcrafting our premium Ayurvedic baby care rituals. Made with 100% natural, certified organic ingredients, designed with the utmost love for your little one\'s delicate skin.'
                  : category === 'wellness-rituals'
                  ? 'Ancient nourishment for modern living. Our botanical artisans are blending the purest organic elements to bring you timeless wellness rituals very soon.'
                  : category === 'face-rituals'
                  ? 'Glow through timeless Ayurvedic care. We are handcrafting a premium selection of face care rituals to nurture your skin\'s natural radiance.'
                  : 'Our master blenders are handcrafting a premium selection of Ayurvedic rituals for this collection. We will bring you timeless natural care very soon.'}
              </p>

              <button
                onClick={() => {
                  const currentParams = new URLSearchParams(Array.from(searchParams?.entries() || []));
                  currentParams.delete('category');
                  updateSearchParams(currentParams);
                }}
                className="inline-flex items-center gap-2 px-8 h-12 bg-[#B37943] hover:bg-[#96612F] text-white rounded-full font-bold uppercase tracking-widest text-[10px] transition-all hover:translate-x-0.5 hover:shadow-lg active:scale-95 cursor-pointer shadow-md"
              >
                Explore Other Rituals <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          ) : (
            <div className="text-center py-20 bg-white/40 backdrop-blur-md rounded-[32px] border border-[#E5C492]/20 shadow-xl max-w-xl mx-auto p-8">
              <p className="text-[#8B7355] text-lg font-serif">
                No products found for "{search}"
              </p>
              <button
                onClick={() => {
                  const currentParams = new URLSearchParams(Array.from(searchParams?.entries() || []));
                  currentParams.delete('search');
                  updateSearchParams(currentParams);
                }}
                className="mt-4 text-xs font-bold uppercase tracking-wider text-[#B37943] hover:underline cursor-pointer flex items-center justify-center gap-1 mx-auto"
              >
                Clear Search
              </button>
            </div>
          )}
        </div>
      </section>
    </PageWrapper>
  )
}
