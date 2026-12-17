import type { TestContext } from "node:test";

export class PageElement {
  parent: PageElement | null = null;
  children: PageElement[] = [];
  className = "";
  dataset: Record<string, string> = {};
  hidden = false;
  writes = 0;
  value = "";
  attributes: Record<string, string> = {};
  disabled = false;
  type = "";
  min = "";
  max = "";
  step = "";
  oninput: (() => void) | null = null;
  onclick: (() => void) | null = null;
  setAttribute(name: string, value: string): void {
    this.attributes[name] = value;
  }
  getAttribute(name: string): string | null {
    return this.attributes[name] ?? null;
  }
  style = {
    values: {} as Record<string, string>,
    getPropertyValue: (key: string): string => this.style.values[key] ?? "",
    setProperty: (key: string, value: string): void => {
      this.style.values[key] = value;
      this.writes++;
    },
  };
  classList = {
    contains: (name: string): boolean => this.className.split(" ").includes(name),
    toggle: (name: string, value: boolean): void => {
      const classes = new Set(this.className.split(" ").filter(Boolean));
      if (value) classes.add(name);
      else classes.delete(name);
      this.className = [...classes].join(" ");
      this.writes++;
    },
  };
  get textContent(): string {
    return this.value + this.children.map((child) => child.textContent).join("");
  }
  set textContent(value: string) {
    this.value = value;
    this.children = [];
    this.writes++;
  }
  set innerHTML(markup: string) {
    this.children = [];
    const stack: PageElement[] = [this];
    for (const token of markup.match(/<[^>]+>|[^<]+/g) ?? []) {
      if (token.startsWith("</")) {
        stack.pop();
        continue;
      }
      if (!token.startsWith("<")) {
        if (token.trim()) stack.at(-1)!.value += token;
        continue;
      }
      const element = new PageElement();
      element.className = /class="([^"]*)"/.exec(token)?.[1] ?? "";
      stack.at(-1)!.append(element);
      stack.push(element);
    }
    this.writes++;
  }
  append(child: PageElement): void {
    child.parent = this;
    this.children.push(child);
    this.writes++;
  }
  prepend(child: PageElement): void {
    child.parent = this;
    this.children.unshift(child);
    this.writes++;
  }
  before(child: PageElement): void {
    child.parent = this.parent;
    this.parent!.children.splice(this.parent!.children.indexOf(this), 0, child);
    this.parent!.writes++;
  }
  all(): PageElement[] {
    return this.children.flatMap((child) => [child, ...child.all()]);
  }
  querySelector(selector: string): PageElement | null {
    return this.all().find((element) => element.classList.contains(selector.slice(1))) ?? null;
  }
  getContext(): { font: string; measureText(text: string): { width: number } } {
    return { font: "", measureText: (text) => ({ width: text.length * 8 }) };
  }
}

export function pageDocument(context: TestContext): PageElement {
  const body = new PageElement();
  const previous = Object.getOwnPropertyDescriptor(globalThis, "document");
  context.after(() => {
    if (previous) Object.defineProperty(globalThis, "document", previous);
    else Reflect.deleteProperty(globalThis, "document");
  });
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: { body, head: new PageElement(), querySelector: () => null, createElement: () => new PageElement() },
  });
  return body;
}
