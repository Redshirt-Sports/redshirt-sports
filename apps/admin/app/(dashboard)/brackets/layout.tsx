import { AreaGate } from "@/components/area-gate";

/**
 * Playoff brackets: admins and staff with the brackets-and-bowls role. Each
 * page and Server Action checks again.
 */
export default function BracketsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <AreaGate area="brackets">{children}</AreaGate>;
}
