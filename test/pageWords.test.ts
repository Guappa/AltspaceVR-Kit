import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { catalogProblems, chooseLanguage, type MessageCatalog, pageWords } from "../src/ui/index.ts";
import { PageElement, pageDocument } from "./support/pageDom.ts";

// what a world's language files hold, one per language
const en = {
  welcome: "Welcome to the garden, {name}",
  lanterns: { one: "{count} lantern lit", other: "{count} lanterns lit" },
  odds: "Comes up {chance} of the time",
};
const sv = {
  welcome: "Välkommen till trädgården, {name}",
  lanterns: { one: "{count} lykta tänd", other: "{count} lyktor tända" },
  odds: "Kommer upp {chance} av gångerna",
};
const ru = {
  welcome: "Добро пожаловать в сад, {name}",
  lanterns: { one: "{count} фонарь", few: "{count} фонаря", many: "{count} фонарей", other: "{count} фонаря" },
  odds: "Выпадает в {chance} случаев",
};
const CATALOG = { en, sv, ru };
const NO_BREAK_SPACE = " ";

describe("page words", () => {
  it("says a row in the player's language, with each number formatted for it and the plural form its count needs", () => {
    const words = pageWords(CATALOG, { fallback: "en", browserLanguages: ["sv-SE"] });
    assert.equal(words.language, "sv");
    assert.equal(words.say("welcome", { name: "Anna" }), "Välkommen till trädgården, Anna");
    assert.equal(words.say("lanterns", { count: 1 }), "1 lykta tänd");
    assert.equal(words.say("lanterns", { count: 12_500 }), `12${NO_BREAK_SPACE}500 lyktor tända`);
    const russian = pageWords(CATALOG, { fallback: "en", browserLanguages: ["ru"] });
    assert.deepEqual(
      [1, 3, 5, 21].map((count) => russian.say("lanterns", { count })),
      ["1 фонарь", "3 фонаря", "5 фонарей", "21 фонарь"],
    );
    assert.equal(words.number(0.05, { style: "percent" }), `5${NO_BREAK_SPACE}%`);
  });

  it("takes the app's language over the browser's, by its English name or its own, and the fallback for one it lacks", () => {
    assert.equal(chooseLanguage(["en", "sv"], ["Swedish", "en-US"], "en"), "sv");
    assert.equal(chooseLanguage(["en", "sv"], ["svenska"], "en"), "sv");
    assert.equal(chooseLanguage(["en", "pt-BR"], ["Portuguese"], "en"), "pt-BR");
    assert.equal(chooseLanguage(["en", "pt-BR"], ["pt-PT"], "en"), "pt-BR", "the same language of another region");
    assert.equal(chooseLanguage(["en", "sv"], ["Klingon", undefined, "fr-FR"], "en"), "en");
    assert.equal(
      chooseLanguage(["not a language", "sv"], ["Swedish"], "en"),
      "sv",
      "a file that isn't a language is passed over",
    );
    const words = pageWords(CATALOG, { fallback: "en", browserLanguages: ["sv"] });
    assert.ok(words.useLanguage("Russian"));
    assert.equal(words.say("lanterns", { count: 2 }), "2 фонаря");
    assert.equal(words.useLanguage("Russian"), false);
  });

  it("reads the fallback's row for a key a language lacks, and shows a key or a placeholder nobody filled as it is, warning once", (context) => {
    const warned: string[] = [];
    context.mock.method(console, "warn", (line: string) => void warned.push(line));
    const partial: MessageCatalog<string> = { en, sv: { welcome: sv.welcome } };
    const words = pageWords(partial, { fallback: "en", browserLanguages: ["sv"] });
    assert.equal(words.say("odds", { chance: "5 %" }), "Comes up 5 % of the time");
    assert.equal(words.say("missing"), "missing");
    assert.equal(words.say("welcome"), "Välkommen till trädgården, {name}");
    words.say("welcome");
    assert.equal(warned.length, 2);
    const russianPartial: MessageCatalog<string> = { en, ru: { welcome: ru.welcome, odds: ru.odds } };
    const russian = pageWords(russianPartial, { fallback: "en", browserLanguages: ["ru"] });
    assert.equal(russian.say("lanterns", { count: 21 }), "21 lanterns lit", "the fallback row's own plural rules");
  });

  it("writes a row into a board's element through the board's text fit", (context) => {
    pageDocument(context);
    const element = new PageElement();
    const words = pageWords(CATALOG, { fallback: "en", browserLanguages: ["en"] });
    const style = { family: "Inter", size: 40, minimum: 20, width: 200 };
    const write = words.fitted(
      element as unknown as HTMLElement,
      style,
      (text, font) => text.length * Number.parseInt(font.split(" ")[1]!) * 0.5,
    );
    write("welcome", { name: "Anna" });
    assert.match(element.textContent, /^Welcome to the .*…$/, "too wide at the least size, so it ends in an ellipsis");
    assert.equal(element.style.values["font-size"], "20px");
  });
});

describe("a world's language files", () => {
  it("pass when every language has every key, the same placeholders and the plural forms it needs", () => {
    assert.deepEqual(catalogProblems(CATALOG, "en"), []);
  });

  it("name each key missing, extra or with other placeholders, each plural form a language lacks, and a file that isn't a language", () => {
    const problems = catalogProblems(
      {
        en,
        sv: { welcome: "Välkommen, {player}", lanterns: sv.lanterns, extra: "Hej" },
        ru: { ...ru, lanterns: { one: "{count} фонарь", other: "{count} фонаря" } },
        "not a language": en,
      },
      "en",
    );
    assert.equal(problems.length, 5, problems.join("\n"));
    assert.match(problems[0]!, /sv has no row "odds"/);
    assert.match(problems[1]!, /sv has a row "extra"/);
    assert.match(problems[2]!, /sv's "welcome" fills \{player\} where the fallback fills \{name\}/);
    assert.match(problems[3]!, /ru's "lanterns" .* lacks the few, many forms/);
    assert.match(problems[4]!, /"not a language" isn't a language tag/);
    assert.match(catalogProblems({ sv }, "en")[0]!, /no file for the fallback language "en"/);
  });
});
