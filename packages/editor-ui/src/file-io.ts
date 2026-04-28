/**
 * File I/O via the File System Access API where available, falling back to
 * <input type="file"> + Blob download. Tauri integration in P6 will replace
 * both paths with native dialogs.
 */

const MD_TYPES = [
  {
    description: "Markdown",
    accept: { "text/markdown": [".md", ".markdown"] as `.${string}`[] },
  },
];

interface OpenResult {
  filename: string;
  text: string;
  handle: FileSystemFileHandle | null;
}

export async function openMarkdownFile(): Promise<OpenResult | null> {
  if (typeof window.showOpenFilePicker === "function") {
    try {
      const [handle] = await window.showOpenFilePicker({
        types: MD_TYPES,
        multiple: false,
      });
      const file = await handle.getFile();
      return { filename: file.name, text: await file.text(), handle };
    } catch (err) {
      if ((err as DOMException).name === "AbortError") return null;
      // Fall through to <input> — FSA may be blocked in cross-origin iframes
      // (e.g. preview panels) or behind a permissions policy.
      console.warn("FSA open failed, falling back to file input", err);
    }
  }
  return openViaInput();
}

function openViaInput(): Promise<OpenResult | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".md,.markdown,text/markdown";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      resolve({ filename: file.name, text: await file.text(), handle: null });
    };
    input.oncancel = () => resolve(null);
    input.click();
  });
}

export async function saveMarkdownFile(
  text: string,
  suggestedName: string,
  existingHandle: FileSystemFileHandle | null,
): Promise<FileSystemFileHandle | null> {
  if (existingHandle) {
    try {
      const writable = await existingHandle.createWritable();
      await writable.write(text);
      await writable.close();
      return existingHandle;
    } catch (err) {
      console.warn("FSA write failed, falling back to download", err);
    }
  }
  if (typeof window.showSaveFilePicker === "function") {
    try {
      const handle = await window.showSaveFilePicker({
        types: MD_TYPES,
        suggestedName,
      });
      const writable = await handle.createWritable();
      await writable.write(text);
      await writable.close();
      return handle;
    } catch (err) {
      if ((err as DOMException).name === "AbortError") return null;
      console.warn("FSA save failed, falling back to download", err);
    }
  }
  downloadViaBlob(text, suggestedName);
  return null;
}

function downloadViaBlob(text: string, suggestedName: string): void {
  const blob = new Blob([text], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = suggestedName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
