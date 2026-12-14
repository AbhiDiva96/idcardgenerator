import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, SwitchCamera } from 'lucide-react';
import { Button } from './Button';
import { Modal } from './Modal';

interface Props {
  onCapture: (file: File) => void;
  onCancel: () => void;
}

function explain(err: unknown) {
  const name = err instanceof DOMException ? err.name : '';
  if (name === 'NotAllowedError') return 'Camera access was blocked. Allow it for this site in the browser settings, then try again.';
  if (name === 'NotFoundError') return 'No camera was found on this device.';
  if (name === 'NotReadableError') return 'The camera is being used by another app.';
  return 'The camera could not be started.';
}

export function CameraModal({ onCapture, onCancel }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const [facing, setFacing] = useState<'user' | 'environment'>('user');
  const [deviceCount, setDeviceCount] = useState(1);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let closed = false;
    const stop = () => stream?.getTracks().forEach((t) => t.stop());
    navigator.mediaDevices
      .getUserMedia({ audio: false, video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } } })
      .then(async (s) => {
        stream = s;
        if (closed) return stop(); // dialog closed while the permission prompt was open
        video.current!.srcObject = s;
        const devices = await navigator.mediaDevices.enumerateDevices();
        setDeviceCount(devices.filter((d) => d.kind === 'videoinput').length);
      })
      .catch((err) => !closed && setError(explain(err)));
    return () => {
      closed = true;
      stop();
    };
  }, [facing]);

  const capture = () => {
    const v = video.current!;
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext('2d')!.drawImage(v, 0, 0);
    canvas.toBlob((blob) => {
      if (blob) onCapture(new File([blob], `photo-${Date.now()}.jpg`, { type: 'image/jpeg' }));
      else setError('Could not take the picture. Try again.');
    }, 'image/jpeg', 0.92);
  };

  return createPortal(
    <Modal
      title="Take photo"
      size="lg"
      onClose={onCancel}
      footer={
        <>
          <Button onClick={onCancel}>Cancel</Button>
          {deviceCount > 1 && <Button icon={<SwitchCamera size={16} />} onClick={() => { setReady(false); setError(null); setFacing((f) => (f === 'user' ? 'environment' : 'user')); }}>Switch camera</Button>}
          <Button variant="primary" icon={<Camera size={16} />} disabled={!ready} onClick={capture}>Capture</Button>
        </>
      }
    >
      <div className="stack">
        {error && <span className="error-text" role="alert">{error}</span>}
        {/* mirrored on screen for the front camera only; the saved photo is not mirrored */}
        <video ref={video} className="camera-view" style={{ transform: facing === 'user' ? 'scaleX(-1)' : undefined }} autoPlay playsInline muted onLoadedData={() => setReady(true)} />
      </div>
    </Modal>,
    document.body
  );
}
