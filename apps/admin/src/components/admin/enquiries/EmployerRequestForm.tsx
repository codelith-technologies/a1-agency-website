"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { createEmployerRequest, employerRequestFormSchema, mapEmployerRequestForm, updateEmployerRequest, type EmployerRequest, type EmployerRequestFormInput } from "@a1/database";
import { ActionButton, Field, FormSection, Input, Textarea } from "@/components/admin/ui";
import { useUnsavedChangesWarning } from "@/lib/useUnsavedChangesWarning";

const emptyValues: EmployerRequestFormInput = {
  companyName: "", country: "", website: "", contactPerson: "", position: "", email: "", phone: "",
  industry: "", jobTitleRequired: "", numberOfWorkers: 0, requiredExperience: "", qualifications: "",
  salary: "", benefits: "", expectedJoiningDate: "", additionalRequirements: "",
};

function formValues(request: EmployerRequest): EmployerRequestFormInput {
  return {
    companyName: request.company_name, country: request.country, website: request.website ?? "",
    contactPerson: request.contact_person, position: request.position, email: request.email, phone: request.phone,
    industry: request.industry, jobTitleRequired: request.job_title_required, numberOfWorkers: request.number_of_workers,
    requiredExperience: request.required_experience, qualifications: request.qualifications ?? "", salary: request.salary ?? "",
    benefits: request.benefits ?? "", expectedJoiningDate: request.expected_joining_date ?? "",
    additionalRequirements: request.additional_requirements ?? "",
  };
}

const fields = [
  ["companyName", "Company name"], ["country", "Company country"], ["website", "Company website"],
  ["contactPerson", "Contact person"], ["position", "Position"], ["email", "Email"],
  ["phone", "Phone"], ["industry", "Industry"], ["jobTitleRequired", "Role required"],
  ["numberOfWorkers", "Number of workers"], ["requiredExperience", "Required experience"],
  ["expectedJoiningDate", "Expected joining date"], ["salary", "Salary"],
] as const;
const optionalFields = new Set(["website", "expectedJoiningDate", "salary"]);

export default function EmployerRequestForm({ request, onSaved }: { request?: EmployerRequest; onSaved?: (value: EmployerRequest) => void }) {
  const router = useRouter();
  const [created, setCreated] = useState<EmployerRequest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const lock = useRef(false);
  const saved = request ?? created;
  const { register, handleSubmit, reset, formState: { isDirty, isSubmitting, errors: validationErrors } } = useForm<EmployerRequestFormInput>({
    resolver: zodResolver(employerRequestFormSchema),
    defaultValues: request ? formValues(request) : emptyValues,
  });
  useUnsavedChangesWarning(isDirty);

  return <form className="space-y-5" noValidate onSubmit={event => { void handleSubmit(async values => {
    if (lock.current) return;
    setError(null);
    setSuccess(false);
    const payload = mapEmployerRequestForm(values);
    lock.current = true;
    try {
      const result = saved
        ? await updateEmployerRequest(saved.id, saved.updated_at, payload)
        : await createEmployerRequest(payload);
      if (result.error || !result.data) {
        setError(result.error || "Employer request was not saved.");
        return;
      }
      if (!saved) setCreated(result.data);
      reset(formValues(result.data));
      setSuccess(true);
      onSaved?.(result.data);
      if (!saved) router.push(`/employer-requests/detail?id=${encodeURIComponent(result.data.id)}`);
    } finally {
      lock.current = false;
    }
  })(event); }}>
    <FormSection title={saved ? "Employer request details" : "Create employer request"} description="Record details received through an approved internal channel.">
      {fields.map(([name, label]) => <Field key={name} id={name} label={label} required={!optionalFields.has(name)} error={validationErrors[name]?.message}>
        <Input id={name}
          type={name === "email" ? "email" : name === "phone" ? "tel" : name === "numberOfWorkers" ? "number" : name === "expectedJoiningDate" ? "date" : name === "website" ? "url" : "text"}
          min={name === "numberOfWorkers" ? 1 : undefined}
          {...register(name, name === "numberOfWorkers" ? { valueAsNumber: true } : undefined)} />
      </Field>)}
      {(["qualifications", "benefits", "additionalRequirements"] as const).map(name => <Field key={name} id={name} label={name === "additionalRequirements" ? "Additional requirements" : name.charAt(0).toUpperCase() + name.slice(1)} error={validationErrors[name]?.message} fullWidth>
        <Textarea id={name} rows={3} {...register(name)} />
      </Field>)}
    </FormSection>
    <p className="text-sm text-slate-500">New requests are saved as pending. Do not enter information unless it was provided through an approved channel.</p>
    {Object.keys(validationErrors).length > 0 && <p role="alert" className="text-red-700">Review the highlighted fields before saving.</p>}
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {success && <p role="status" className="text-teal-700">Employer request saved.</p>}
    <div className="flex gap-3"><ActionButton type="submit" disabled={isSubmitting}>{isSubmitting ? "Saving…" : "Save employer request"}</ActionButton><ActionButton href="/employer-requests" variant="secondary">Back to requests</ActionButton></div>
  </form>;
}
