import { AreaGate } from "@/components/area-gate";

/**
 * Bowl projections: admins and writers with the bowls role. Writers change
 * only their own projections; the season's bowl list and the official
 * lineup are admins' (each page and Server Action checks again).
 */
export default function BowlsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <AreaGate area="bowls">{children}</AreaGate>;
}
