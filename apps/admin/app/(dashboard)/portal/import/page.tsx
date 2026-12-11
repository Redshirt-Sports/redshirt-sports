import Link from "next/link";

import { PortalImport } from "@/components/portal/portal-import";

export default function PortalImportPage() {
  return (
    <div className="flex flex-col gap-6 p-6">
      <div className="flex flex-col gap-1">
        <Link
          href="/portal"
          className="text-muted-foreground text-xs font-medium tracking-[0.18em] uppercase hover:underline"
        >
          Transfer portal
        </Link>
        <h1 className="text-3xl font-semibold tracking-tight">Import CSV</h1>
        <p className="text-muted-foreground max-w-2xl text-sm">
          Add or update many players from a spreadsheet. Check the preview
          first: nothing is saved until you import, and nothing reaches the site
          until you push. Times are read in your time zone. Re-importing the
          same sheet only adds what&apos;s new.
        </p>
      </div>
      <PortalImport />
    </div>
  );
}
