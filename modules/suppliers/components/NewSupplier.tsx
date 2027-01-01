"use client";

import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui/Toast";
import { saveSupplier } from "../actions.ts";
import { NameForm } from "./NameForm.tsx";
import { useArchiveSupplier } from "./useChange.ts";

export const NAME_HINT =
  "Use the name of the company or a nickname, like “Saturday market”. No names of people, phone or CNPJ.";

export function NewSupplier({
  companyId,
  listPath,
}: {
  companyId: string;
  listPath: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const { archive } = useArchiveSupplier(companyId);
  return (
    <NameForm
      action={saveSupplier}
      fields={{ companyId }}
      label="Company name"
      hint={NAME_HINT}
      // What comes next is what it sells.
      onSaved={({ id, message }) => {
        toast({
          message,
          undo: () => {
            router.replace(listPath);
            void archive(id);
          },
        });
        router.replace(`${listPath}/${id}`);
      }}
    />
  );
}
