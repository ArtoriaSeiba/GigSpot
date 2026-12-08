"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import { motion } from "framer-motion";
import { WorkspaceDialog } from "./workspace-dialog";

export function CreateBandForm({ onCancel }: { onCancel?: () => void }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError("");

    try {
      const res = await fetch("/api/band", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, description })
      });

      if (res.ok) {
        toast.success("Band created!");
        window.location.reload();
      } else {
        const data = await res.json();
        toast.error(data.error || "Failed to create band");
        setError(data.error || "Failed to create band");
      }
    } catch {
      toast.error("Could not connect. Try again.");
      setError("Could not connect. Try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const fields = (
      <form onSubmit={handleCreate} className="space-y-4 text-left">
        {error && (
          <div className="bg-red-500/10 border border-red-500/20 text-red-400 text-sm px-4 py-3 rounded-xl mb-4 text-center">
            {error}
          </div>
        )}
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-zinc-300 ml-1">Band Name</label>
          <input type="text" required value={name} onChange={(e) => setName(e.target.value)} className="w-full glass-input rounded-xl px-4 py-3 text-sm outline-none" placeholder="The Rockers" />
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-zinc-300 ml-1">Description (Optional)</label>
          <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full glass-input rounded-xl px-4 py-3 text-sm outline-none resize-none" placeholder="We play alternative rock..." />
        </div>
        <button type="submit" disabled={isSubmitting} className="workspace-primary mt-4 w-full sm:w-full">
          {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
          Create Band
        </button>
      </form>
  );
  if (onCancel) return (
    <WorkspaceDialog title="Create a new band" busy={isSubmitting} onDismiss={onCancel}>
      {fields}
    </WorkspaceDialog>
  );
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="workspace-panel mx-auto max-w-xl">
      <h2 className="mb-2 text-2xl font-bold">You’re not in a band yet</h2>
      <p className="mb-5 text-zinc-400">Create a band below, or ask a band admin for an invite link.</p>
      {fields}
    </motion.div>
  );
}