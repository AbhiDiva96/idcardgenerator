import { useEffect, useId, useMemo, useRef, useState, type DragEvent } from 'react';
import { Camera, Crop, FileSpreadsheet, ImageUp, Upload, X } from 'lucide-react';
import { Button } from './Button';
import { CameraModal } from './CameraModal';
import { ImageCropModal } from './ImageCropModal';

interface DropZoneProps {
  accept: string;
  file: File | null;
  onFile: (file: File | null) => void;
  /** Heading above the zone. */
  title?: string;
  label?: string;
  hint?: string;
  maxMb?: number;
  /** Image already saved on the server, shown until a new file is picked. */
  currentUrl?: string | null;
  /** Preselected crop ratio (width / height). */
  cropAspect?: number;
  /** Open the crop tool as soon as an image is picked. */
  cropOnPick?: boolean;
  /** Offer taking the picture with the device camera. */
  camera?: boolean;
}

// the `accept` attribute only filters the picker, so dropped files need checking here
function isAccepted(file: File, accept: string) {
  return accept.split(',').some((rule) => {
    const r = rule.trim().toLowerCase();
    return r.startsWith('.') ? file.name.toLowerCase().endsWith(r) : file.type === r;
  });
}

const sizeText = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

export function DropZone({ accept, file, onFile, title, label, hint, maxMb = 5, currentUrl, cropAspect, cropOnPick, camera }: DropZoneProps) {
  const input = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const [over, setOver] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [cropping, setCropping] = useState<File | null>(null);
  const [capturing, setCapturing] = useState(false);
  const cameraInput = useRef<HTMLInputElement>(null);

  // browsers only allow a live camera on https or localhost; otherwise hand over to the device's camera app
  const openCamera = () => {
    if (window.isSecureContext) setCapturing(true);
    else cameraInput.current?.click();
  };

  const isImage = accept.includes('image/');
  const fileUrl = useMemo(() => (file && file.type.startsWith('image/') ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => { if (fileUrl) URL.revokeObjectURL(fileUrl); }, [fileUrl]);
  const thumb = fileUrl ?? (!file ? currentUrl : null);

  // a file dropped just outside the zone must not navigate away and lose the form
  useEffect(() => {
    const block = (e: globalThis.DragEvent) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); };
    window.addEventListener('dragover', block);
    window.addEventListener('drop', block);
    return () => {
      window.removeEventListener('dragover', block);
      window.removeEventListener('drop', block);
    };
  }, []);

  const take = (picked: File | undefined) => {
    if (input.current) input.current.value = ''; // lets the same file be picked again
    if (!picked) return;
    if (!isAccepted(picked, accept)) return setError(`“${picked.name}” is not a supported file type.`);
    setError(null);
    const tooBig = picked.size > maxMb * 1024 * 1024;
    // cropping also shrinks large camera photos, so offer that instead of rejecting them
    if (isImage && (tooBig || cropOnPick)) {
      if (!tooBig) onFile(picked); // kept as is if the crop is cancelled
      return setCropping(picked);
    }
    if (tooBig) return setError(`“${picked.name}” is larger than ${maxMb} MB.`);
    onFile(picked);
  };

  const cropExisting = async () => {
    if (file) return setCropping(file);
    try {
      const res = await fetch(currentUrl!, { credentials: 'include' });
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      setCropping(new File([blob], 'image', { type: blob.type }));
    } catch {
      setError('Could not load the saved image.');
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    take(e.dataTransfer.files[0]);
  };

  const Icon = !isImage ? (file ? FileSpreadsheet : Upload) : ImageUp;

  return (
    <div className="field">
      {title && <span className="field-label" id={titleId}>{title}</span>}
      <div
        className={`dropzone ${over ? 'active' : ''} ${file ? 'filled' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }}
        onDrop={onDrop}
      >
        <button type="button" className="dropzone-pick" aria-describedby={title ? titleId : undefined} onClick={() => input.current?.click()}>
          {thumb ? <img className="dropzone-thumb" src={thumb} alt="" /> : <span className="dropzone-icon"><Icon size={20} /></span>}
          <span className="dropzone-text">
            <strong>{over ? 'Drop to upload' : file ? file.name : (label ?? (currentUrl ? 'Drag a new file here, or click to replace' : 'Drag and drop here, or click to browse'))}</strong>
            <span className="faint">{file ? `${sizeText(file.size)} · click or drop to change` : hint}</span>
          </span>
        </button>
        {file && (
          <button type="button" className="dropzone-remove" aria-label={`Remove ${file.name}`} onClick={() => { setError(null); onFile(null); }}>
            <X size={16} />
          </button>
        )}
        <input ref={input} type="file" accept={accept} hidden onChange={(e) => take(e.target.files?.[0])} />
      </div>
      {isImage && (camera || file || currentUrl) && (
        <div className="dropzone-actions">
          {camera && <Button size="sm" icon={<Camera size={14} />} onClick={openCamera}>Take photo</Button>}
          {(file || currentUrl) && <Button size="sm" icon={<Crop size={14} />} onClick={() => void cropExisting()}>Crop image</Button>}
        </div>
      )}
      {camera && <input ref={cameraInput} type="file" accept="image/*" capture="user" hidden onChange={(e) => { take(e.target.files?.[0]); e.target.value = ''; }} />}
      {capturing && <CameraModal onCancel={() => setCapturing(false)} onCapture={(shot) => { setCapturing(false); take(shot); }} />}
      {error && <span className="error-text" role="alert">{error}</span>}
      {cropping && (
        <ImageCropModal file={cropping} aspect={cropAspect} maxMb={maxMb} onCancel={() => setCropping(null)} onDone={(cropped) => { onFile(cropped); setCropping(null); }} />
      )}
    </div>
  );
}
