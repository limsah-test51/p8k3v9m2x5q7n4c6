export default {
	fetch(request, env) {
		return env.PORTAL_WORKER.fetch(request);
	},
};
