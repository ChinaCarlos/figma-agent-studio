export async function copyText(text: string) {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    // Embedded browsers can leave clipboard permission requests pending forever.
    const copied = await Promise.race([
      navigator.clipboard.writeText(text).then(() => true),
      new Promise<false>((resolve) => {
        timeout = setTimeout(() => resolve(false), 1500);
      }),
    ]);
    if (copied) return true;
  } catch {
    // Figma and browsers without Clipboard API support use the fallback below.
  } finally {
    clearTimeout(timeout);
  }
  const focused = document.activeElement as HTMLElement | null;
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  field.style.cssText =
    "position:fixed;left:0;top:0;width:1px;height:1px;opacity:0";
  // Keep the fallback inside the active modal's focus trap and inert boundary.
  (focused?.closest('[role="dialog"]') ?? document.body).appendChild(field);
  try {
    field.focus();
    field.select();
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    field.remove();
    focused?.focus();
  }
}
