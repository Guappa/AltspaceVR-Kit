# Area files

A Cloudflare Worker that hosts the `.bee` files of areas loaded on demand. The app reads such a file in parts, by HTTP range
requests, and Cloudflare's own file serving is known to answer those with the whole file, which the app refuses. This Worker
answers each range with just its part. A host that already answers `206` needs none of it.

1. Copy this folder into the world's repo and give the Worker a name in `wrangler.jsonc`.
2. Put the `.bee` files in `files/`. Cloudflare limits the size of one
   ([limits](https://developers.cloudflare.com/workers/platform/limits/)).
3. Deploying publishes them for anyone with the address, so get the creator's yes first. Then run
   `npx wrangler login` once and `npx wrangler deploy`.
4. Check it: `curl -s -o /dev/null -w "%{http_code}" -H "Range: bytes=0-99" https://<address>/<file>.bee` prints `206`.

Every request runs the Worker and counts towards the account's
[Workers limits](https://developers.cloudflare.com/workers/platform/limits/). A new build under the same name replaces the
file; the SDK's [Encrypted Bundles](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/encrypted-bundles.md#hosting) page
says when players get it.
