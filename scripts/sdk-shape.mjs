// node scripts/sdk-shape.mjs [--package <unpacked package>] [--version <x.y.z>]: bs.ts and the values the kit relies on, against the SDK
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = "Runtime/Resources/injection.js";
const ENUMS_PAGE = "Docs/reference/enums.md";
// a detail field counts as documented when it shows this near its event's name in the script
const EVENT_WINDOW = 3000;
const BASE_DEPTH = 10;
const AWAITER = /^(?:var [^;]*;)?return [\w$]+\(this,void 0,void 0,\(?function\*/;
const MEMBER = /(static\s+)?(async\s+)?(?:(get|set)\s+(?=[\w$]+\())?\*?([\w$]+)\(/y;

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// bs.ts split into statements at top-level semicolons and braces, each with the namespace and class it sits in
function statementsOf(source) {
  const code = source.replace(/\/\/[^\n]*/g, "");
  const statements = [];
  const scopes = [];
  let current = "";
  let depth = 0;
  for (const char of code) {
    const scope =
      depth === 0 &&
      char === "{" &&
      /^(?:declare\s+)?(namespace|class|interface|global)\s*([\w$]*)(?:\s+extends\s+([\w$.]+))?/.exec(current.trim());
    if (scope) {
      scopes.push({ kind: scope[1], name: scope[2], base: scope[3] });
      if (scope[1] === "class") statements.push({ scopes: [...scopes], text: "{" });
      current = "";
      continue;
    }
    if (char === "(" || char === "[" || char === "{") depth++;
    else if (char === ")" || char === "]" || (char === "}" && depth > 0)) depth--;
    else if (char === "}" && depth === 0) {
      if (current.trim()) statements.push({ scopes: [...scopes], text: current.trim() });
      scopes.pop();
      current = "";
      continue;
    }
    if (depth === 0 && char === ";") {
      statements.push({ scopes: [...scopes], text: current.trim() });
      current = "";
      continue;
    }
    current += char;
  }
  return statements;
}

function splitTop(list, separator) {
  const parts = [];
  let depth = 0;
  let current = "";
  for (const char of list) {
    if ("([{<".includes(char)) depth++;
    else if (")]}>".includes(char) && !(char === ">" && current.endsWith("="))) depth--;
    if (char === separator && depth === 0) {
      parts.push(current.trim());
      current = "";
    } else current += char;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

// `name(params): type` split into its parameter list and the rest, past nested parentheses
function callParts(text) {
  const open = text.indexOf("(");
  let depth = 0;
  for (let index = open; index < text.length; index++) {
    if (text[index] === "(") depth++;
    else if (text[index] === ")" && --depth === 0) return { params: text.slice(open + 1, index), rest: text.slice(index + 1) };
  }
  return { params: "", rest: "" };
}

const fieldNames = (literal) =>
  splitTop(literal.replace(/^\{|\}$/g, ""), ";")
    .flatMap((part) => splitTop(part, ","))
    .map((part) => /^(?:readonly\s+)?([\w$]+)\??\s*:/.exec(part)?.[1])
    .filter(Boolean);

function eventsOf(parameters, interfaces) {
  const [eventParameter = "", handler = ""] = parameters;
  const events = [...eventParameter.matchAll(/"([\w-]+)"/g)].map((match) => match[1]);
  const detail = /CustomEvent<\s*([\w$]+|\{[\s\S]*\})\s*>/.exec(handler)?.[1];
  const fields = !detail ? [] : detail.startsWith("{") ? fieldNames(detail) : (interfaces.get(detail) ?? []);
  return events.map((event) => ({ event, fields }));
}

// The namespace BS in bs.ts: its classes with their members and events, its values (enums, objects) and functions.
export function declarationsOf(source) {
  const interfaces = new Map();
  const classes = new Map();
  const values = new Map();
  const statements = statementsOf(source);
  for (const { scopes, text } of statements) {
    const owner = scopes.at(-1);
    if (owner?.kind === "interface" && text !== "{") {
      const field = /^(?:readonly\s+)?([\w$]+)\??\s*:/.exec(text)?.[1];
      if (field) interfaces.set(owner.name, [...(interfaces.get(owner.name) ?? []), field]);
    }
  }
  for (const { scopes, text } of statements) {
    const inBs = scopes.some((scope) => scope.kind === "namespace" && scope.name === "BS");
    if (!inBs) continue;
    const prefix = scopes
      .filter((scope) => scope.kind === "namespace" && scope.name !== "BS")
      .map((scope) => `${scope.name}.`)
      .join("");
    const owner = scopes.at(-1);
    if (owner?.kind === "class") {
      const path = `${prefix}${owner.name}`;
      if (!classes.has(path)) classes.set(path, { members: new Map(), events: [], base: owner.base ?? null });
      if (text === "{") continue;
      const entry = classes.get(path);
      const method = /^(static\s+)?([\w$]+)(\?)?\s*(?:<[^(]*>)?\(/.exec(text);
      if (method) {
        const { params, rest } = callParts(text);
        const parameters = splitTop(params, ",");
        if (method[2] === "On") entry.events.push(...eventsOf(parameters, interfaces));
        const shape = {
          kind: "method",
          params: parameters.length,
          required: parameters.filter((parameter) => !/^[\w$]+\?/.test(parameter) && !parameter.startsWith("...")).length,
          static: Boolean(method[1]),
          optional: Boolean(method[3]),
          promise: /^\s*:\s*Promise</.test(rest),
        };
        const known = entry.members.get(method[2]);
        if (!known || known.params < shape.params) entry.members.set(method[2], shape);
        continue;
      }
      const field = /^(static\s+)?(?:readonly\s+)?([\w$]+)(\?)?\s*:/.exec(text);
      if (field) entry.members.set(field[2], { kind: "field", static: Boolean(field[1]), optional: Boolean(field[3]) });
      continue;
    }
    if (owner?.kind !== "namespace") continue;
    const constant = /^const\s+([\w$]+)\s*:\s*([\s\S]*)$/.exec(text);
    if (constant) {
      const type = constant[2].trim();
      const members = type.startsWith("{") ? fieldNames(type) : (interfaces.get(type) ?? null);
      values.set(`${prefix}${constant[1]}`, { kind: "value", members });
    }
    const declaredFunction = /^function\s+([\w$]+)\s*\(/.exec(text);
    if (declaredFunction) values.set(`${prefix}${declaredFunction[1]}`, { kind: "function", members: null });
  }
  return { classes, values };
}

// The index just past the bracket that closes the one at `open`, past strings, templates, comments and regex literals.
export function skipBalanced(text, open) {
  const closing = { "{": "}", "(": ")", "[": "]" };
  const stack = [];
  let previous = "";
  for (let index = open; index < text.length; index++) {
    const char = text[index];
    if (char === '"' || char === "'" || char === "`") {
      index = skipQuoted(text, index);
      previous = char;
      continue;
    }
    if (char === "/" && text[index + 1] === "/") {
      index = text.indexOf("\n", index);
      if (index === -1) return text.length;
      continue;
    }
    if (char === "/" && text[index + 1] === "*") {
      index = text.indexOf("*/", index) + 1;
      continue;
    }
    if (char === "/" && (previous === "" || "(,=:[!&|?{};+-*%<>~^".includes(previous))) {
      index = skipRegex(text, index);
      previous = "/";
      continue;
    }
    if (closing[char]) stack.push(closing[char]);
    else if (char === stack.at(-1)) {
      stack.pop();
      if (stack.length === 0) return index + 1;
    }
    if (!/\s/.test(char)) previous = char;
  }
  return text.length;
}

function skipQuoted(text, start) {
  const quote = text[start];
  for (let index = start + 1; index < text.length; index++) {
    if (text[index] === "\\") index++;
    else if (quote === "`" && text[index] === "$" && text[index + 1] === "{") index = skipBalanced(text, index + 1) - 1;
    else if (text[index] === quote) return index;
  }
  return text.length;
}

function skipRegex(text, start) {
  let inClass = false;
  for (let index = start + 1; index < text.length; index++) {
    const char = text[index];
    if (char === "\\") index++;
    else if (char === "[") inClass = true;
    else if (char === "]") inClass = false;
    else if (char === "/" && !inClass) return index;
    else if (char === "\n") return start;
  }
  return text.length;
}

// top-level commas only, so a default such as `t=(e,s)=>e` stays one parameter
function splitParameters(list) {
  const parts = [];
  let depth = 0;
  let current = "";
  for (let index = 0; index < list.length; index++) {
    const char = list[index];
    if ("([{".includes(char)) depth++;
    else if (")]}".includes(char)) depth--;
    if ((char === '"' || char === "'" || char === "`") && depth >= 0) {
      const end = skipQuoted(list, index);
      current += list.slice(index, end + 1);
      index = end;
      continue;
    }
    if (char === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
    } else current += char;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function parseClassBody(text, open) {
  const end = skipBalanced(text, open) - 1;
  const members = new Map();
  let index = open + 1;
  while (index < end) {
    while (index < end && /[\s;]/.test(text[index])) index++;
    if (index >= end) break;
    MEMBER.lastIndex = index;
    const match = MEMBER.exec(text);
    let name = null;
    let paramsOpen;
    if (match) {
      name = match[4];
      paramsOpen = index + match[0].length - 1;
    } else if (text[index] === "[") {
      paramsOpen = skipBalanced(text, index);
    } else {
      // a class field: skip to the end of its initialiser
      let cursor = index;
      while (cursor < end && text[cursor] !== ";" && text[cursor] !== "}") {
        cursor = "([{".includes(text[cursor]) ? skipBalanced(text, cursor) : cursor + 1;
      }
      index = cursor + 1;
      continue;
    }
    const paramsEnd = skipBalanced(text, paramsOpen);
    const bodyOpen = text.indexOf("{", paramsEnd);
    const bodyEnd = skipBalanced(text, bodyOpen);
    if (name) {
      const parameters = splitParameters(text.slice(paramsOpen + 1, paramsEnd - 1));
      const body = text.slice(bodyOpen + 1, bodyEnd - 1);
      const required = parameters.findIndex((parameter) => parameter.includes("=") || parameter.startsWith("..."));
      const kind = match[3] ?? "method";
      const known = members.get(name);
      members.set(name, {
        kind: known && known.kind !== kind ? "accessor" : kind,
        static: Boolean(match[1]),
        params: parameters.length,
        required: required === -1 ? parameters.length : required,
        variadic: parameters.some((parameter) => parameter.startsWith("...")) || /\barguments\b/.test(body),
        async: Boolean(match[2]) || AWAITER.test(body),
      });
    }
    index = bodyEnd;
  }
  const fields = new Set([...text.slice(open, end).matchAll(/this\.([A-Za-z_$][\w$]*)=(?!=)/g)].map((found) => found[1]));
  return { members, fields };
}

function enumOf(body) {
  const members = new Map();
  for (const [, name, value] of body.matchAll(/[\w$]+\[[\w$]+\.([\w$]+)=(-?[\d.]+)\]=/g)) members.set(name, Number(value));
  for (const [, name, value] of body.matchAll(/[\w$]+\.([\w$]+)="([^"]*)"/g)) if (!members.has(name)) members.set(name, value);
  return members;
}

function objectOf(text, open) {
  const body = text.slice(open + 1, skipBalanced(text, open) - 1);
  const members = new Map();
  for (const [, name, value] of body.matchAll(/(?:^|,)([\w$]+):("[^"]*"|-?[\d.]+)/g))
    members.set(name, value.startsWith('"') ? value.slice(1, -1) : Number(value));
  return members;
}

// a method set on the prototype after the class, as `X.prototype.Name=` or a loop over a list of names; its shape isn't visible
const ADDED_LATER = { kind: "method", static: false, params: 0, required: 0, variadic: true, async: false };

function prototypeAdditions(text, ident) {
  const name = escapeRegExp(ident);
  const added = [...text.matchAll(new RegExp(`(?<![\\w$.])${name}\\.prototype\\.([\\w$]+)=`, "g"))].map((match) => match[1]);
  for (const [, , list] of text.matchAll(new RegExp(`for\\(const ([\\w$]+) of ([\\w$]+)\\)${name}\\.prototype\\[\\1\\]=`, "g"))) {
    const names = new RegExp(`(?<![\\w$.])${escapeRegExp(list)}=\\[([^\\]]*)\\]`).exec(text)?.[1] ?? "";
    added.push(...[...names.matchAll(/"([\w$]+)"/g)].map((match) => match[1]));
  }
  return added;
}

// The first definition of a minified name at or after `from` (else anywhere): a class, an enum, a function, an object or an alias.
function definitionOf(text, ident, from) {
  const name = escapeRegExp(ident);
  const patterns = [
    ["class", new RegExp(`class ${name}(?: extends ([\\w$.]+))?\\{`, "g")],
    ["enum", new RegExp(`\\}\\(${name}\\|\\|\\(${name}=\\{\\}\\)\\)`, "g")],
    ["function", new RegExp(`function ${name}\\(`, "g")],
    ["object", new RegExp(`(?<![\\w$.])${name}=\\{`, "g")],
    ["alias", new RegExp(`(?<![\\w$.])${name}=([A-Za-z_$][\\w$]*)[,;]`, "g")],
  ];
  for (const [kind, pattern] of patterns) {
    const found = [...text.matchAll(pattern)];
    const match = found.find((candidate) => candidate.index >= from) ?? found[0];
    if (!match) continue;
    if (kind === "class") {
      const body = parseClassBody(text, match.index + match[0].length - 1);
      for (const added of prototypeAdditions(text, ident)) if (!body.members.has(added)) body.members.set(added, ADDED_LATER);
      return { kind, at: match.index, base: match[1], ...body };
    }
    if (kind === "enum") {
      const close = match.index;
      const open = text.lastIndexOf("function(", close);
      return { kind, at: match.index, values: enumOf(text.slice(open, close + 1)) };
    }
    if (kind === "object") return { kind, at: match.index, values: objectOf(text, match.index + match[0].length - 1) };
    if (kind === "alias") return definitionOf(text, match[1], from);
    return { kind, at: match.index };
  }
  return null;
}

function exportMaps(text) {
  const maps = [];
  // webpack's export table: `s.d(i,{Scene:()=>jn,...})`, one for the bundle and one for each namespace in it
  for (const match of text.matchAll(/(?<![\w$])[\w$]+\.r\(([\w$]+)\),[\w$]+\.d\(\1,\{/g)) {
    const open = match.index + match[0].length - 1;
    const entries = new Map(
      [...text.slice(open, skipBalanced(text, open)).matchAll(/([\w$]+):\(\)=>([\w$]+)/g)].map(([, name, ident]) => [
        name,
        ident,
      ]),
    );
    maps.push({ ident: match[1], at: match.index, entries });
  }
  return maps;
}

// What a package's page script and docs hold, looked up by the paths bs.ts uses (`Scene`, `Unity.Renderer`, `HandSide`).
export function sdkShapeOf(files) {
  const text = files.get(SCRIPT) ?? "";
  const maps = exportMaps(text);
  const root = maps.find((map) => map.entries.has("Scene") && map.entries.has("GameObject"));
  const cache = new Map();
  const resolve = (pathName) => {
    if (cache.has(pathName)) return cache.get(pathName);
    let map = root;
    const parts = pathName.split(".");
    let definition = null;
    for (const [index, part] of parts.entries()) {
      const ident = map?.entries.get(part);
      if (!ident) break;
      if (index < parts.length - 1) {
        map = maps.find((candidate) => candidate.ident === ident && candidate.entries.has(parts[index + 1]));
        continue;
      }
      definition = definitionOf(text, ident, map.at);
    }
    cache.set(pathName, definition);
    return definition;
  };
  const memberOf = (classPath, member) => {
    let definition = resolve(classPath);
    for (let depth = 0; definition?.kind === "class" && depth < BASE_DEPTH; depth++) {
      if (definition.members.has(member)) return definition.members.get(member);
      if (definition.fields.has(member)) return { kind: "field" };
      if (!definition.base) return null;
      definition = definitionOf(text, definition.base, definition.at);
    }
    return null;
  };
  const eventNear = (event, field) => {
    const literal = `"${event}"`;
    for (let at = text.indexOf(literal); at !== -1; at = text.indexOf(literal, at + 1))
      if (new RegExp(`\\b${escapeRegExp(field)}\\b`).test(text.slice(Math.max(0, at - EVENT_WINDOW), at + EVENT_WINDOW)))
        return true;
    for (const [name, page] of files) {
      if (!name.startsWith("Docs/")) continue;
      for (const section of page.split(/\n(?=#)/))
        if (section.includes(literal) && new RegExp(`\\b${escapeRegExp(field)}\\b`).test(section)) return true;
    }
    return false;
  };
  return {
    resolve,
    memberOf,
    hasEvent: (event) => text.includes(`"${event}"`),
    eventNear,
    documentedEnum: (name) => documentedEnum(files.get(ENUMS_PAGE) ?? "", name),
  };
}

function documentedEnum(page, name) {
  const values = new Map();
  for (const [, member, value] of page.matchAll(new RegExp(`^BS\\.${escapeRegExp(name)}\\.([\\w$]+)\\s*//\\s*(-?\\d+)`, "gm")))
    values.set(member, Number(value));
  return values;
}

const describe = (member) =>
  member
    ? `${member.static ? "static " : ""}${member.async ? "async " : ""}${member.kind} (${member.params ?? "?"} params, ${member.required ?? "?"} required${member.variadic ? ", any number" : ""})`
    : "missing";

const ACCESSORS = { get: "a getter", set: "a setter", accessor: "a getter and setter" };

// a method the SDK defines on each subclass rather than their base, declared by bs.ts on one subclass and left off another
function undeclaredOnSiblings(declared, shape) {
  const baseOf = (classPath) => {
    const base = declared.classes.get(classPath)?.base;
    if (!base) return null;
    const scoped = `${classPath.slice(0, classPath.lastIndexOf(".") + 1)}${base}`;
    return declared.classes.has(scoped) ? scoped : base;
  };
  const declares = (classPath, name) => {
    for (let owner = classPath, depth = 0; owner && depth < BASE_DEPTH; owner = baseOf(owner), depth++)
      if (declared.classes.get(owner)?.members.has(name)) return true;
    return false;
  };
  const problems = new Map();
  for (const classPath of declared.classes.keys()) {
    const base = baseOf(classPath);
    if (!base) continue;
    for (const [sibling, { members }] of declared.classes) {
      if (sibling === classPath || baseOf(sibling) !== base) continue;
      for (const [name, member] of members) {
        const label = `BS.${classPath}${member.static ? "." : "#"}${name}`;
        if (member.kind !== "method" || name === "constructor" || problems.has(label) || declares(classPath, name)) continue;
        if (shape.memberOf(base, name)) continue;
        const found = shape.memberOf(classPath, name);
        if (found?.kind === "method" && Boolean(found.static) === member.static)
          problems.set(
            label,
            `${label}: the SDK has it here as on BS.${sibling}; bs.ts doesn't declare it, so a world's call to it doesn't typecheck.`,
          );
      }
    }
  }
  return [...problems.values()];
}

// Where bs.ts disagrees with a package: `mismatches` fail the check, `unconfirmed` only a run in the app can prove.
export function compareWithSdk(declared, shape, required = []) {
  const mismatches = [];
  const unconfirmed = [];
  for (const [classPath, { members, events }] of declared.classes) {
    const definition = shape.resolve(classPath);
    if (definition?.kind !== "class") {
      mismatches.push(`BS.${classPath}: the SDK exports no such class.`);
      continue;
    }
    for (const [name, member] of members) {
      const found = shape.memberOf(classPath, name);
      const label = `BS.${classPath}${member.static ? "." : "#"}${name}`;
      if (member.kind === "field") {
        if (!found) unconfirmed.push(`${label}: a field the script never sets inside the class; set from outside, or gone.`);
        else if (found.kind === "method")
          mismatches.push(`${label}: bs.ts declares a field; the SDK has a ${describe(found)}, so reading it gives a function.`);
        continue;
      }
      if (!found) {
        if (member.optional)
          unconfirmed.push(`${label}: optional in bs.ts and absent from this SDK, so the kit runs without it.`);
        else if (name !== "constructor") mismatches.push(`${label}: the SDK has no such method.`);
        continue;
      }
      if (found.kind === "field") continue;
      if (found.kind !== "method") {
        mismatches.push(`${label}: bs.ts declares a method; the SDK has ${ACCESSORS[found.kind]}, so calling it throws.`);
        continue;
      }
      if (Boolean(found.static) !== member.static)
        mismatches.push(
          `${label}: bs.ts declares it ${member.static ? "static" : "on instances"}; the SDK has a ${describe(found)}.`,
        );
      if (!found.variadic && member.params > found.params)
        mismatches.push(`${label}: bs.ts passes up to ${member.params} arguments; the SDK takes ${found.params}.`);
      // a script parameter without a default is only known to be required once a later one has a default or is a rest
      if (found.required < found.params && member.required < found.required)
        mismatches.push(
          `${label}: bs.ts lets a caller pass ${member.required} arguments; the SDK requires ${found.required}, with no default for the rest.`,
        );
      if (!member.promise && found.async && name !== "constructor")
        mismatches.push(`${label}: the SDK returns a Promise; bs.ts declares no Promise, so a caller won't wait for it.`);
      if (member.promise && !found.async)
        unconfirmed.push(`${label}: declared to return a Promise; the script doesn't show one.`);
    }
    for (const { event, fields } of events) {
      if (!shape.hasEvent(event)) {
        mismatches.push(`BS.${classPath} event "${event}": the SDK's script never names it.`);
        continue;
      }
      const unseen = fields.filter((field) => !shape.eventNear(event, field));
      if (unseen.length > 0) unconfirmed.push(`BS.${classPath} event "${event}": ${unseen.join(", ")} not seen beside it.`);
    }
  }
  mismatches.push(...undeclaredOnSiblings(declared, shape));
  for (const [valuePath, { kind, members }] of declared.values) {
    const definition = shape.resolve(valuePath);
    if (!definition) {
      mismatches.push(`BS.${valuePath}: the SDK exports no such ${kind}.`);
      continue;
    }
    for (const member of members ?? []) {
      if (definition.values && !definition.values.has(member))
        mismatches.push(`BS.${valuePath}.${member}: the SDK has no such member.`);
    }
    if (definition.values) {
      for (const [member, value] of shape.documentedEnum(valuePath))
        if (definition.values.has(member) && definition.values.get(member) !== value)
          mismatches.push(
            `BS.${valuePath}.${member}: the enums page says ${value}, the script ${definition.values.get(member)}.`,
          );
    }
  }
  for (const pathName of required) {
    const [owner, member] = pathName.split("#");
    if (member && declared.classes.get(owner)?.members.get(member)?.optional) continue;
    if (member) {
      if (!shape.memberOf(owner, member)) mismatches.push(`BS.${pathName}: used by the kit, missing from the SDK.`);
      continue;
    }
    const parts = owner.split(".");
    const definition = shape.resolve(owner) ?? shape.resolve(parts.slice(0, -1).join("."));
    const value = shape.resolve(owner) ? null : parts.at(-1);
    if (!definition || (value && definition.values && !definition.values.has(value)))
      mismatches.push(`BS.${pathName}: used by the kit, missing from the SDK.`);
  }
  return { mismatches: [...new Set(mismatches)], unconfirmed: [...new Set(unconfirmed)] };
}

function fingerprint(declared, shape) {
  const prints = new Map();
  for (const [classPath, { members, events }] of declared.classes) {
    for (const name of members.keys()) prints.set(`BS.${classPath}#${name}`, describe(shape.memberOf(classPath, name)));
    for (const { event, fields } of events)
      prints.set(
        `BS.${classPath} event "${event}"`,
        shape.hasEvent(event)
          ? `named; beside it: ${fields.filter((field) => shape.eventNear(event, field)).join(", ") || "no field"}`
          : "missing",
      );
  }
  for (const valuePath of declared.values.keys()) {
    const definition = shape.resolve(valuePath);
    if (!definition?.values) {
      prints.set(`BS.${valuePath}`, definition?.kind ?? "missing");
      continue;
    }
    for (const [member, value] of definition.values) prints.set(`BS.${valuePath}.${member}`, JSON.stringify(value));
  }
  return prints;
}

// Every declared member, event or enum value whose shape differs between two packages.
export function shapeChanges(declared, before, after) {
  const [old, now] = [fingerprint(declared, before), fingerprint(declared, after)];
  const changes = [];
  for (const key of new Set([...old.keys(), ...now.keys()])) {
    const [was, is] = [old.get(key) ?? "missing", now.get(key) ?? "missing"];
    if (was !== is) changes.push(`${key}: ${was} -> ${is}`);
  }
  return changes.sort();
}

const normalised = (text) => text.replace(/\s+/g, " ");

// Each value the kit relies on, whose page no longer says it in the words it was taken from.
export function assumptionProblems(assumptions, files) {
  return assumptions
    .filter(({ page, text }) => !normalised(files.get(`Docs/${page}`) ?? "").includes(normalised(text)))
    .map(({ id, page, text, where }) =>
      files.has(`Docs/${page}`)
        ? `${id}: Docs/${page} no longer says "${text}" (relied on in ${where}); read the page and update the kit or the entry.`
        : `${id}: Docs/${page} is gone (relied on in ${where}); find where the SDK states it now.`,
    );
}

const kitRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

// the members CAPABILITIES lists, each one the kit or its worlds call
export function capabilityPaths(source) {
  const block = /export const CAPABILITIES = \{([\s\S]*?)\} as const/.exec(source)?.[1] ?? "";
  return [...block.matchAll(/"([A-Z][\w.]*(?:#\w+)?)"/g)].map((match) => match[1]);
}

export function readFolder(root) {
  const files = new Map();
  for (const item of fs.readdirSync(root, { withFileTypes: true, recursive: true })) {
    if (!item.isFile()) continue;
    const relative = path.relative(root, path.join(item.parentPath, item.name)).replaceAll("\\", "/");
    if (relative === SCRIPT || (relative.startsWith("Docs/") && relative.endsWith(".md")))
      files.set(relative, fs.readFileSync(path.join(root, relative), "utf8"));
  }
  return files;
}

export function kitExpectations(root = kitRoot) {
  return {
    declared: declarationsOf(fs.readFileSync(path.join(root, "src/sdk/bs.ts"), "utf8")),
    required: capabilityPaths(fs.readFileSync(path.join(root, "src/sdk/capabilities.ts"), "utf8")),
    assumptions: JSON.parse(fs.readFileSync(path.join(root, "checks/sdk-assumptions.json"), "utf8")),
  };
}

export function checkPackage(files, expectations) {
  const { mismatches, unconfirmed } = compareWithSdk(expectations.declared, sdkShapeOf(files), expectations.required);
  return { mismatches: [...mismatches, ...assumptionProblems(expectations.assumptions, files)], unconfirmed };
}

async function packageFiles(options) {
  if (options.package) return readFolder(options.package);
  const { distOf, downloadPackage } = await import("../checks/sdk-watch.mjs");
  const { readSkills } = await import("./skill-files.mjs");
  const source = JSON.parse(fs.readFileSync(path.join(kitRoot, "checks/sdk-source.json"), "utf8"));
  const version =
    options.version ??
    readSkills()
      .map((skill) => String(skill.sdkChecked ?? "0.0.0"))
      .sort((left, right) => left.localeCompare(right, undefined, { numeric: true }))
      .at(-1);
  const response = await fetch(`${source.registry.replace(/\/$/, "")}/${source.package}`).catch(() => null);
  if (!response?.ok)
    throw new Error(
      `SDK shape: the registry ${source.registry} didn't answer (${response ? `HTTP ${response.status}` : "no connection"}); run again later, or pass --package <unpacked folder>.`,
    );
  return downloadPackage(distOf(await response.json(), version, "pass --version with one the registry lists."));
}

async function main() {
  const argv = process.argv.slice(2);
  const option = (name) => (argv.includes(`--${name}`) ? argv[argv.indexOf(`--${name}`) + 1] : undefined);
  const files = await packageFiles({ package: option("package"), version: option("version") });
  if (!files.has(SCRIPT))
    throw new Error(`SDK shape: the package holds no ${SCRIPT}; point --package at the folder holding package.json.`);
  const { mismatches, unconfirmed } = checkPackage(files, kitExpectations());
  for (const line of unconfirmed) console.log(`unconfirmed: ${line}`);
  if (mismatches.length === 0) {
    console.log(
      `SDK shape: bs.ts, the kit's capabilities and its documented values agree with the SDK (${unconfirmed.length} unconfirmed).`,
    );
    return 0;
  }
  for (const line of mismatches) console.error(`mismatch: ${line}`);
  console.error(
    `SDK shape: ${mismatches.length} mismatch(es). Fix src/sdk/bs.ts or checks/sdk-assumptions.json to match the SDK, or the kit code that relies on them.`,
  );
  return 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(
    (code) => process.exit(code),
    (error) => {
      console.error(error.message);
      process.exit(1);
    },
  );
}
