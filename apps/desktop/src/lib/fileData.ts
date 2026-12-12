import { isDesktop, rpc } from "./transport";

/** A file listed in the project's manifest, as bytes. */
export async function readFile(project: string, path: string): Promise<Uint8Array> {
  const { data } = await rpc<{ name: string; data: string }>("file.data", { id: project, path });
  return Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
}

export async function readText(project: string, path: string): Promise<string> {
  return new TextDecoder().decode(await readFile(project, path));
}

/** Gives the user a manifest file: the desktop app shows it in Finder (like the other files), the dev browser downloads it. */
export async function saveFile(project: string, path: string): Promise<void> {
  if (isDesktop) {
    await rpc("file.data", { id: project, path, reveal: true });
    return;
  }
  const bytes = await readFile(project, path);
  const url = URL.createObjectURL(new Blob([bytes as BlobPart]));
  const link = document.createElement("a");
  link.href = url;
  link.download = path;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
