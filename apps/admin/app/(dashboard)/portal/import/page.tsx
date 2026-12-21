import { PageHeader } from "@/components/page-header";
import { PortalImport } from "@/features/portal/components/portal-import";

export default function Page() {
  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader
        eyebrow="Transfer portal"
        eyebrowHref="/portal"
        title="Import CSV"
      >
        Add or update many players from a spreadsheet. Check the preview first:
        nothing is saved until you import, and nothing reaches the site until
        you push. Times are read in your time zone. Re-importing the same sheet
        only adds what&apos;s new.
      </PageHeader>
      <PortalImport />
    </div>
  );
}
