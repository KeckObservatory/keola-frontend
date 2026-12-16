// A frame's comments: one per observer, and the page sees everyone's public ones plus the
// observer's own private ones (an admin sees all of them).
import { KoaComment } from './api/types.ts'

/** The comments the page can see, by koaid. */
export type FrameComments = Record<string, KoaComment[]>

/** The observer's own comment on a frame, if any. */
export const own_comment = (list: KoaComment[] | undefined, obsid: number | undefined): KoaComment | undefined =>
  obsid === undefined ? undefined : list?.find((c) => c.obsid === obsid && c.comment)

/** Everyone else's comments on a frame, oldest author id first. */
export const others_comments = (list: KoaComment[] | undefined, obsid: number | undefined): KoaComment[] =>
  (list ?? []).filter((c) => c.obsid !== obsid && c.comment).sort((a, b) => a.obsid - b.obsid)

/** True if a frame has any comment the page can see. */
export const has_comment = (list: KoaComment[] | undefined): boolean => !!list?.some((c) => c.comment)

/** Who wrote a comment, for labels: "you" or "observer 1001". */
export const author_label = (author: number | undefined, me: number | undefined): string | undefined =>
  author === undefined ? undefined : author === me ? 'you' : `observer ${author}`
