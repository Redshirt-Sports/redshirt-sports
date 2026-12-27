"use client";

import {
  Pagination,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationList,
  PaginationNext,
  PaginationPrevious,
} from "@redshirt-sports/ui/components/pagination";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { type ComponentProps, useState } from "react";

function PageLink({ href, ...props }: ComponentProps<"a">) {
  return href ? <Link href={href} {...props} /> : <a {...props} />;
}

/**
 * Numbered pages for a list driven by `?page=`. Keeps every other search
 * param, so filters carry across pages. Renders the range shown ("51–100 of
 * 340") and nothing else when everything fits on one page.
 */
export function ListPagination({
  total,
  pageSize,
  page: currentPage,
  noun,
}: {
  total: number;
  pageSize: number;
  page: number;
  /** For the range: ["player", "players"]. */
  noun: readonly [one: string, other: string];
}) {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  // The URL updates only after navigation, so show the chosen page right away
  // and take the URL's page back whenever it changes.
  const [page, setPage] = useState(currentPage);
  const [urlPage, setUrlPage] = useState(currentPage);
  if (urlPage !== currentPage) {
    setUrlPage(currentPage);
    setPage(currentPage);
  }

  const pageUrl = (target: number) => {
    const params = new URLSearchParams(searchParams);
    if (target <= 1) params.delete("page");
    else params.set("page", String(target));
    const query = params.toString();
    return query ? `${pathname}?${query}` : pathname;
  };

  if (total === 0) return null;
  const first = (currentPage - 1) * pageSize + 1;
  const last = Math.min(total, currentPage * pageSize);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-muted-foreground text-sm tabular-nums">
        {first > total
          ? `No ${noun[1]} on this page · ${total.toLocaleString()} in all`
          : `${first.toLocaleString()}–${last.toLocaleString()} of ${total.toLocaleString()} ${total === 1 ? noun[0] : noun[1]}`}
      </p>
      {pageCount > 1 ? (
        <Pagination
          aria-label="Pages"
          className="mx-0 w-auto"
          page={Math.min(page, pageCount)}
          onPageChange={setPage}
          pageCount={pageCount}
          siblings={1}
          getHref={pageUrl}
        >
          <PaginationList>
            {({ items }) => (
              <>
                <PaginationItem>
                  <PaginationPrevious render={PageLink} />
                </PaginationItem>
                {items.map((item, index) => (
                  <PaginationItem
                    key={typeof item === "number" ? item : `ellipsis-${index}`}
                  >
                    {typeof item === "number" ? (
                      <PaginationLink page={item} render={PageLink} />
                    ) : (
                      <PaginationEllipsis />
                    )}
                  </PaginationItem>
                ))}
                <PaginationItem>
                  <PaginationNext render={PageLink} />
                </PaginationItem>
              </>
            )}
          </PaginationList>
        </Pagination>
      ) : null}
    </div>
  );
}
