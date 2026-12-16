// A squash merge copies a pull request's commits and description onto main, where GitHub lists every credited author for good.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const AI_NAME = /\b(claude|anthropic|openai|chatgpt|codex|copilot|gemini|cursor ?agent)\b/i;
const CREDIT_LINES = [/^\s*co-authored-by:.*$/gim, /^.*\bgenerated (with|by)\b.*$/gim, /^.*\bnoreply@anthropic\.com\b.*$/gim];

export function aiCredits(text) {
  const found = [];
  for (const pattern of CREDIT_LINES) {
    for (const line of text.match(pattern) ?? []) {
      if (AI_NAME.test(line) && !found.includes(line.trim())) found.push(line.trim());
    }
  }
  return found;
}

export function aiAuthor(name, email) {
  return AI_NAME.test(name) || /@(anthropic|openai)\.com$/i.test(email);
}

function commitsBetween(base, head) {
  const log = execFileSync("git", ["log", "--format=%h%x00%an%x00%ae%x00%B%x1e", `${base}..${head}`], {
    encoding: "utf8",
  });
  return log
    .split("\x1e")
    .map((entry) => entry.replace(/^\n/, ""))
    .filter(Boolean)
    .map((entry) => {
      const [hash, name, email, message] = entry.split("\0");
      return { hash, name, email, message };
    });
}

function problems(commits, description) {
  const found = [];
  for (const commit of commits) {
    if (aiAuthor(commit.name, commit.email)) found.push(`${commit.hash} is authored by ${commit.name} <${commit.email}>`);
    for (const line of aiCredits(commit.message)) found.push(`${commit.hash} message: ${line}`);
  }
  for (const line of aiCredits(description)) found.push(`pull request description: ${line}`);
  return found;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [base, head] = process.argv.slice(2);
  if (!base || !head) {
    console.error("Usage: node scripts/check-attribution.mjs <base> <head>, with the description in PR_BODY.");
    process.exit(2);
  }
  const found = problems(commitsBetween(base, head), process.env.PR_BODY ?? "");
  if (found.length > 0) {
    console.error(
      [
        "This pull request credits an AI tool, and the kit takes no AI attribution:",
        ...found.map((line) => `  ${line}`),
        "Reword the commits without the trailer and with yourself as author (git rebase -i, then reword, or",
        "git commit --amend --reset-author for the last one), take the line out of the description, and push again.",
      ].join("\n"),
    );
    process.exit(1);
  }
  console.log("No AI attribution in this pull request.");
}
