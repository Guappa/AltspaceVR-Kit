export type FollowingPanelMode = "dismissed" | "following" | "pinned";

export interface FollowingPanel {
  summon(): Promise<boolean>;
  pin(): Promise<boolean>;
  dismiss(): Promise<void>;
  refreshPermission(): Promise<void>;
  mode(): FollowingPanelMode;
  dispose(): Promise<void>;
}

export async function wireFollowingPanel(
  scene: Pick<BS.Scene, "SendToVisualScripting">,
  { graph, allowed }: { graph: string; allowed(): boolean },
): Promise<FollowingPanel> {
  let mode: FollowingPanelMode = "dismissed";
  let disposed = false;
  let work = Promise.resolve();
  const change = (next: FollowingPanelMode): Promise<void> => {
    const sent = work.then(async () => {
      const admitted = !disposed && allowed() ? next : "dismissed";
      await scene.SendToVisualScripting(`${graph}:mode`, admitted);
      mode = admitted;
    });
    work = sent.catch(() => {});
    return sent;
  };
  await change("dismissed");
  const request = async (next: FollowingPanelMode): Promise<boolean> => {
    if (disposed || !allowed()) return false;
    await change(next);
    return mode === next;
  };
  return {
    summon: () => request("following"),
    pin: () => (mode === "dismissed" ? Promise.resolve(false) : request("pinned")),
    dismiss: () => change("dismissed"),
    async refreshPermission() {
      if (!allowed()) await change("dismissed");
    },
    mode: () => mode,
    async dispose() {
      if (disposed) return;
      disposed = true;
      await change("dismissed");
    },
  };
}
