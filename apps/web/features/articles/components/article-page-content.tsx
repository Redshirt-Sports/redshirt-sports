import type { QueryPostSlugDataResult } from "@redshirt-sports/sanity/types";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { ArticleAnalytics } from "@/components/analytics/article-analytics";
import { RichText } from "@/components/rich-text";
import CustomImage from "@/components/sanity-image";
import { ArticleHeroTransition } from "@/components/view-transitions/article-hero-transition";
import {
  articleKicker,
  articleTeamsInStory,
  buildArticleBreadcrumbs,
} from "@/features/articles/article-page";
import { getArticleRelatedPosts } from "@/features/articles/article-related";
import { getArticleTagNames } from "@/features/articles/article-seo";
import type { ArticleLists } from "@/features/articles/articles-queries";
import { AddToFavoritesCallout } from "@/features/articles/components/add-to-favorites";
import { ArticleByline } from "@/features/articles/components/article-byline";
import { ArticleRelatedPosts } from "@/features/articles/components/article-related-posts";
import { ArticleSidebar } from "@/features/articles/components/article-sidebar";
import {
  ArticleEditorsNote,
  ArticleFaq,
  ArticleFooterNotes,
  ArticleKeyTakeaways,
} from "@/features/articles/components/article-standards";
import { ArticleTaggedTeamsRow } from "@/features/articles/components/article-tagged-teams-row";
import { IMAGE_SIZES } from "@/lib/image-sizes";
import { getCollegeSportSection } from "@/lib/sport-section";

/** The article plus its related/up-next/more-from-author lists (see `@/lib/post-lists`). */
type ArticlePost = NonNullable<QueryPostSlugDataResult> & Partial<ArticleLists>;

export function ArticlePageContent({
  post,
  slug,
  readingTimeMinutes,
  adSlot,
  rankings,
  favoritesIconUrl,
}: {
  post: ArticlePost;
  slug: string;
  readingTimeMinutes: number;
  /** Sidebar sponsorship and rankings card. Each loads its own data. */
  adSlot?: ReactNode;
  rankings?: ReactNode;
  /** The Google logo for the "Add to favorites" button, from settings. */
  favoritesIconUrl?: string | null;
}) {
  const breadcrumbs = buildArticleBreadcrumbs(post);
  const teamsInStory = articleTeamsInStory(post);
  const primaryAuthor = post.authors?.[0];
  const relatedArticles = getArticleRelatedPosts(post);
  const moreFromAuthor =
    (
      post as ArticlePost & {
        moreFromAuthor?: Array<{ _id: string; title: string; slug: string }>;
      }
    ).moreFromAuthor ?? [];

  return (
    <div className="mx-auto max-w-site px-4 lg:px-6">
      {breadcrumbs.length > 0 ? (
        <nav
          className="flex flex-wrap items-center gap-1 pt-5 text-sm text-muted-foreground"
          aria-label="Breadcrumb"
        >
          {breadcrumbs.map((item, index) => (
            <span
              key={`${index}-${item.title}`}
              className="inline-flex items-center gap-1"
            >
              {index > 0 ? (
                <ChevronRight className="size-3 shrink-0" aria-hidden />
              ) : null}
              {index === breadcrumbs.length - 1 ? (
                <span className="text-foreground">{item.title}</span>
              ) : (
                <Link
                  href={item.href}
                  className="hover:text-foreground"
                  prefetch={false}
                >
                  {item.title}
                </Link>
              )}
            </span>
          ))}
        </nav>
      ) : null}

      <div className="grid grid-cols-1 gap-10 pt-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <article>
          <div className="kicker text-primary">{articleKicker(post)}</div>
          <h1
            id="article-title"
            className="mt-2 max-w-4xl font-display text-[2.4rem] font-extrabold leading-[1.08] lg:text-headline-lg"
          >
            {post.title}
          </h1>
          {post.excerpt ? (
            <p
              id="article-excerpt"
              className="mt-4 max-w-3xl text-xl text-muted-foreground"
            >
              {post.excerpt}
            </p>
          ) : null}

          <ArticleByline
            authors={post.authors ?? []}
            publishedAt={post.publishedAt}
            updatedAt={post.modifiedAt}
            readingTimeMinutes={readingTimeMinutes}
            slug={slug}
            title={post.title}
            favoritesIconUrl={favoritesIconUrl}
          />

          {post.image ? (
            <figure className="mt-6">
              <ArticleHeroTransition slug={slug}>
                <CustomImage
                  image={post.image}
                  width={1200}
                  height={675}
                  className="aspect-video w-full rounded-xl object-cover"
                  priority
                  mode="cover"
                  sizes={IMAGE_SIZES.articleHero}
                />
              </ArticleHeroTransition>
              {post.image.credit ? (
                <figcaption className="mt-2 text-sm text-muted-foreground">
                  Photo: {post.image.credit}
                </figcaption>
              ) : null}
            </figure>
          ) : null}

          <ArticleTaggedTeamsRow teams={teamsInStory} />

          <ArticleEditorsNote note={post.editorsNote} />
          <ArticleKeyTakeaways items={post.keyTakeaways} />

          <RichText
            richText={post.body}
            className="prose-headings:font-display prose-headings:font-bold prose-headings:not-prose prose-a:text-primary prose-a:underline-offset-2 mx-auto mt-8 max-w-article! text-[1.15rem] leading-[1.7] prose-zinc dark:prose-invert [&_p]:mb-5"
          />

          <ArticleFaq faqs={post.faqs} />
          <ArticleFooterNotes
            contributors={post.contributors}
            sources={post.sources}
            corrections={post.corrections}
          />
          <AddToFavoritesCallout iconUrl={favoritesIconUrl} />

          <ArticleAnalytics
            slug={slug}
            title={post.title}
            sport={getCollegeSportSection(post.sport)}
            storyType={post.storyType}
            authors={(post.authors ?? []).map((author) => author.name)}
            tags={getArticleTagNames(post.tags)}
            publishedAt={post.publishedAt}
          />

          <ArticleRelatedPosts posts={relatedArticles} />
        </article>

        <ArticleSidebar
          adSlot={adSlot}
          rankings={rankings}
          moreFromAuthor={moreFromAuthor}
          authorName={primaryAuthor?.archived ? null : primaryAuthor?.name}
        />
      </div>
    </div>
  );
}
