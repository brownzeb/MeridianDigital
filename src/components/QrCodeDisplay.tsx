import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface QrCodeDisplayProps {
  value: string;
  size?: number;
}

export const QrCodeDisplay: React.FC<QrCodeDisplayProps> = ({ value, size = 160 }) => {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let cancelled = false;
    if (!value) {
      setDataUrl('');
      return;
    }
    QRCode.toDataURL(value, {
      width: size,
      margin: 2,
      color: { dark: '#070B14', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [value, size]);

  if (!dataUrl) {
    return (
      <div
        className="bg-slate-900 border border-slate-800 rounded-lg flex items-center justify-center text-xs text-slate-500"
        style={{ width: size, height: size }}
      >
        QR Pending
      </div>
    );
  }

  return (
    <div className="p-2 bg-white rounded-lg inline-block">
      <img src={dataUrl} alt="Cryptocurrency QR Code" width={size} height={size} className="block rounded" />
    </div>
  );
};
