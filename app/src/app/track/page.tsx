/**
 * Track Order Page — Server Component with SEO metadata + Breadcrumb schema
 */
import type { Metadata } from "next";
import TrackOrder from "@/views/TrackOrder";
import SchemaOrg from "@/components/SchemaOrg";
import { buildBreadcrumbSchema } from "@/lib/seo";

export const metadata: Metadata = {
  title: {
    absolute: "Track Your Order | Roots & Leaves",
  },
  description:
    "Track the live delivery and dispatch status of your Roots & Leaves Ayurvedic hair and skincare rituals with your tracking ID or phone number.",
  alternates: {
    canonical: "https://rootsandleaves.co/track",
  },
  openGraph: {
    title: "Track Your Order | Roots & Leaves",
    description:
      "Track your Roots & Leaves package in real-time. Delivery across Andhra Pradesh, Telangana, Karnataka & Tamil Nadu.",
    url: "https://rootsandleaves.co/track",
  },
};

const breadcrumbSchema = buildBreadcrumbSchema([
  { name: "Home", path: "/" },
  { name: "Track Order", path: "/track" },
]);

export default function Page() {
  return (
    <>
      <SchemaOrg schema={breadcrumbSchema} />
      <TrackOrder />
    </>
  );
}
