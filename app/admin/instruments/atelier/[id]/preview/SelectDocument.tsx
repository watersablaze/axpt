"use client";

import { useEffect, useState } from "react";

export default function SelectDocument({ admit, maxBytes }: { admit: (form: FormData) => Promise<void>; maxBytes: number }) {
  const [file, setFile] = useState<File>();
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    if (!file) {
      setUrl("");
      return;
    }
    let disposed = false;
    let preview = "";
    setUrl("");
    void file.slice(0, 5).text().then(header => {
      if (disposed) return;
      if (header !== "%PDF-") {
        setError("Choose a valid PDF.");
        return;
      }
      preview = URL.createObjectURL(new Blob([file], { type: "application/pdf" }));
      setUrl(preview);
    }).catch(() => {
      if (!disposed) setError("The selected PDF could not be read.");
    });
    return () => {
      disposed = true;
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [file]);

  return (
    <form action={admit}>
      <label>Edition PDF (up to 900 KiB)
        <input name="pdf" type="file" accept="application/pdf,.pdf" required onChange={event => {
          const selected = event.currentTarget.files?.[0];
          setUrl("");
          setFile(selected && selected.size <= maxBytes ? selected : undefined);
          setError(selected && selected.size > maxBytes ? "Choose a PDF within the admission limit." : "");
        }} />
      </label>
      {error && <p role="status">{error}</p>}
      {file && url && (
        <>
          <a href={url} target="_blank" rel="noreferrer">Open selected PDF in a new tab</a>
          <iframe src={url} title="Selected edition PDF" />
          <label><span><input type="checkbox" required key={url} /> I reviewed the selected edition.</span></label>
        </>
      )}
      <button type="submit" disabled={!file || !url}>Admit immutable PDF</button>
    </form>
  );
}
