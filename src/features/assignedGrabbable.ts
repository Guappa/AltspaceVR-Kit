export interface AssignedGrabbable {
  refresh(): Promise<void>;
  respawn(): Promise<boolean>;
  dispose(): Promise<void>;
}

export async function wireAssignedGrabbable(
  scene: Pick<BS.Scene, "SendToVisualScripting">,
  options: { graph: string; assignedTo(): string | null; me(): string | undefined },
): Promise<AssignedGrabbable> {
  let disposed = false;
  let work = Promise.resolve();
  const mine = (): boolean => !disposed && Boolean(options.me()) && options.assignedTo() === options.me();
  const send = (action: "allowed" | "home", value: boolean): Promise<void> =>
    scene.SendToVisualScripting(`${options.graph}:${action}`, value);
  const refresh = (): Promise<void> => {
    const sent = work.then(() => send("allowed", mine()));
    work = sent.catch(() => {});
    return sent;
  };
  await refresh();
  return {
    refresh,
    async respawn() {
      if (!mine()) return false;
      let sentHome = false;
      const sent = work.then(async () => {
        if (!mine()) return;
        await send("home", true);
        sentHome = true;
      });
      work = sent.catch(() => {});
      await sent;
      return sentHome;
    },
    async dispose() {
      if (disposed) return;
      disposed = true;
      await refresh();
    },
  };
}
