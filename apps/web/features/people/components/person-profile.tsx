import type { DynamicFetchOptions } from "@redshirt-sports/sanity/live";
import { authorBySlug } from "@redshirt-sports/sanity/queries";
import { notFound } from "next/navigation";
import type { Graph } from "schema-dts";

import {
  buildSafeImageUrl,
  JsonLdScript,
  organizationId,
  websiteId,
} from "@/components/json-ld";
import { getCachedAuthorPosts } from "@/features/articles/articles-queries";
import { PersonPageContent } from "@/features/people/components/person-page-content";
import { perPage } from "@/lib/constants";
import { getBaseUrl } from "@/lib/get-base-url";
import { personHref } from "@/lib/person-href";
import { sanityFetchPage } from "@/lib/sanity-fetch";

export async function PersonProfile({
  slug,
  pageIndex,
  perspective,
  stega,
}: DynamicFetchOptions & { slug: string; pageIndex: number }) {
  const baseUrl = getBaseUrl();
  const from = (pageIndex - 1) * perPage;
  const to = pageIndex * perPage;
  const profileUrl = `${baseUrl}${personHref(slug)}`;

  const [{ data: author }, { data: authorPosts }] = await Promise.all([
    sanityFetchPage({
      query: authorBySlug,
      params: { slug },
      perspective,
      stega,
    }),
    getCachedAuthorPosts({ slug, from, to, perspective, stega }).then(
      (data) => ({ data }),
    ),
  ]);

  if (!author) {
    notFound();
  }

  const totalPosts = authorPosts?.totalPosts ?? 0;
  const posts = authorPosts?.posts ?? [];

  // Past the last page there's nothing to show, so it isn't a page.
  if (pageIndex > 1 && posts.length === 0) {
    notFound();
  }

  const authorJsonLd: Graph = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "ProfilePage",
        "@id": `${profileUrl}#profile`,
        url: profileUrl,
        name: author.name,
        description: author.biography || undefined,
        breadcrumb: {
          "@type": "BreadcrumbList",
          name: `${author.name} breadcrumbs`,
          itemListElement: [
            {
              "@type": "ListItem",
              position: 1,
              name: "Home",
              item: `${baseUrl}/`,
            },
            {
              "@type": "ListItem",
              position: 2,
              name: "About",
              item: `${baseUrl}/about`,
            },
            {
              "@type": "ListItem",
              position: 3,
              name: author.name,
              item: profileUrl,
            },
          ],
        },
        inLanguage: "en-US",
        isPartOf: {
          "@type": "WebSite",
          "@id": websiteId,
        },
        primaryImageOfPage: {
          "@type": "ImageObject",
          "@id": `${profileUrl}#image`,
          url: buildSafeImageUrl(author.image),
          width: "1920",
          height: "1080",
          contentUrl: buildSafeImageUrl(author.image),
          caption: author.image?.alt,
          inLanguage: "en-US",
        },
        mainEntity: {
          "@id": `${profileUrl}#person`,
        },
      },
      {
        "@type": "Person",
        "@id": `${profileUrl}#person`,
        name: author.name,
        url: profileUrl,
        description: author.biography || undefined,
        image: {
          "@type": "ImageObject",
          "@id": `${profileUrl}#image`,
          url: buildSafeImageUrl(author.image),
          width: "1920",
          height: "1080",
          contentUrl: buildSafeImageUrl(author.image),
          caption: author.image?.alt,
          inLanguage: "en-US",
        },
        jobTitle: author.roles.join(", "),
        sameAs: [...Object.values(author?.socialLinks || {})].filter(Boolean),
        worksFor: {
          "@type": "Organization",
          "@id": organizationId,
        },
      },
    ],
  };

  return (
    <>
      <JsonLdScript
        data={authorJsonLd}
        id={`${author.name.toLowerCase().replace(/\s+/g, "-")}-json-ld`}
      />
      <PersonPageContent
        author={{
          name: author.name,
          slug: author.slug,
          roles: author.roles,
          biography: author.biography,
          image: author.image,
          socialLinks: author.socialLinks,
        }}
        posts={posts.filter((post) => Boolean(post.slug))}
        totalPosts={totalPosts}
        pageIndex={pageIndex}
      />
    </>
  );
}
