import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@redshirt-sports/ui/components/card";

import { PageHeader } from "@/components/page-header";
import {
  LoaderButton,
  type LoaderName,
} from "@/features/data-loaders/components/loader-button";

const LOADERS: { label: string; description: string; name: LoaderName }[] = [
  {
    label: "Sports",
    description:
      "This loader will pull sports from Sanity and load them. It should be the first loader run on a fresh db.",
    name: "sports",
  },
  {
    label: "Seasons, Season Types, and Weeks",
    description:
      "This loader will fetch season info along with season types and weeks for the three sports currently supported (football, mens basketball, and womens basketball) and insert it into the db. Season info going back to 2023 will be loaded.",
    name: "seasons",
  },
  {
    label: "Divisions",
    description:
      "This loader will fetch and load division info (D1, D2, NAIA, etc). It should be run before conferences or subdivisions.",
    name: "divisions",
  },
  {
    label: "Conferences",
    description:
      "This loader will fetch and load conference info (MVFC, UAC, etc). This should be run before schools in order for school conference affiliations to be created.",
    name: "conferences",
  },
  {
    label: "Subdivisions",
    description:
      "This loader will fetch subdivisions (FCS, FBS, etc) for the sports that support it. It should run before schools.",
    name: "subdivisions",
  },
  {
    label: "Schools",
    description:
      "Fetch schools from Sanity and upsert them (safe to re-run). Replaces conference affiliations from each school's Sanity data.",
    name: "schools",
  },
];

export default function Page() {
  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader title="Data loaders">
        Load sports, seasons and schools into the database, in the order listed.
      </PageHeader>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
        {LOADERS.map((loader) => (
          <Card key={loader.name}>
            <CardHeader>
              <CardTitle>{loader.label}</CardTitle>
              <CardDescription>{loader.description}</CardDescription>
            </CardHeader>
            <CardContent>
              <LoaderButton name={loader.name} label={loader.label} />
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
