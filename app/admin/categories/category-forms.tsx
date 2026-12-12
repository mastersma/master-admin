"use client";

import { useActionState } from "react";
import { addCategory, deleteCategory } from "./actions";

const initial = { error: "", ok: "" };
const input =
  "w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-stone-900";

export function AddCategoryForm() {
  const [state, action, pending] = useActionState(addCategory, initial);

  return (
    <form action={action} className="mt-4 space-y-3 rounded-lg border border-stone-200 bg-white p-4">
      <input name="name" required placeholder="Category ka naam (jaise Cotton Saree)" className={input} />
      <input name="description" placeholder="Description (optional)" className={input} />
      <button
        disabled={pending}
        className="rounded-md bg-stone-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
      >
        {pending ? "Saving..." : "Add category"}
      </button>
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      {state.ok && <p className="text-sm text-green-700">{state.ok}</p>}
    </form>
  );
}

export function DeleteCategoryButton({ id, name }: { id: string; name: string }) {
  const [state, action, pending] = useActionState(deleteCategory, initial);

  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!confirm(`"${name}" delete karein?`)) e.preventDefault();
      }}
      className="text-right"
    >
      <input type="hidden" name="id" value={id} />
      <button disabled={pending} className="text-sm text-red-600 disabled:opacity-50">
        {pending ? "Deleting..." : "Delete"}
      </button>
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
    </form>
  );
}
