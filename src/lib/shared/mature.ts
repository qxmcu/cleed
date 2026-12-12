// Mature overlay rules (spec: Components → Mature overlay).
// hidden: not shown at all (under-18s, signed-out visitors, adults who haven't opted in).
// blurred: shown behind "Mature: tap to show" for adults who turned on "Show Mature posts".

export type Viewer =
	{ signedIn: false } | { signedIn: true; ageBand: '14-17' | '18+'; showMature: boolean };

export type MatureMode = 'hidden' | 'blurred';

export function matureMode(viewer: Viewer): MatureMode {
	if (!viewer.signedIn) return 'hidden';
	if (viewer.ageBand !== '18+') return 'hidden';
	return viewer.showMature ? 'blurred' : 'hidden';
}

/** Masked words can be revealed only by adults with masking off. */
export function canRevealMasked(viewer: Viewer & { maskSwears?: boolean }): boolean {
	return viewer.signedIn && viewer.ageBand === '18+' && viewer.maskSwears === false;
}
