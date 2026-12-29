interface AreaFilesEnv {
  ASSETS: { fetch(request: Request): Promise<Response> };
}

interface ByteRange {
  first: number;
  last: number;
}

// null for a header this doesn't serve, which HTTP answers with the whole file
function byteRange(header: string, size: number): ByteRange | "outside" | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (match[1] === "" && match[2] === "")) return null;
  const [, from, to] = match;
  if (from === "") {
    const length = Number(to);
    return length === 0 || size === 0 ? "outside" : { first: Math.max(0, size - length), last: size - 1 };
  }
  const first = Number(from);
  const last = to === "" ? size - 1 : Math.min(Number(to), size - 1);
  if (to !== "" && Number(to) < first) return null;
  return first >= size ? "outside" : { first, last };
}

// The app reads a bundle in ranges and refuses a host that answers one with the whole file.
export default {
  async fetch(request: Request, env: AreaFilesEnv): Promise<Response> {
    const range = request.headers.get("Range");
    if (request.method !== "GET" || range === null) return env.ASSETS.fetch(request);
    const wholeRequest = new Request(request);
    wholeRequest.headers.delete("Range");
    const whole = await env.ASSETS.fetch(wholeRequest);
    const condition = request.headers.get("If-Range");
    if (whole.status !== 200 || (condition !== null && condition !== whole.headers.get("ETag"))) return whole;
    const file = await whole.arrayBuffer();
    const headers = new Headers(whole.headers);
    const wanted = byteRange(range, file.byteLength);
    if (wanted === null) return new Response(file, { headers });
    headers.delete("Content-Length");
    headers.set("Accept-Ranges", "bytes");
    if (wanted === "outside") {
      headers.set("Content-Range", `bytes */${file.byteLength}`);
      return new Response(null, { status: 416, headers });
    }
    headers.set("Content-Range", `bytes ${wanted.first}-${wanted.last}/${file.byteLength}`);
    return new Response(file.slice(wanted.first, wanted.last + 1), { status: 206, headers });
  },
};
