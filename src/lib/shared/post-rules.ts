// Post limits shared by the editor and the server (build-spec › Editor). The server enforces
// every one of them; the editor uses them for counters and early hints.
export const POST_TYPES = ['post', 'discussion', 'devlog', 'build'] as const;
export type PostType = (typeof POST_TYPES)[number];
export const MICRO_MAX = 500;
export const BODY_MAX = 20_000;
export const TITLE_MAX = 150;
export const BUILD_NAME_MAX = 60;
export const ONE_LINER_MAX = 80;
export const MAX_IMAGES = 4;
export const MAX_STACK = 10;
export const MAX_LINKS = 4;
export const BUILD_STATUSES = ['idea', 'wip', 'launched'] as const;
export const FEEDBACK_MODES = ['roast_my_build', 'feedback_welcome', 'just_sharing'] as const;
export const LINK_KINDS = ['live', 'repo', 'store', 'other'] as const;
