"use client";

import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { PageHeader, ActionButton, Badge } from "@/components/admin/ui";
import { FAQModal } from "@/components/admin/forms/FAQModal";
import type { AdminFAQ } from "@a1/database";
import { listAdminFAQs, saveAdminFAQ } from "@a1/database";
import type { FAQFormValues } from "@/lib/schemas";

interface FAQsClientProps {
  initialFaqs: AdminFAQ[];
  demoMode: boolean;
}

function toFormValues(faq: AdminFAQ): FAQFormValues {
  return {
    id: faq.id,
    question: faq.question,
    answer: faq.answer,
    category: faq.category,
    order: faq.display_order,
    status: faq.status,
  };
}

export function FAQsClient({ initialFaqs, demoMode }: FAQsClientProps) {
  const [faqs, setFaqs] = useState(initialFaqs);
  const [loading, setLoading] = useState(!demoMode);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingFaq, setEditingFaq] = useState<FAQFormValues | null>(null);

  useEffect(() => {
    if (demoMode) return;
    let active = true;
    listAdminFAQs().then((result) => {
      if (!active) return;
      setLoading(false);
      if (result.error) {
        setError(result.error);
        setFaqs([]);
      } else {
        setError(null);
        setFaqs(result.data ?? []);
      }
    }).catch((loadError: unknown) => {
      if (!active) return;
      setLoading(false);
      setFaqs([]);
      setError(loadError instanceof Error ? loadError.message : "Could not load FAQs.");
    });
    return () => { active = false; };
  }, [demoMode]);

  const handleSave = async (values: FAQFormValues) => {
    if (demoMode) return "Configure Supabase to save FAQ changes.";
    const result = await saveAdminFAQ(values.id, {
      question: values.question.trim(),
      answer: values.answer.trim(),
      category: values.category.trim(),
      display_order: values.order,
      status: values.status,
    });
    if (result.error || !result.data) return result.error ?? "Could not save the FAQ.";
    setFaqs((current) => {
      const exists = current.some((faq) => faq.id === result.data?.id);
      const next = exists
        ? current.map((faq) => faq.id === result.data?.id ? result.data! : faq)
        : [...current, result.data!];
      return next.sort((a, b) => a.display_order - b.display_order);
    });
    setError(null);
    setSaved(true);
    return null;
  };

  const handleAdd = () => {
    setSaved(false);
    setEditingFaq(null);
    setModalOpen(true);
  };

  const handleEdit = (faq: AdminFAQ) => {
    setSaved(false);
    setEditingFaq(toFormValues(faq));
    setModalOpen(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Frequently Asked Questions"
        description="Manage public FAQ content, draft answers, categories, display order, and publication."
        action={<ActionButton onClick={handleAdd} disabled={demoMode}><Plus className="size-4" /> Add FAQ</ActionButton>}
      />
      {demoMode && <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">Development demo data — configure Supabase to load and save database records.</p>}
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {saved && <p role="status" className="rounded-lg border border-teal-200 bg-teal-50 p-3 text-sm text-teal-800">FAQ changes saved.</p>}

      {loading ? <p role="status" className="py-8 text-center text-sm text-slate-500">Loading FAQs…</p> : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-slate-100 bg-slate-50">
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500">Order</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500">Category</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500">Question</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500">Answer</th>
                <th className="px-4 py-3 text-center text-xs font-semibold text-slate-500">Status</th>
                <th className="px-4 py-3 text-center text-xs font-semibold text-slate-500">Actions</th>
              </tr></thead>
              <tbody>
                {faqs.map((faq) => (
                  <tr key={faq.id} className="border-b border-slate-50">
                    <td className="px-4 py-3 text-xs text-slate-500">{faq.display_order}</td>
                    <td className="px-4 py-3"><Badge variant="blue">{faq.category}</Badge></td>
                    <td className="max-w-xs px-4 py-3 font-medium text-navy-800">{faq.question}</td>
                    <td className="max-w-sm truncate px-4 py-3 text-xs text-slate-500">{faq.answer}</td>
                    <td className="px-4 py-3 text-center"><Badge variant={faq.status === "published" ? "green" : "slate"}>{faq.status}</Badge></td>
                    <td className="px-4 py-3 text-center"><button type="button" disabled={demoMode} onClick={() => handleEdit(faq)} className="text-xs font-semibold text-navy-600 hover:underline disabled:opacity-40">Edit</button></td>
                  </tr>
                ))}
                {faqs.length === 0 && <tr><td colSpan={6} className="py-12 text-center text-sm text-slate-500">No FAQ records found.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <FAQModal open={modalOpen} onOpenChange={setModalOpen} faq={editingFaq} onSave={handleSave} />
    </div>
  );
}
