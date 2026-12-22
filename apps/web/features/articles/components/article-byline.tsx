import { urlFor } from "@redshirt-sports/sanity/client";
import type { QueryPostSlugDataResult } from "@redshirt-sports/sanity/types";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@redshirt-sports/ui/components/avatar";
import Link from "next/link";
import { Fragment } from "react";

import FormatDate from "@/components/format-date";
import { RelativeTime } from "@/components/relative-time";
import { AddToFavoritesLink } from "@/features/articles/components/add-to-favorites";
import { ArticleShareToolbar } from "@/features/articles/components/article-share";

type PostAuthor = NonNullable<QueryPostSlugDataResult>["authors"][0];

function authorInitials(name?: string | null): string {
  if (!name) return "?";
  return name
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function AuthorName({ author }: { author: PostAuthor }) {
  if (author.archived || !author.slug) return author.name;
  return (
    <Link
      href={`/people/${author.slug}`}
      className="hover:underline"
      prefetch={false}
    >
      {author.name}
    </Link>
  );
}

export function ArticleByline({
  authors,
  publishedAt,
  updatedAt,
  readingTimeMinutes,
  slug,
  title,
  favoritesIconUrl,
}: {
  authors: PostAuthor[];
  publishedAt?: string | null;
  updatedAt?: string | null;
  readingTimeMinutes: number;
  slug: string;
  title: string;
  /** The Google logo for the "Add to favorites" button, from settings. */
  favoritesIconUrl?: string | null;
}) {
  const primary = authors[0];
  const showUpdated =
    publishedAt &&
    updatedAt &&
    new Date(updatedAt).getTime() - new Date(publishedAt).getTime() > 3_600_000;

  const avatarUrl = primary?.image
    ? urlFor(primary.image).width(80).height(80).url()
    : undefined;

  return (
    <div className="mt-5 flex flex-wrap items-center gap-3 border-y py-3">
      {primary ? (
        <Avatar className="size-10">
          {avatarUrl ? (
            <AvatarImage src={avatarUrl} alt={primary.name ?? "Author"} />
          ) : null}
          <AvatarFallback className="text-sm font-semibold">
            {authorInitials(primary.name)}
          </AvatarFallback>
        </Avatar>
      ) : null}
      <div className="text-sm">
        {primary ? (
          <div className="font-semibold">
            By{" "}
            {authors.map((author, index) => (
              <Fragment key={author._id}>
                {index === 0
                  ? null
                  : index === authors.length - 1
                    ? " and "
                    : ", "}
                <AuthorName author={author} />
              </Fragment>
            ))}
          </div>
        ) : null}
        <div className="text-muted-foreground">
          {publishedAt ? <FormatDate dateString={publishedAt} /> : null}
          {readingTimeMinutes > 0 ? (
            <>
              {" · "}
              {readingTimeMinutes} min read
            </>
          ) : null}
          {showUpdated && updatedAt ? (
            <>
              {" · Updated "}
              <RelativeTime dateString={updatedAt} />
            </>
          ) : null}
        </div>
      </div>
      {/* Its own full-width row on phones; beside the byline from sm up. */}
      <div className="flex w-full gap-2 sm:ml-auto sm:w-auto">
        <AddToFavoritesLink
          iconUrl={favoritesIconUrl}
          className="flex-1 sm:flex-none"
        />
        <ArticleShareToolbar slug={slug} title={title} />
      </div>
    </div>
  );
}
