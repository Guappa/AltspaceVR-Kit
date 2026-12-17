import { attributeValue, isHttpsUrl, tagAttributes } from "../checks/page-attributes.ts";
import rules from "../unity/Editor/PageAttributeRules.json" with { type: "json" };

function setAttribute(tag: string, name: string, value: string): string {
  const attributes = tagAttributes(tag);
  const found = attributes.find((attribute) => attribute[1]?.toLowerCase() === name);
  const replacement = `${name}="${value.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}"`;
  if (!found) return tag.replace(/\s*\/?>$/, ` ${replacement}>`);
  return tag.slice(0, found.index) + replacement + tag.slice(found.index + found[0].length);
}

export function liveHostPage(html: string, liveHost: string): string {
  if (!isHttpsUrl(liveHost))
    throw new Error("liveHost must be an absolute https URL with a host. Set it to the world's live address and rebuild.");
  const address = new URL(liveHost);
  if (address.username || address.password || address.search || address.hash || address.pathname !== "/")
    throw new Error(
      "liveHost must name only the world's https host, without credentials, path, query or fragment. Remove those parts and rebuild.",
    );
  const base = `${address.origin}/`;
  let scriptFound = false;
  let baseFound = false;
  const tokens = rules.tokens;
  let rewritten = html.replace(new RegExp(tokens, "gi"), (token: string, rawName: string, tagName: string) => {
    const name = (rawName || tagName || "").toLowerCase();
    if (!["html", "script", "base"].includes(name)) return token;
    const opening = token.match(/^<(?:[^"'<>]|"[^"]*"|'[^']*')*>/)?.[0];
    if (!opening) return token;
    if (name === "html") return setAttribute(opening, "world-asset", address.origin) + token.slice(opening.length);
    if (name === "base") {
      baseFound = true;
      return setAttribute(opening, "href", base);
    }
    const source = tagAttributes(opening).find((attribute) => attribute[1]?.toLowerCase() === "src");
    if (!source || !/^(?:\.\/|\/|https:\/\/[^/]+\/)?script\.js(?:[?#].*)?$/i.test(attributeValue(source))) return token;
    scriptFound = true;
    const suffix = /[?#].*$/.exec(attributeValue(source))?.[0] ?? "";
    return setAttribute(opening, "src", `${base}script.js${suffix}`) + token.slice(opening.length);
  });
  if (!scriptFound)
    throw new Error('The page has no script.js tag outside snippets. Add <script src="script.js" defer></script> and rebuild.');
  if (!baseFound) {
    let headFound = false;
    rewritten = rewritten.replace(new RegExp(tokens, "gi"), (token: string, _rawName: string, tagName: string) => {
      if (tagName?.toLowerCase() !== "head" || headFound) return token;
      headFound = true;
      return `${token}\n    <base href="${base}">`;
    });
    if (!headFound) throw new Error("The page has no <head> for its live-host base URL. Add a head element and rebuild.");
  }
  return rewritten;
}
