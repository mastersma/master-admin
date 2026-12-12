"use client";

import { useActionState } from "react";
import { addCategory, deleteCategory } from "./actions";

const initial = { error: "", ok: "" };
export function AddCategoryForm() {
  const [state, action, pending] = useActionState(addCategory, initial);

  return (
    <form action={action} className="card space-y-3 p-4 sm:p-6">
      <input name="name" required placeholder="Category ka naam (jaise Cotton Saree)" className="input" />
      <input name="description" placeholder="Description (optional)" className="input" />
      <button
        disabled={pending}
        className="btn w-full sm:w-auto"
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
      <button disabled={pending} className="rounded-lg px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50">
        {pending ? "Deleting..." : "Delete"}
      </button>
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
    </form>
  );
}
