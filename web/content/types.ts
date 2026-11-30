/** A content page: a guide (/guides/[slug]) or a page for one audience (/for/[slug]).
 * A draft is not in the sitemap, is noindex and is not linked from the footer. */
export interface ContentPage {
  slug: string;
  title: string;
  /** For search results and link previews: about 150 characters */
  description: string;
  draft: boolean;
  /** The planned sections, until the page is written */
  outline: string[];
}
