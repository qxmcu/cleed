// Route param matchers. `handle`: /@handle profile URLs (build-spec › Portfolio profile).
import { defineParams } from '@sveltejs/kit/params';

export const params = defineParams({
	handle: (param: string) => (/^@[A-Za-z0-9_]{3,20}$/.test(param) ? param : undefined)
});
