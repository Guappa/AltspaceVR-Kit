interface SharedWatch {
  properties: Set<BS.PropertyName>;
  handlers: Set<{ heard: (transform: BS.TransformValue) => void }>;
}

const watches = new WeakMap<BS.GameObject, SharedWatch>();

// The SDK keeps one transform watch per object and the object table hands every lookup of a name the same object, so all watchers of an object share one watch.
export function watchTransform(
  object: BS.GameObject,
  properties: readonly BS.PropertyName[],
  handler: (transform: BS.TransformValue) => void,
): () => void {
  const shared = watches.get(object) ?? { properties: new Set<BS.PropertyName>(), handlers: new Set() };
  watches.set(object, shared);
  const watcher = { heard: handler };
  shared.handlers.add(watcher);
  for (const property of properties) shared.properties.add(property);
  object.WatchTransform([...shared.properties], (transform) => {
    for (const each of shared.handlers) each.heard(transform);
  });
  // the SDK has no way to stop a watch, so after the last watcher stops it runs on and forwards to no one
  return () => {
    shared.handlers.delete(watcher);
    if (shared.handlers.size === 0 && watches.get(object) === shared) watches.delete(object);
  };
}
