// Figma relays sandbox messages across nested frames; event.source is not stable.
// Correlate responses with this UI instance instead of relying on its parent frame.
export function createChannelId() {
  // Opaque Figma iframes may not expose the secure-context randomUUID API.
  const bytes = new Uint8Array(16);
  (
    globalThis as unknown as {
      crypto: { getRandomValues(value: Uint8Array): Uint8Array };
    }
  ).crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
export function readPluginMessage(
  data: unknown,
  channelId: string,
): any | undefined {
  const message = (data as any)?.pluginMessage;
  return message &&
    message.channelId === channelId &&
    typeof message.type === "string"
    ? message
    : undefined;
}
