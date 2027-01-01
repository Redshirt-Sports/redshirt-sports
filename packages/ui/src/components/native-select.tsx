import { cn } from "@redshirt-sports/ui/lib/utils";
import { ChevronDownIcon } from "lucide-react";
import type { ComponentProps } from "react";

/**
 * A native `<select>` styled like `SelectTrigger`. Use it where a form has to
 * work before the page hydrates, or where the phone's own picker beats a
 * popup (a form with many selects). `className` sizes the wrapper; it never
 * shrinks below `min-w-24`, so a narrow table column can't hide the value.
 */
function NativeSelect({
  className,
  size = "default",
  ...props
}: Omit<ComponentProps<"select">, "size"> & { size?: "sm" | "default" }) {
  return (
    <span
      data-slot="native-select"
      className={cn("relative inline-flex w-fit min-w-24", className)}
    >
      <select
        data-size={size}
        className="w-full appearance-none rounded-md border border-input bg-transparent ps-3 pe-8 text-sm shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 data-[size=default]:h-9 data-[size=sm]:h-8 dark:bg-input/30 dark:hover:bg-input/50 dark:aria-invalid:ring-destructive/40 [&_option]:bg-popover [&_option]:text-popover-foreground"
        {...props}
      />
      <ChevronDownIcon
        aria-hidden="true"
        className="text-muted-foreground pointer-events-none absolute end-2.5 top-1/2 size-4 -translate-y-1/2 opacity-50"
      />
    </span>
  );
}

export { NativeSelect };
