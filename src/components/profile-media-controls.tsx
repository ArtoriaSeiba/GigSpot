"use client";

import { useState, type ReactNode } from "react";
import { WorkspaceDialog } from "./workspace-dialog";
import { AudioLines, Pencil, Trash2 } from "lucide-react";

export function ProfileMediaControls({ children }: { children: ReactNode }) {
  return <div className="setroom-profile-media-actions">{children}</div>;
}

export function ProfileMediaControl({ label, editLabel, removeLabel, disabled, onEdit, onRemove, onPreset, displayName, children }: {
  label: string;
  editLabel: string;
  removeLabel: string;
  disabled: boolean;
  onEdit: () => void;
  onRemove?: () => void;
  onPreset: (file: File) => void;
  displayName: string;
  children: ReactNode;
}) {
  const [showChoices, setShowChoices] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState("");
  const isCover = label === "Cover";
  const actionLabel = (onRemove ? "Edit " : "Add ") + label.toLowerCase();
  return (
    <div className="setroom-media-control-group">
      <button type="button" className="workspace-secondary profile-media-edit" disabled={disabled}
        onClick={() => { setError(""); setShowChoices(true); }} aria-haspopup="dialog">
        <Pencil aria-hidden="true" className="size-3.5 shrink-0" />
        {actionLabel}
      </button>
      {children}
      {showChoices && (
        <WorkspaceDialog title={editLabel} busy={preparing} onDismiss={() => setShowChoices(false)} description="Choose a built-in style or upload your own image. Changes take effect when you save the profile.">
          {error && <p role="alert" className="mb-2 text-sm text-red-300">{error}</p>}
          <div className="profile-preset-grid" aria-label="Built-in styles">
            {presets.map((preset) => (
              <button type="button" key={preset.name} className="profile-preset-choice" disabled={disabled || preparing}
                onClick={async () => {
                  setError("");
                  setPreparing(true);
                  try {
                    onPreset(await createPreset(preset, isCover, profileInitials(displayName)));
                    setShowChoices(false);
                  } catch {
                    setError("Could not prepare that image. Try again or upload your own.");
                  } finally {
                    setPreparing(false);
                  }
                }}>
                <span className={isCover ? "profile-preset-swatch" : "profile-preset-swatch profile-preset-avatar"}
                  style={{ background: preset.background, color: preset.accent }} aria-hidden="true">
                  {isCover ? <AudioLines className="size-7" /> : profileInitials(displayName)}
                </span>
                <span>{preset.name}</span>
              </button>
            ))}
          </div>
          <div className="dialog-actions profile-media-dialog-actions mt-4">
            {onRemove && (
              <button type="button" className="profile-media-remove" disabled={disabled || preparing}
                onClick={() => { onRemove(); setShowChoices(false); }}>
                <Trash2 aria-hidden="true" className="size-4 shrink-0" />
                {removeLabel}
              </button>
            )}
            <button type="button" className="workspace-secondary" disabled={preparing} onClick={() => setShowChoices(false)}>Cancel</button>
            <button type="button" className="workspace-primary" disabled={disabled || preparing} onClick={() => { setShowChoices(false); onEdit(); }}>Upload image</button>
          </div>
        </WorkspaceDialog>
      )}
    </div>
  );
}
const presets = [
  { name: "Backstage", background: "#2d221d", accent: "#f3b65b" },
  { name: "Midnight", background: "#172431", accent: "#a2d3f0" },
  { name: "Forest", background: "#172a26", accent: "#a7d7bb" },
] as const;

export function profileInitials(value: string) {
  return value.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((word) => Array.from(word)[0]).join("").toUpperCase() || "GS";
}

export function ProfileCoverPlaceholder() {
  return (
    <div className="profile-cover-placeholder" aria-hidden="true">
      <AudioLines className="size-6" />
      <span className="showprint-label">No cover selected</span>
    </div>
  );
}

async function createPreset(preset: (typeof presets)[number], cover: boolean, initials: string) {
  const canvas = document.createElement("canvas");
  canvas.width = cover ? 640 : 384;
  canvas.height = cover ? 720 : 384;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Image canvas unavailable");
  const { width, height } = canvas;
  ctx.fillStyle = preset.background;
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = preset.accent;
  ctx.globalAlpha = .2;
  ctx.lineWidth = 2;
  for (let radius = 50; radius <= width * (cover ? .44 : .62); radius += 32) {
    ctx.beginPath();
    ctx.arc(width / 2, height * .5, radius, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = preset.accent;
  if (cover) {
    [32, 76, 112, 66, 39].forEach((size, index) => {
      ctx.fillRect((width - 133) / 2 + index * 30, (height - size) / 2, 13, size);
    });
  } else {
    ctx.fillStyle = preset.background;
    ctx.beginPath();
    ctx.arc(width / 2, height / 2, 120, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = preset.accent;
    ctx.font = "700 96px system-ui";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(initials, width / 2, height / 2, 190);
  }
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((image) => image ? resolve(image) : reject(new Error("Could not create image")), "image/png"));
  return new File([blob], preset.name.toLowerCase() + (cover ? "-cover.png" : "-avatar.png"), { type: "image/png" });
}