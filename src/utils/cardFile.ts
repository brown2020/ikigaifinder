// Bump when the saved square layout changes. The first admin renderer used
// timestamp-UUID.png, while older owner exports used just the timestamp.
const LAYOUT_VERSION = 1;

export function cardFileName(savedAt: number, id: string) {
  return `${String(savedAt).padStart(13, "0")}-v${LAYOUT_VERSION}-${id}.png`;
}

export function cardFileInfo(path: string, fallbackTime: number) {
  const file = path.split("/").at(-1) ?? "";
  const match = /^(\d{13})(?:-v(\d+))?(?:-([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}))?\.png$/i.exec(file);
  const version = match?.[2] ? Number(match[2]) : match?.[3] ? 1 : 0;
  const timestamp = match ? Number(match[1]) : /^\d{4}-\d{2}-\d{2}T/.test(file) ? Date.parse(file.replace(/\.png$/, "")) : 0;
  return {
    savedAt: timestamp > 0 && timestamp < 1e13 ? timestamp : fallbackTime,
    isCurrent: version >= LAYOUT_VERSION,
  };
}
