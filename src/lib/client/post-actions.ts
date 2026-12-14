// Card and post-page actions shared by the feeds and the post page. Each call goes to the
// API, which enforces the rules; the UI only reflects the answer.
import { goto } from '$app/navigation';
import { api } from './api.ts';
import { openModeration } from './moderation.svelte.ts';
import { toast } from '#lib/components/toast.svelte.ts';
import type { PostCardData } from '#lib/shared/view-types.ts';

export type ActionHooks = {
	update: (post: PostCardData) => void;
	remove: (id: string) => void;
	report: (post: PostCardData) => void;
	askDelete: (post: PostCardData) => void;
	/** Drops every card by this author from the current list (after a mute, L19). */
	removeAuthor?: (authorId: string) => void;
};

export async function vote(
	post: PostCardData,
	value: -1 | 0 | 1,
	reason: string | undefined,
	hooks: Pick<ActionHooks, 'update'>
) {
	const before = { ...post };
	hooks.update({ ...post, myVote: value });
	const res = await api<{ score: number; myVote: -1 | 0 | 1 }>(`/posts/${post.id}/vote`, {
		body: { value, reason }
	});
	if (res.ok) hooks.update({ ...post, score: res.data.score, myVote: res.data.myVote });
	else {
		hooks.update(before);
		toast('error', res.message);
	}
}

export async function cardAction(action: string, post: PostCardData, hooks: ActionHooks) {
	const link = new URL(post.url, location.origin).toString();
	switch (action) {
		case 'bookmark': {
			const on = !post.bookmarked;
			hooks.update({ ...post, bookmarked: on });
			const res = await api(`/posts/${post.id}/bookmark`, { body: { on } });
			if (!res.ok) {
				hooks.update({ ...post, bookmarked: !on });
				toast('error', res.message);
			} else toast('success', on ? 'Saved to bookmarks' : 'Removed from bookmarks');
			return;
		}
		case 'share':
			if (navigator.share) {
				await navigator.share({ url: link, title: post.title ?? undefined }).catch(() => undefined);
				return;
			}
			// No share sheet (most desktop browsers): copy the link instead.
			await navigator.clipboard?.writeText(link).catch(() => undefined);
			toast('success', 'Link copied');
			return;
		case 'copy':
			await navigator.clipboard?.writeText(link).catch(() => undefined);
			toast('success', 'Link copied');
			return;
		case 'moderate':
			openModeration('post:' + post.id);
			return;
		case 'hide': {
			const res = await api(`/posts/${post.id}/hide`, { body: {} });
			if (res.ok) {
				hooks.remove(post.id);
				toast('success', 'Post hidden');
			} else toast('error', res.message);
			return;
		}
		case 'mute': {
			if (!post.author.id) return;
			const res = await api(`/mute/${post.author.id}`, { body: {} });
			if (res.ok) {
				toast('success', `Muted @${post.author.handle}`);
				hooks.removeAuthor?.(post.author.id);
			} else toast('error', res.message);
			return;
		}
		case 'pin': {
			const on = !post.pinned;
			const res = await api<{ pinned: boolean }>(`/posts/${post.id}/pin`, {
				method: 'PUT',
				body: { on }
			});
			if (!res.ok) return void toast('error', res.message);
			hooks.update({ ...post, pinned: res.data.pinned });
			toast('success', res.data.pinned ? 'Pinned to your profile' : 'Unpinned from your profile');
			return;
		}
		case 'repost': {
			const on = !post.reposted;
			hooks.update({ ...post, reposted: on });
			const res = await api<{ reposted: boolean; count: number }>('/reposts', {
				method: 'PUT',
				body: { kind: 'post', id: post.id, on }
			});
			if (!res.ok) {
				hooks.update({ ...post, reposted: !on });
				toast('error', res.message);
				return;
			}
			hooks.update({ ...post, reposted: res.data.reposted, repostCount: res.data.count });
			toast('success', on ? 'Reposted to your followers' : 'Repost removed');
			return;
		}
		case 'quote':
			await goto(`/new?quote=${post.id}`);
			return;
		case 'edit':
			await goto(`/edit/${post.id}`);
			return;
		case 'delete':
			hooks.askDelete(post);
			return;
		case 'report':
			hooks.report(post);
			return;
	}
}

export async function sendReport(target: string, reason: string, note: string) {
	const res = await api('/reports', { body: { target, reason, note } });
	if (!res.ok && res.code !== 'already_reported') throw new Error(res.message);
}

/** Runs after the member confirms in the delete dialog. */
export async function deletePost(
	post: PostCardData,
	hooks: Pick<ActionHooks, 'remove'>
): Promise<boolean> {
	const res = await api(`/posts/${post.id}`, { method: 'DELETE' });
	if (res.ok) {
		hooks.remove(post.id);
		toast('success', 'Post deleted');
		return true;
	}
	toast('error', res.message);
	return false;
}
