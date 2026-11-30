import type { Metadata } from "next";
import { faqs } from "@/data";
import { FAQsClient } from "./FAQsClient";
import { hasSupabaseSettings, type AdminFAQ } from "@a1/database";

export const metadata: Metadata = { title: "FAQs" };

export default function FAQsPage() {
  const demoMode = !hasSupabaseSettings();
  const demoFaqs: AdminFAQ[] = demoMode ? faqs.map((faq) => ({
    id: faq.id,
    question: faq.question,
    answer: faq.answer,
    category: faq.category,
    display_order: faq.order,
    status: "published",
  })) : [];
  return <FAQsClient initialFaqs={demoFaqs} demoMode={demoMode} />;
}
