"use client";

import { useRef, useState } from "react";
import type { DragEvent } from "react";

type Props = {
  accept: string;
  disabled?: boolean;
  className?: string;
  iconClassName?: string;
  description: string;
  onFiles: (files: File[]) => void;
};

export default function DocumentDropzone({
  accept,
  disabled = false,
  className,
  iconClassName,
  description,
  onFiles,
}: Props) {
  const input = useRef<HTMLInputElement>(null);
  const depth = useRef(0);
  const [dragging, setDragging] = useState(false);

  function containsFiles(event: DragEvent) {
    return Array.from(event.dataTransfer.types).includes("Files");
  }

  return (
    <div
      onDragEnter={event => {
        if (!containsFiles(event)) return;
        event.preventDefault();
        if (disabled) return;
        depth.current += 1;
        setDragging(true);
      }}
      onDragOver={event => {
        if (!containsFiles(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = disabled ? "none" : "copy";
      }}
      onDragLeave={() => {
        depth.current = Math.max(0, depth.current - 1);
        if (depth.current === 0) setDragging(false);
      }}
      onDrop={event => {
        if (!containsFiles(event)) return;
        event.preventDefault();
        depth.current = 0;
        setDragging(false);
        if (disabled) return;
        const files = Array.from(event.dataTransfer.files);
        if (files.length) onFiles(files);
      }}
    >
      <button
        type="button"
        className={className}
        data-dragging={dragging && !disabled ? "true" : "false"}
        disabled={disabled}
        onClick={() => input.current?.click()}
      >
        <span aria-hidden="true" className={iconClassName}>+</span>
        <strong>{dragging && !disabled ? "Drop files here" : "Add files"}</strong>
        <small>Drag files here or select from your device</small>
        <small>{description}</small>
      </button>
      <input
        ref={input}
        type="file"
        hidden
        multiple
        accept={accept}
        disabled={disabled}
        aria-label="Choose files"
        onChange={event => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (!disabled && files.length) onFiles(files);
        }}
      />
    </div>
  );
}
