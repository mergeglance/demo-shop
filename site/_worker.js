export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname === "/repairs")
      return new Response("Repairs is temporarily unavailable.", { status: 503 });
    return env.ASSETS.fetch(request);
  },
};
