"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

const size = (bytes: number) => bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** One of the two files: what's there, a picker to replace it, and a way to take it off. */
export function BadAppleUpload({ file, title, accept, bytes }: { file: string; title: string; accept: string; bytes: number | null }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");

  const upload = (picked: File) => {
    setError(""); setProgress(0);
    const request = new XMLHttpRequest();
    request.open("PUT", `/bad-apple/media/${file}`);
    request.upload.onprogress = (event) => { if (event.lengthComputable) setProgress(event.loaded / event.total); };
    request.onloadend = () => {
      setProgress(null);
      if (input.current) input.current.value = "";
      if (request.status === 204) router.refresh(); else setError(request.responseText || "That didn't upload.");
    };
    request.send(picked);
  };
  const remove = async () => {
    setError("");
    const response = await fetch(`/bad-apple/media/${file}`, { method: "DELETE" });
    if (response.ok) router.refresh(); else setError("That couldn't be removed.");
  };

  return <div className="row">
    <span className="text"><b>{title}</b><small>{error || (progress !== null ? `Uploading… ${Math.round(progress * 100)}%` : bytes ? size(bytes) : "Not uploaded")}</small></span>
    <input ref={input} type="file" accept={accept} hidden onChange={(event) => { const picked = event.target.files?.[0]; if (picked) upload(picked); }} />
    {bytes && progress === null ? <button type="button" className="txt" onClick={remove}>Remove</button> : null}
    <button type="button" className="txt" disabled={progress !== null} onClick={() => input.current?.click()}>{bytes ? "Replace" : "Upload"}</button>
  </div>;
}
