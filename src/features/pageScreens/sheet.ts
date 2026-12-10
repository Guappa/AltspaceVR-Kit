export interface SheetSize {
  width: number;
  height: number;
}

export interface PagePoint {
  x: number;
  y: number;
}

export interface SheetMapping {
  scaleX: number;
  scaleY: number;
  left: number;
  top: number;
}

export interface PageSheet {
  root: HTMLElement;
  toClient(point: PagePoint): PagePoint;
  dispose(): void;
}

export function sheetMapping(
  size: SheetSize,
  visible: { width: number; height: number; pageLeft: number; pageTop: number },
): SheetMapping {
  return {
    scaleX: visible.width / size.width,
    scaleY: visible.height / size.height,
    left: visible.pageLeft,
    top: visible.pageTop,
  };
}

export function clientPoint(point: PagePoint, mapping: SheetMapping, scroll: PagePoint): PagePoint {
  return { x: mapping.left + point.x * mapping.scaleX - scroll.x, y: mapping.top + point.y * mapping.scaleY - scroll.y };
}

// sets the styles and hands back what undoes them
function restyle(element: HTMLElement, styles: Record<string, string>): () => void {
  const style = element.style as unknown as Record<string, string>;
  const before = Object.fromEntries(Object.keys(styles).map((name) => [name, style[name] ?? ""]));
  Object.assign(style, styles);
  return () => Object.assign(style, before);
}

export function pinSheet(size: SheetSize, message: { scene: Pick<BS.Scene, "SendToVisualScripting">; name: string }): PageSheet {
  const found = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  const viewport = found ?? document.createElement("meta");
  const viewportBefore = viewport.content;
  viewport.name = "viewport";
  document.head.append(viewport);
  const root = document.createElement("div");
  Object.assign(root.style, {
    position: "absolute",
    left: "0",
    top: "0",
    width: `${size.width}px`,
    height: `${size.height}px`,
    overflow: "hidden",
  });
  const unstyleBody = restyle(document.body, { margin: "0", overflow: "hidden", transformOrigin: "0 0", transform: "" });
  // a sheet wider than the screen below 1:1 scale makes Android's browser enlarge wrapping text, which outgrows its board
  const unstylePage = restyle(document.documentElement, {
    overflow: "hidden",
    textSizeAdjust: "none",
    webkitTextSizeAdjust: "none",
  });
  document.body.append(root);
  let mapping: SheetMapping;
  const turnBack = (): void => {
    const visible = window.visualViewport;
    mapping = sheetMapping(
      size,
      visible ?? { width: window.innerWidth, height: window.innerHeight, pageLeft: window.scrollX, pageTop: window.scrollY },
    );
    const translation = [mapping.left, mapping.top].map((value) => `${value}px`).join(",");
    const transform = [`translate(${translation})`, `scale(${mapping.scaleX},${mapping.scaleY})`].join(" ");
    if (document.body.style.transform !== transform) document.body.style.transform = transform;
  };
  const pin = (): void => {
    const scale = 1 / window.devicePixelRatio;
    const content = Object.entries({
      width: size.width,
      height: size.height,
      "initial-scale": scale,
      "minimum-scale": scale,
      "maximum-scale": scale,
      "user-scalable": "no",
    })
      .map(([name, value]) => `${name}=${value}`)
      .join(",");
    if (viewport.content !== content) viewport.content = content;
    window.scrollTo(0, 0);
    turnBack();
  };
  window.addEventListener("resize", pin);
  window.visualViewport?.addEventListener("resize", turnBack);
  window.visualViewport?.addEventListener("scroll", turnBack);
  const timer = setInterval(turnBack, 1000);
  pin();
  void message.scene.SendToVisualScripting(message.name, "");
  return {
    root,
    toClient(point) {
      turnBack();
      return clientPoint(point, mapping, { x: window.scrollX, y: window.scrollY });
    },
    dispose() {
      clearInterval(timer);
      window.removeEventListener("resize", pin);
      window.visualViewport?.removeEventListener("resize", turnBack);
      window.visualViewport?.removeEventListener("scroll", turnBack);
      root.remove();
      unstyleBody();
      unstylePage();
      if (found) viewport.content = viewportBefore;
      else viewport.remove();
    },
  };
}
