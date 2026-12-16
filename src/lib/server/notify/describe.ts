// Bell text for each event type, built at read time from the actor and the group count.
import type { EventType } from './events.ts';

export function describeNotification(type: string, actor: string | null, count: number): string {
	const who = actor ?? 'Someone';
	const many = count > 1 ? `${who} and ${count - 1} ${count - 1 === 1 ? 'other' : 'others'}` : who;
	switch (type as EventType) {
		case 'upvote':
			return `${many} upvoted your post`;
		case 'repost':
			return `${many} reposted or quoted your post`;
		case 'follow':
			return `${many} followed you`;
		case 'reply':
			return `${many} replied to you`;
		case 'mention':
			return `${who} mentioned you`;
		case 'feedback':
			return `${who} left feedback on your build`;
		case 'helpful':
			return `${who} marked your feedback helpful`;
		case 'new_build':
			return `${who} posted a new build`;
		case 'hub_devlog':
			return `${who} posted a devlog in a hub you follow`;
		case 'community_post':
			return `${who} posted in a community you follow`;
		case 'ship_friday':
			return 'Ship Friday results are in for your build';
		case 'discover_top':
			return 'Your build earned a top 4 badge on Discover builds';
		case 'mod_action':
			return 'A moderator made a decision on your account';
		case 'mod_report':
			return count > 1 ? `${count} new reports to review` : 'New report to review';
		case 'legal_alert':
			return 'A grievance or legal request needs you';
		case 'admin_signin':
			return 'An admin session started';
		case 'digest':
			return 'This week’s Best of Cleed is ready';
		case 'provider_linked':
			return 'A sign-in method was linked to your account';
		case 'provider_unlinked':
			return 'A sign-in method was removed from your account';
		case 'export_ready':
			return 'Your data export is ready';
		case 'collab_invite':
			return `${who} added you as a collaborator on a build`;
		case 'release_draft':
			return 'A new release is ready for a devlog';
		case 'builder_status':
			return 'Your Builder check has a result';
		case 'dm':
			return `New message from ${who}`;
		case 'dm_request':
			return `${who} wants to message you`;
		case 'trusted':
			return 'A Trusted colleague update';
		default:
			return 'New activity';
	}
}
