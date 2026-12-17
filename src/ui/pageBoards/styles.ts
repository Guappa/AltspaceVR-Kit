const rules: Record<string, Record<string, string | readonly string[]>> = {
  ":where(.page-board) :is(.page-slider,.page-transport,.page-release)": {
    background: "var(--board-card-background,#fff)",
    color: "var(--board-ink,#222)",
    padding: "12px",
    "font-size": "20px",
  },
  ":where(.page-board) .page-slider-input": {
    width: "100%",
    "min-height": "48px",
    "accent-color": "var(--board-action-background,#333)",
  },
  ":where(.page-board) .page-transport": {
    display: "flex",
    gap: "12px",
    "flex-wrap": "wrap",
  },
  ":where(.page-board) .page-transport-button": {
    "min-width": "48px",
    "min-height": "48px",
    padding: "8px 16px",
    font: "inherit",
    background: "var(--board-action-background,#333)",
    color: "var(--board-action-ink,#fff)",
  },
  ":where(.page-board) :is(.page-slider-input,.page-transport-button):focus-visible": {
    "outline-width": "3px",
    "outline-style": "solid",
    "outline-color": "var(--board-focus,#005fcc)",
    "outline-offset": "3px",
  },
  ":where(.page-board) .page-release-title": {
    "font-size": "28px",
    "margin-bottom": "12px",
  },
  ":where(.page-board) :is(.page-release-note,.page-release-message)": {
    "white-space": "pre-wrap",
    "overflow-wrap": "anywhere",
    "margin-bottom": "8px",
  },
  ":where(.page-board)": {
    "box-sizing": "border-box",
    display: "flex",
    "flex-direction": "column",
    gap: "12px",
    padding: ["16px", "18px", "14px"],
    overflow: "hidden",
    background: "var(--board-background,#ddd)",
    color: "var(--board-ink,#222)",
    "font-family": "var(--board-font,sans-serif)",
  },
  ":where(.page-board) .head": {
    display: "flex",
    "align-items": "center",
    "justify-content": "space-between",
    height: "56px",
    "flex-shrink": "0",
  },
  ":where(.page-board) :is(.sign,.purse)": {
    display: "flex",
    "align-items": "center",
    gap: "12px",
    padding: "8px 18px",
    background: "var(--board-title-background,#333)",
    color: "var(--board-title-ink,#fff)",
  },
  ":where(.page-board) .title": {
    "font-size": "32px",
  },
  ":where(.page-board) .amount": {
    "font-size": "28px",
  },
  ":where(.page-board) .cards": {
    display: "flex",
    gap: "var(--board-gap,12px)",
    flex: "1",
    "min-height": "0",
  },
  ":where(.page-board) .card": {
    width: "var(--board-card-width,174px)",
    display: "flex",
    flex: "none",
    "flex-direction": "column",
    position: "relative",
    overflow: "hidden",
    background: "var(--board-card-background,#fff)",
  },
  ":where(.page-board) .pic": {
    height: "94px",
    "background-size": "cover",
    "background-position": "center",
  },
  ":where(.page-board) .body": {
    display: "flex",
    flex: "1",
    "flex-direction": "column",
    "min-height": "0",
    gap: "4px",
    padding: ["10px", "12px", "12px"],
  },
  ":where(.page-board) .name": {
    "font-size": "22px",
    "min-height": "47px",
  },
  ":where(.page-board) .line": {
    flex: "1",
    "min-height": "0",
    overflow: "hidden",
    "white-space": "pre-line",
    "font-size": "18px",
  },
  ":where(.page-board) .price": {
    display: "flex",
    "align-items": "center",
    gap: "6px",
    "font-size": "19px",
  },
  ":where(.page-board) :is(.act,.btn)": {
    display: "flex",
    "align-items": "center",
    "justify-content": "center",
    "flex-shrink": "0",
    background: "var(--board-action-background,#365c48)",
    color: "var(--board-action-ink,#fff)",
    "font-size": "20px",
    height: "40px",
  },
  ":where(.page-board) .off": {
    background: "var(--board-disabled-background,#ccc)",
    color: "var(--board-disabled-ink,#444)",
  },
  ":where(.page-board) .danger": {
    background: "var(--board-danger-background,#803b3b)",
  },
  ":where(.page-board) .badge": {
    position: "absolute",
    top: "8px",
    left: "8px",
    background: "var(--board-badge-background,#444)",
    color: "var(--board-badge-ink,#fff)",
    padding: "3px 10px",
  },
  ":where(.page-board) .current": {
    width: "var(--board-current-width,360px)",
    flex: "none",
    overflow: "hidden",
    background: "var(--board-plaque-background,#333)",
    color: "var(--board-plaque-ink,#fff)",
  },
  ":where(.page-board) .shot": {
    height: "110px",
    "background-size": "cover",
    "background-position": "center",
  },
  ":where(.page-board) .info": {
    padding: ["10px", "16px", "14px"],
    display: "flex",
    "flex-direction": "column",
    gap: "6px",
  },
  ":where(.page-board) .pips": {
    display: "flex",
    gap: "6px",
    "align-items": "center",
  },
  ":where(.page-board) .pip": {
    width: "26px",
    height: "10px",
    background: "var(--board-pip-background,#777)",
  },
  ":where(.page-board) .pip.on": {
    background: "var(--board-pip-active,#ddd)",
  },
  ":where(.page-board) .foot": {
    display: "flex",
    "align-items": "center",
    gap: "12px",
    height: "56px",
    "flex-shrink": "0",
  },
  ":where(.page-board) .note": {
    flex: "1",
    "align-self": "stretch",
    display: "flex",
    "align-items": "center",
    padding: "0 16px",
    background: "var(--board-plaque-background,#333)",
    color: "var(--board-plaque-ink,#fff)",
  },
  ":where(.page-board) .btn": {
    padding: "0 22px",
    height: "50px",
    "white-space": "nowrap",
  },
  ":where(.page-board) [hidden]": {
    display: "none!important",
  },
};

export const PAGE_BOARD_STYLE = Object.entries(rules)
  .map(([selector, declarations]) => {
    const styles = Object.entries(declarations)
      .map(([name, value]) => `${name}:${typeof value === "string" ? value : value.join(" ")}`)
      .join(";");
    return `${selector}{${styles}}`;
  })
  .join("\n");
