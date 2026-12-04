import { api, messageFrom } from "../../api";

export type DemandFile = {
  id: string;
  name: string;
  contentType: string;
  sizeBytes: number;
  sha256: string;
  uploaderId: string;
  uploaderName: string;
  revision: number;
  canDelete: boolean;
  isCover: boolean;
  canSetCover: boolean;
  isExternal: boolean;
  sourceLabel: string | null;
  createdAt: string;
};

export function previewUrl(demandId: string, fileId: string): string {
  return `/api/v1/demands/${demandId}/files/${fileId}/preview`;
}

export async function uploadDemandFiles(
  demandId: string, files: File[], onProgress?: (completed: number) => void,
) {
  const created: DemandFile[] = [];
  const failures: string[] = [];
  for (const [index, file] of files.entries()) {
    const body = new FormData();
    body.append("file", file);
    try {
      created.push(await api<DemandFile>('/demands/' + demandId + '/files', { method: "POST", body }));
    } catch (caught) {
      failures.push(file.name + ": " + messageFrom(caught));
    }
    onProgress?.(index + 1);
  }
  return { created, failures };
}
