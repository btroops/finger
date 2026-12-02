import { useRef, useState, type JSX } from 'react';

interface FileDropZoneProps {
  readonly busy: boolean;
  readonly onFile: (file: File) => void;
}

export function FileDropZone({ busy, onFile }: FileDropZoneProps): JSX.Element {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const pick = (files: FileList | null): void => {
    const file = files?.[0];
    if (file) onFile(file);
  };

  return (
    <div
      className={`dropzone${dragging ? ' dropzone--active' : ''}${busy ? ' dropzone--busy' : ''}`}
      role="button"
      tabIndex={0}
      aria-disabled={busy}
      onClick={() => {
        if (!busy) inputRef.current?.click();
      }}
      onKeyDown={(event) => {
        if (busy) return;
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          inputRef.current?.click();
        }
      }}
      onDragOver={(event) => {
        event.preventDefault();
        if (!busy) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        if (busy) return;
        pick(event.dataTransfer.files);
      }}
    >
      <input
        ref={inputRef}
        className="dropzone__input"
        type="file"
        accept=".txt,.md,text/plain,text/markdown"
        onChange={(event) => {
          pick(event.target.files);
          event.target.value = '';
        }}
      />
      <span className="dropzone__icon" aria-hidden="true">
        ⌨
      </span>
      <span className="dropzone__text">
        <span className="dropzone__title">{busy ? '正在读取文档…' : '拖入 .txt / .md 文档'}</span>
        <span className="dropzone__sub">或点击选择文件 · UTF-8 · 单文件 ≤ 1 MB</span>
      </span>
    </div>
  );
}
