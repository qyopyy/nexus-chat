"use client";

import { useEffect, useState } from "react";
import { Check, FolderOpen, HardDrive, Image as ImageIcon, Loader2 } from "lucide-react";
import Sheet from "@/components/ui/Sheet";
import { toast } from "@/store/app";
import { listVault } from "@/lib/protect";
import { driveFolderNames, PHOTOS_FOLDER, savePhotoToDrive, type PhotoSource } from "@/lib/saveToDrive";
import { haptic } from "@/lib/haptics";

/**
 * Folder picker + progress for "Save to Drive". Opens with the Photos
 * folder selected by default (it's created by the save itself — Drive
 * folders are virtual), Root and every existing folder listed. The photo
 * is only fetched after a folder is tapped.
 */
export default function SaveToDriveSheet({ open, onClose, source, aboveViewer = false }: { open: boolean; onClose: () => void; source: PhotoSource; aboveViewer?: boolean }) {
  const [folders, setFolders] = useState<string[] | null>(null);
  const [busyFolder, setBusyFolder] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (!open) return;
    setFolders(null);
    setBusyFolder(null);
    setProgress(0);
    void listVault()
      .then((files) => setFolders(driveFolderNames(files)))
      .catch(() => setFolders([]));
  }, [open ]);

  const save = async (folder: string) => {
    if (busyFolder !== null) return;
    setBusyFolder(folder);
    setProgress(0);
    haptic.light();
    try {
      const saved = await savePhotoToDrive(source, folder, setProgress);
      toast(`Saved to Drive · ${folder ? `${folder}/` : ""}${saved.name}`, "success");
      onClose();
    } catch (e) {
      toast((e as Error).message || "Couldn't save to Drive", "error");
      setBusyFolder(null);
    }
  };

  const Row = ({ folder, label, hint }: { folder: string; label: string; hint?: string }) => (
    <button
      type="button"
      disabled={busyFolder !== null}
      onClick={() => void save(folder)}
      className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left hover:bg-white/[.06] disabled:opacity-50"
    >
      {folder === PHOTOS_FOLDER ? <ImageIcon className="size-5 shrink-0 text-accent" /> : <FolderOpen className="size-5 shrink-0 text-sub" />}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-txt">{label}</span>
        {hint && <span className="block text-xs text-sub">{hint}</span>}
      </span>
      {busyFolder === folder ? (
        <span className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-sub">
          <Loader2 className="size-4 animate-spin" /> {Math.round(progress * 100)}%
        </span>
      ) : (
        <HardDrive className="size-4 shrink-0 text-faint" />
      )}
    </button>
  );

  return (
    <Sheet open={open} onClose={busyFolder === null ? onClose : () => {}} title="Save to Nexus Drive" rootClassName={aboveViewer ? "z-[100]" : undefined}>
      <div className="space-y-1 p-1">
        <Row folder={PHOTOS_FOLDER} label={PHOTOS_FOLDER} hint={folders?.includes(PHOTOS_FOLDER) ? "Default for photos" : "Default for photos · created on save"} />
        <Row folder="" label="Drive root" />
        {(folders ?? []).filter((f) => f !== PHOTOS_FOLDER).map((f) => (
          <Row key={f} folder={f} label={f} />
        ))}
        {folders === null && (
          <p className="flex items-center gap-2 px-3 py-2 text-xs text-sub">
            <Loader2 className="size-3.5 animate-spin" /> Loading your folders…
          </p>
        )}
        <p className="flex items-start gap-1.5 px-3 pt-2 text-[11px] leading-relaxed text-faint">
          <Check className="mt-0.5 size-3 shrink-0" /> The photo is downloaded and uploaded only when you pick a folder — nothing is fetched in the background.
        </p>
      </div>
    </Sheet>
  );
}
