export type ReadingCommentScope = "all" | "chapter" | "page";
/** Page identity comes from stored media identity or the provider's exact page URL,
 * never a mutable ordinal or the temporary URL used by a native reader. */
export type ReaderPageIdentity = {
  id: string;
  ticket?: string;
};
export type DiscussionChapter = {
  kind: "native" | "external";
  ref: string;
  label: string;
};
export type CommentAnchor = {
  scope: ReadingCommentScope;
  chapter?: DiscussionChapter;
  page?: ReaderPageIdentity;
  position?: number;
};
