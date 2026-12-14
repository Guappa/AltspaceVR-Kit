interface Token {
  kind: "word" | "string" | "punct" | "other";
  text: string;
}

// after these words a slash opens a regular expression rather than dividing
const WORDS_BEFORE_EXPRESSION = new Set(["return", "typeof", "case", "do", "else", "in", "of", "new", "delete", "void", "throw", "instanceof", "yield", "await"]);
const WORD_CHARACTER = /[\w$\\]/;
const IMPORT_CLAUSE_PUNCT = new Set(["{", "}", ",", "*"]);

const opensRegex = (last: Token | undefined): boolean =>
  last === undefined ||
  (last.kind === "punct" && !")]}".includes(last.text)) ||
  (last.kind === "word" && WORDS_BEFORE_EXPRESSION.has(last.text));

// Words, strings and punctuation of TypeScript source, with comments, regex bodies and template text left out as opaque.
function tokensOf(source: string): Token[] {
  const tokens: Token[] = [];
  // the brace depth each open `${` closes at, so its `}` goes back into the template's text
  const substitutionDepths: number[] = [];
  let depth = 0;
  let index = 0;

  const skipPast = (closing: string): void => {
    const end = source.indexOf(closing, index);
    index = end === -1 ? source.length : end + closing.length;
  };

  const readQuoted = (quote: string): string => {
    let text = "";
    for (index++; index < source.length && source[index] !== quote && source[index] !== "\n"; index++) {
      if (source[index] === "\\") index++;
      text += source[index];
    }
    index++;
    return text;
  };

  const readTemplateText = (): void => {
    for (; index < source.length; index++) {
      if (source[index] === "\\") index++;
      else if (source[index] === "`") break;
      else if (source[index] === "$" && source[index + 1] === "{") {
        substitutionDepths.push(depth);
        index += 2;
        tokens.push({ kind: "other", text: "template" });
        return;
      }
    }
    index++;
    tokens.push({ kind: "other", text: "template" });
  };

  const readRegex = (): void => {
    let inClass = false;
    for (index++; index < source.length && source[index] !== "\n"; index++) {
      if (source[index] === "\\") index++;
      else if (source[index] === "[") inClass = true;
      else if (source[index] === "]") inClass = false;
      else if (source[index] === "/" && !inClass) break;
    }
    index++;
    while (index < source.length && /[a-z]/.test(source[index]!)) index++;
    tokens.push({ kind: "other", text: "regex" });
  };

  while (index < source.length) {
    const char = source[index]!;
    const next = source[index + 1];
    if (/\s/.test(char)) index++;
    else if (char === "/" && next === "/") skipPast("\n");
    else if (char === "/" && next === "*") skipPast("*/");
    else if (char === "/" && opensRegex(tokens.at(-1))) readRegex();
    else if (char === '"' || char === "'") tokens.push({ kind: "string", text: readQuoted(char) });
    else if (char === "`") {
      index++;
      readTemplateText();
    } else if (char === "}" && substitutionDepths.at(-1) === depth) {
      substitutionDepths.pop();
      index++;
      readTemplateText();
    } else if (WORD_CHARACTER.test(char)) {
      const start = index;
      while (index < source.length && WORD_CHARACTER.test(source[index]!)) index++;
      tokens.push({ kind: "word", text: source.slice(start, index) });
    } else {
      if (char === "{") depth++;
      if (char === "}") depth--;
      tokens.push({ kind: "punct", text: char });
      index++;
    }
  }
  return tokens;
}

const isFromClause = (tokens: Token[], at: number): boolean => tokens[at]?.text === "from" && tokens[at + 1]?.kind === "string";

function clauseSpecifier(tokens: Token[], keyword: number): string | undefined {
  let at = keyword + 1;
  while (tokens[at] && !isFromClause(tokens, at) && (tokens[at]!.kind === "word" || IMPORT_CLAUSE_PUNCT.has(tokens[at]!.text))) at++;
  if (isFromClause(tokens, at)) return tokens[at + 1]!.text;
  const [equals, require, open, named] = tokens.slice(at, at + 4);
  if (equals?.text === "=" && require?.text === "require" && open?.text === "(" && named?.kind === "string") return named.text;
  return undefined;
}

function dynamicSpecifier(tokens: Token[], keyword: number): string | null {
  const [named, after] = [tokens[keyword + 2], tokens[keyword + 3]];
  return named?.kind === "string" && (after?.text === ")" || after?.text === ",") ? named.text : null;
}

// Every module an import or export in the source names, in all their forms; null for an import() whose path is computed.
export function moduleSpecifiers(source: string): Array<string | null> {
  const tokens = tokensOf(source);
  const specifiers: Array<string | null> = [];
  for (const [at, token] of tokens.entries()) {
    if (token.kind !== "word" || (token.text !== "import" && token.text !== "export")) continue;
    const [before, after] = [tokens[at - 1], tokens[at + 1]];
    if (before?.text === "." || after?.text === ":" || after?.text === ".") continue;
    if (token.text === "import" && after?.text === "(") specifiers.push(dynamicSpecifier(tokens, at));
    else if (token.text === "import" && after?.kind === "string") specifiers.push(after.text);
    else {
      const specifier = clauseSpecifier(tokens, at);
      if (specifier !== undefined) specifiers.push(specifier);
    }
  }
  return specifiers;
}
