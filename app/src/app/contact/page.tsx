/**
 * Contact Page — Server Component with SEO metadata + LocalBusiness schema
 */
import type { Metadata } from "next";
import Contact from "@/views/Contact";
import SchemaOrg from "@/components/SchemaOrg";
import { buildBreadcrumbSchema } from "@/lib/seo";

export const metadata: Metadata = {
  title: {
    absolute: "Contact Roots & Leaves | Premium Ayurvedic Hair Care",
  },
  description:
    "Contact Roots & Leaves for questions about our herbal hair care products. Reach our apothecary team via email, phone, or WhatsApp. Located in Gajuwaka, Visakhapatnam, Andhra Pradesh. We ship across Andhra Pradesh, Telangana, Karnataka & Tamil Nadu.",
  alternates: {
    canonical: "https://rootsandleaves.co/contact",
  },
  openGraph: {
    title: "Contact Roots & Leaves | Premium Ayurvedic Hair Care",
    description:
      "Get in touch with our team for product queries, orders, or feedback. Available via email, phone & WhatsApp.",
    url: "https://rootsandleaves.co/contact",
  },
};

const breadcrumbSchema = buildBreadcrumbSchema([
  { name: "Home", path: "/" },
  { name: "Contact", path: "/contact" },
]);

const contactPageSchema = {
  "@context": "https://schema.org",
  "@type": "ContactPage",
  name: "Contact Roots & Leaves",
  description:
    "Get in touch with Roots & Leaves for herbal hair care product queries, orders, and customer support.",
  url: "https://rootsandleaves.co/contact",
  mainEntity: {
    "@type": "LocalBusiness",
    "@id": "https://rootsandleaves.co/#localbusiness",
  },
};

export default function Page() {
  return (
    <>
      <SchemaOrg schema={breadcrumbSchema} />
      <SchemaOrg schema={contactPageSchema} />
      <Contact />
    </>
  );
}
