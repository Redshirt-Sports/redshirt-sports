import type { DynamicFetchOptions } from "@redshirt-sports/sanity/live";
import { queryLegalDocumentBySlug } from "@redshirt-sports/sanity/queries";
import { format, parseISO } from "date-fns";
import { notFound } from "next/navigation";
import type { PortableTextBlock } from "next-sanity";
import type { WebPage, WithContext } from "schema-dts";

import { JsonLdScript, organizationId, websiteId } from "@/components/json-ld";
import { getLegalHeadings } from "@/features/legal/components/headings";
import { LegalBody } from "@/features/legal/components/legal-body";
import {
  LegalMobileTableOfContents,
  LegalSidebar,
} from "@/features/legal/components/legal-sidebar";
import { getBaseUrl } from "@/lib/get-base-url";
import { sanityFetchPage } from "@/lib/sanity-fetch";

/** Sanity `date` fields are calendar dates, so format them without a timezone shift. */
function LegalDate({ date }: { date: string }) {
  return <time dateTime={date}>{format(parseISO(date), "MMMM d, yyyy")}</time>;
}

export async function LegalDocument({
  slug,
  perspective,
  stega,
}: { slug: string } & DynamicFetchOptions) {
  const { data } = await sanityFetchPage({
    query: queryLegalDocumentBySlug,
    params: { slug },
    perspective,
    stega,
  });

  if (!data) {
    notFound();
  }

  const baseUrl = getBaseUrl();
  const url = `${baseUrl}/legal/${slug}`;
  const body = data.body as PortableTextBlock[];
  const headings = getLegalHeadings(body);

  const jsonLd: WithContext<WebPage> = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    "@id": `${url}#webpage`,
    url,
    name: data.title,
    description: data.summary ?? undefined,
    datePublished: data.effectiveDate ?? undefined,
    dateModified: data.lastUpdated ?? undefined,
    inLanguage: "en-US",
    isPartOf: { "@type": "WebSite", "@id": websiteId },
    publisher: { "@type": "Organization", "@id": organizationId },
    breadcrumb: {
      "@type": "BreadcrumbList",
      "@id": `${url}#breadcrumb`,
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          name: "Home",
          item: baseUrl,
        },
        {
          "@type": "ListItem",
          position: 2,
          name: data.title,
          item: url,
        },
      ],
    },
  };

  return (
    <>
      <JsonLdScript data={jsonLd} id={`legal-${slug}-json-ld`} />
      <article className="container pb-16 lg:pb-24">
        <header className="border-b pt-12 pb-10 lg:pt-16 lg:pb-14">
          <p className="text-muted-foreground text-sm font-semibold tracking-wider uppercase">
            Legal
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl lg:text-5xl">
            {data.title}
          </h1>
          {data.summary && (
            <p className="text-muted-foreground mt-4 max-w-3xl text-lg lg:text-xl">
              {data.summary}
            </p>
          )}
          {data.effectiveDate && (
            <dl className="mt-6 flex flex-wrap gap-x-8 gap-y-2 text-sm">
              <div className="flex gap-2">
                <dt className="text-muted-foreground">Effective</dt>
                <dd className="font-medium">
                  <LegalDate date={data.effectiveDate} />
                </dd>
              </div>
              {data.lastUpdated !== data.effectiveDate && (
                <div className="flex gap-2">
                  <dt className="text-muted-foreground">Last updated</dt>
                  <dd className="font-medium">
                    <LegalDate date={data.lastUpdated} />
                  </dd>
                </div>
              )}
            </dl>
          )}
        </header>
        <div className="mt-10 grid gap-10 lg:mt-14 lg:grid-cols-[minmax(0,1fr)_16rem] xl:grid-cols-[minmax(0,1fr)_18rem] xl:gap-20">
          <div className="min-w-0 space-y-8">
            <LegalMobileTableOfContents headings={headings} />
            <LegalBody body={body} className="max-w-3xl" />
          </div>
          <LegalSidebar
            headings={headings}
            otherDocuments={data.otherDocuments}
          />
        </div>
      </article>
    </>
  );
}
