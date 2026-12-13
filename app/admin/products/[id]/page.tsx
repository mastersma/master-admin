import { Suspense } from "react";
import { Loading, PageHeader } from "@/components/page-header";
import { LoadForm } from "../load-form";

export default function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <>
      <PageHeader title="Edit Product" subtitle="Update the details of this product." />
      <Suspense fallback={<Loading />}>
        {params.then(({ id }) => (
          <LoadForm id={id} />
        ))}
      </Suspense>
    </>
  );
}
