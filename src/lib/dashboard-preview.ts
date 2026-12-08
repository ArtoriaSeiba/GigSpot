const PREVIEW_PAGE_SIZE = 5;

export function dashboardPreviewPage<T>(items: readonly T[], requestedPage: number) {
  const pageCount = Math.max(1, Math.ceil(items.length / PREVIEW_PAGE_SIZE));
  const page = Math.max(1, Math.min(requestedPage, pageCount));
  const start = (page - 1) * PREVIEW_PAGE_SIZE;
  return { page, pageCount, items: items.slice(start, start + PREVIEW_PAGE_SIZE) };
}