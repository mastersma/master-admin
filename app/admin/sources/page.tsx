import { Suspense } from "react";
import { Loading, PageHeader } from "@/components/page-header";
import { SimpleCrud } from "@/components/simple-crud";
import { requireAdmin } from "@/lib/auth";
import { deleteSource, saveSource } from "./actions";

export default function SourcesPage() {
  return (
    <Suspense fallback={<Loading />}>
      <SourcesContent />
    </Suspense>
  );
}

async function SourcesContent() {
  const supabase = await requireAdmin();
  const { data, error } = await supabase.from("product_sources").select("*").order("name");
  if (error) {
    return (
      <>
        <PageHeader title="Product Sources" subtitle="" />
        <p className="text-sm text-red-600">List load nahi hui: {error.message}</p>
      </>
    );
  }
  return (
    <SimpleCrud
      title="Product Sources" noun="Source" save={saveSource} remove={deleteSource}
      fields={[
        { key: "name", label: "Source name", required: true },
        { key: "whatsapp_name", label: "WhatsApp name" },
        { key: "whatsapp_number", label: "WhatsApp number" },
        { key: "notes", label: "Notes", multiline: true },
      ]}
      rows={(data ?? []).map((s) => ({
        id: s.id, name: s.name, whatsapp_name: s.whatsapp_name ?? "", whatsapp_number: s.whatsapp_number ?? "", notes: s.notes ?? "",
      }))}
    />
  );
}
