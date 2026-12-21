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
          caption: author.image.alt,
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
          caption: author.image.alt,
          inLanguage: "en-US",
        },
        jobTitle: author.roles.join(", "),
        knowsAbout: author.roles,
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
        posts={posts
          .filter(
            (post): post is typeof post & { slug: string } =>
              typeof post.slug === "string" && post.slug.length > 0,
          )
          .map((post) => ({
            _id: post._id,
            title: post.title,
            slug: post.slug,
            publishedAt: post.publishedAt,
            image: post.image,
            sport:
              post.sport &&
              typeof post.sport === "object" &&
              "slug" in post.sport
                ? {
                    slug: (post.sport as { slug?: string | null }).slug ?? null,
                    title:
                      (post.sport as { title?: string | null }).title ?? null,
                  }
                : null,
            division:
              post.division && typeof post.division === "object"
                ? {
                    name:
                      (post.division as { name?: string | null }).name ?? null,
                  }
                : null,
            sportSubgrouping:
              post.sportSubgrouping && typeof post.sportSubgrouping === "object"
                ? {
                    shortName:
                      (post.sportSubgrouping as { shortName?: string | null })
                        .shortName ?? null,
                    name:
                      (post.sportSubgrouping as { name?: string | null })
                        .name ?? null,
                  }
                : null,
            tags: Array.isArray(post.tags)
              ? post.tags.map((tag) =>
                  typeof tag === "object" && tag && "name" in tag
                    ? { name: (tag as { name?: string | null }).name ?? null }
                    : { name: null },
                )
              : null,
            storyType: post.storyType ?? null,
          }))}
        totalPosts={totalPosts}
        pageIndex={pageIndex}
      />
    </>
  );
}
