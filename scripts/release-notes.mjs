// What a range of changelog releases tells a world's creator, cut to fit in the text an agent gets as its session starts.

// Claude Code swaps hook text over 10,000 characters for a file path and a preview; the start's other lines need the rest
export const NOTE_CHARS = 6500;
// room kept for what's new, however much is breaking
const NEWS_CHARS = 2000;
const HEADLINE_CHARS = 130;
const BREAKING_ENTRY = /^- (?:\*\*)?Breaking:/;

function entriesOf(lines) {
  const entries = [];
  let section = "";
  let current = null;
  for (const line of lines) {
    if (line.startsWith("#")) {
      section = line.replace(/^#+\s*/, "").trim();
      current = null;
    } else if (line.startsWith("- ")) {
      current = { breaking: section === "Breaking" || BREAKING_ENTRY.test(line), lines: [line] };
      entries.push(current);
    } else if (line.trim() === "") {
      if (current) current.lines.push("");
    } else if (/^\s/.test(line) && current) current.lines.push(line);
    else current = null;
  }
  return entries.map(({ breaking, lines: kept }) => ({ breaking, text: kept.join("\n").trimEnd() }));
}

function headline(text) {
  const [first] = text.split("\n");
  return first.length > HEADLINE_CHARS ? `${first.slice(0, HEADLINE_CHARS).replace(/\s+\S*$/, "")} ...` : first;
}

const underReleases = (rows) => rows.map(({ version, entries }) => `## [${version}]\n${entries.join("\n")}`).join("\n\n");

function breakingPart(releases, room) {
  const rows = [];
  const missing = [];
  let left = room;
  for (const { version, entries } of releases) {
    const breaking = entries.filter((entry) => entry.breaking).map((entry) => entry.text);
    if (breaking.length === 0) continue;
    const size = underReleases([{ version, entries: breaking }]).length + 2;
    if (size > left) missing.push(version);
    else {
      rows.push({ version, entries: breaking });
      left -= size;
    }
  }
  return { rows, missing };
}

// One entry from each release in turn, so a long release never crowds out the others.
function newsPart(releases, room) {
  const rows = releases.map(({ version, entries }) => ({
    version,
    waiting: entries.filter((entry) => !entry.breaking).map((entry) => headline(entry.text)),
    entries: [],
  }));
  let left = room - rows.reduce((sum, { version }) => sum + `## [${version}]\n\n`.length, 0);
  let added = true;
  while (added) {
    added = false;
    for (const row of rows) {
      const next = row.waiting[0];
      if (next === undefined || next.length + 1 > left) continue;
      row.entries.push(row.waiting.shift());
      left -= next.length + 1;
      added = true;
    }
  }
  return rows.filter((row) => row.entries.length > 0);
}

// `releases` is newest first, each with its version and its changelog lines, heading included.
export function releaseNotes(releases) {
  const whole = releases.map(({ lines }) => lines.join("\n").trim()).join("\n\n");
  if (whole.length <= NOTE_CHARS) return { shortened: false, whole };
  const read = releases.map(({ version, lines }) => ({ version, entries: entriesOf(lines) }));
  const { rows, missing } = breakingPart(read, NOTE_CHARS - NEWS_CHARS);
  const breaking = underReleases(rows);
  return { shortened: true, breaking, missing, news: underReleases(newsPart(read, NOTE_CHARS - breaking.length)) };
}
