import { Field } from "@/components/ui/Field";
import { MAX_TYPED } from "@/modules/items/wizard";

export function MoneyField(props: {
  label: string;
  name: string;
  hint?: string;
  error?: string;
  value: string;
  onChange: (value: string) => void;
  autoFocus?: boolean;
}) {
  return (
    <Field
      {...props}
      icon="R$"
      inputMode="decimal"
      autoComplete="off"
      maxLength={MAX_TYPED}
    />
  );
}
