"use client";

import { Field } from "@/components/ui/Field";

// The search over a list that is already on the phone.
export function SearchField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field
      label="Procurar pelo nome"
      hideLabel
      placeholder="Procurar pelo nome"
      icon={
        <svg
          viewBox="0 0 24 24"
          width="22"
          height="22"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="6.5" />
          <path d="m16 16 4.5 4.5" />
        </svg>
      }
      name="search"
      type="search"
      inputMode="search"
      autoComplete="off"
      value={value}
      onChange={onChange}
    />
  );
}
