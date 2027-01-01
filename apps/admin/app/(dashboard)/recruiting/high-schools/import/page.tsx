import { HighSchoolImport } from "@/features/high-schools/components/high-school-import";
import { HighSchoolsHeader } from "@/features/high-schools/components/high-schools-header";

export default function Page() {
  return (
    <div className="flex flex-col gap-6 p-6">
      <HighSchoolsHeader kind="high_school" view="import" />
      <HighSchoolImport base="/recruiting" />
    </div>
  );
}
