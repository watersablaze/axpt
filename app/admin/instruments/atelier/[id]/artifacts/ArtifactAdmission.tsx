"use client";

import { upload } from "@vercel/blob/client";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

export default function ArtifactAdmission({ endpoint, versionId }: { endpoint: string; versionId: string }) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string>();
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!file) { setPreview(undefined); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function admit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || busy) return;
    const form = event.currentTarget;
    const label = new FormData(form).get("label");
    setBusy(true);
    setStatus("Verifying supporting file…");
    try {
      const bytes = await file.arrayBuffer();
      const hash = await crypto.subtle.digest("SHA-256", bytes);
      const sha256 = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
      const item = { sha256, byteLength: file.size, mediaType: file.type, label };
      const payload = JSON.stringify(item);
      const admitStored = () => fetch(endpoint + "&operation=admit", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: payload,
      });
      try {
        await upload(`instruments/edition-artifacts/${versionId}/${sha256}`, file, {
          access: "private", handleUploadUrl: endpoint, contentType: file.type, clientPayload: payload,
        });
      } catch {
        // A prior upload can succeed even when its response is interrupted.
        // Admission still checks the exact private object before binding.
      }
      const result = await admitStored();
      if (!result.ok) throw new Error("Admission failed");
      form.reset();
      setFile(null);
      setStatus("Supporting file admitted.");
      router.refresh();
    } catch {
      setStatus("Supporting file could not be admitted. Check the format, file size and private upload connection.");
    } finally {
      setBusy(false);
    }
  }

  return <form onSubmit={admit}>
    <label>Supporting file, up to 8 MiB <input type="file" accept="application/pdf,image/jpeg,video/mp4"
      disabled={busy} required onChange={event => {
        const next = event.currentTarget.files?.[0];
        if (next && next.size <= 8 * 1024 * 1024 && ["application/pdf", "image/jpeg", "video/mp4"].includes(next.type)) {
          setStatus("");
          setFile(next);
        } else {
          event.currentTarget.value = "";
          setFile(null);
          setStatus("Select a PDF, JPEG or MP4 up to 8 MiB.");
        }
      }} /></label>
    {file && preview && <a href={preview} target="_blank" rel="noopener noreferrer">Inspect selected file ({file.name})</a>}
    <label>Publication label <input name="label" maxLength={191} required disabled={busy} /></label>
    <label><input type="checkbox" required disabled={busy} key={preview} /> I reviewed and approve this exact file for this edition.</label>
    <button disabled={!file || busy}>Upload and admit supporting file</button>
    <p role="status">{status}</p>
  </form>;
}
