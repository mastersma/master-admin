import { Suspense } from "react";
import { Loading, PageHeader } from "@/components/page-header";
import { LoadForm } from "../load-form";

export default function NewProductPage() {
  return (
    <>
      <PageHeader title="Naya product" subtitle="Ek baar bhariye, stores chuniye" />
      <Suspense fallback={<Loading />}>
        <LoadForm />
      </Suspense>
    </>
  );
}
