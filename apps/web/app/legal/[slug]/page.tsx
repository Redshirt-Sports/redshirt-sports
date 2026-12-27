import {
  getDynamicFetchOptions,
  sanityFetchMetadata,
  sanityFetchStaticParams,
} from "@redshirt-sports/sanity/live";
import {
  queryLegalDocumentBySlug,
  queryLegalDocumentPaths,
} from "@redshirt-sports/sanity/queries";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PageIntroSkeleton } from "@/components/page-intro-skeleton";
import { LegalDocument } from "@/features/legal/components/legal-document";
import { draftAwareParamsPage } from "@/lib/draft-cache";
import { getPageMetadata } from "@/lib/global-seo-settings";

export async function generateStaticParams() {
  const { data } = await sanityFetchStaticParams({
    query: queryLegalDocumentPaths,
  });
  return data?.map(({ slug }) => ({ slug })) ?? [];
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const { perspective } = await getDynamicFetchOptions();
  const { data } = await sanityFetchMetadata({
    query: queryLegalDocumentBySlug,
    params: { slug },
    perspective,
  });

  if (!data) {
    notFound();
  }

  return getPageMetadata(
    {
      title: data.title,
      description: data.summary ?? undefined,
      slug: `/legal/${slug}`,
    },
    perspective,
  );
}

export default function LegalDocumentPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return draftAwareParamsPage(
    params,
    <PageIntroSkeleton />,
    async ({ slug }, options) => <LegalDocument slug={slug} {...options} />,
    {
      prerenderPublished: true,
    },
  );
}
