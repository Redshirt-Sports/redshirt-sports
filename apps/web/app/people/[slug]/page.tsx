import {
  getDynamicFetchOptions,
  sanityFetchMetadata,
} from "@redshirt-sports/sanity/live";
import { authorBySlug } from "@redshirt-sports/sanity/queries";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import PersonRouteLoading from "@/app/people/[slug]/loading";
import { PersonProfile } from "@/features/people/components/person-profile";
import { draftAwareParamsPage } from "@/lib/draft-cache";
import { getPageMetadata } from "@/lib/global-seo-settings";
import { personArchiveMetaDescription } from "@/lib/page-meta-descriptions";
import { personHref } from "@/lib/person-href";
import { validatePageIndex } from "@/utils/validate-page-index";

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string | string[] }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const { page } = await searchParams;
  const { perspective } = await getDynamicFetchOptions();

  const { data: author } = await sanityFetchMetadata({
    query: authorBySlug,
    params: { slug },
    perspective,
  });

  if (!author) {
    notFound();
  }

  const roles = author.roles.join(", ");
  let canonical = personHref(slug);
  let pageIndex = 1;

  let title = `${author.name} - ${roles}`;

  if (page && typeof page === "string") {
    pageIndex = validatePageIndex(page);
    if (pageIndex > 1) {
      canonical = `${personHref(slug)}?page=${pageIndex}`;
      title = `${author.name} - ${roles} (Page ${pageIndex})`;
    }
  }

  const description = personArchiveMetaDescription({
    name: author.name,
    roles,
    biography: author.biography,
    pageIndex,
  });

  return getPageMetadata(
    {
      title: title,
      description: description,
      slug: canonical,
      image: author.image,
      ogType: "profile",
    },
    perspective,
  );
}

export default function Page({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  return draftAwareParamsPage(
    params,
    <PersonRouteLoading />,
    async ({ slug }, options) => {
      const { page } = await searchParams;
      const pageIndex = validatePageIndex(page);

      if (page && typeof page === "string" && pageIndex === 1) {
        redirect(personHref(slug));
      }

      return <PersonProfile slug={slug} pageIndex={pageIndex} {...options} />;
    },
  );
}
