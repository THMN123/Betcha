import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';

/** A QR code for a link (drawn locally: nothing is sent anywhere). */
export const QR: React.FC<{ text: string; size?: number; className?: string; alt?: string }> = ({
  text,
  size = 180,
  className = '',
  alt = 'QR code to join the game',
}) => {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(text, { margin: 1, width: size * 2, color: { dark: '#09090b', light: '#ffffff' }, errorCorrectionLevel: 'M' })
      .then((url) => alive && setSrc(url))
      .catch(() => alive && setSrc(null));
    return () => {
      alive = false;
    };
  }, [text, size]);
  return (
    <div className={`rounded-2xl bg-white p-2 inline-flex ${className}`} style={{ width: size + 16, height: size + 16 }}>
      {src ? <img src={src} alt={alt} width={size} height={size} /> : <div style={{ width: size, height: size }} />}
    </div>
  );
};

export default QR;
