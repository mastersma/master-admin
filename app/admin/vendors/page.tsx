import { Suspense } from "react";
import { Loading, PageHeader } from "@/components/page-header";
import { SimpleCrud } from "@/components/simple-crud";
import { requireAdmin } from "@/lib/auth";
import { deleteVendor, saveVendor } from "./actions";

export default function VendorsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <VendorsContent />
    </Suspense>
  );
}

async function VendorsContent() {
  const supabase = await requireAdmin();
  const { data, error } = await supabase.from("vendors").select("*").order("business_name");
  if (error) {
    return (
      <>
        <PageHeader title="Vendors" subtitle="" />
        <p className="text-sm text-red-600">List load nahi hui: {error.message}</p>
      </>
    );
  }
  return (
    <SimpleCrud
      title="Vendors" noun="Vendor" save={saveVendor} remove={deleteVendor}
      fields={[
        { key: "business_name", label: "Business name", required: true },
        { key: "owner_name", label: "Owner" },
        { key: "phone", label: "Phone" },
        { key: "notes", label: "Notes", multiline: true },
      ]}
      rows={(data ?? []).map((v) => ({
        id: v.id, business_name: v.business_name, owner_name: v.owner_name ?? "", phone: v.phone ?? "", notes: v.notes ?? "",
      }))}
    />
  );
}
