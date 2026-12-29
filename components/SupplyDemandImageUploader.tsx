'use client';

import { useState, useRef } from 'react';
import { compressImageUnder500KB } from '@/lib/image-compress';

interface Props {
  images: string[];
  onChange: (nextImages: string[]) => void;
  dark?: boolean;
  maxCount?: number;
}

export default function SupplyDemandImageUploader({
  images,
  onChange,
  dark = false,
  maxCount = 3,
}: Props) {
  const [uploading, setUploading] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [errorText, setErrorText] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const remaining = maxCount - images.length;
    if (remaining <= 0) {
      setErrorText(`最多只能上传 ${maxCount} 张图片`);
      return;
    }

    const toProcess = files.slice(0, remaining);
    if (files.length > remaining) {
      setErrorText(`最多上传 ${maxCount} 张图片，已自动选取前 ${remaining} 张`);
    } else {
      setErrorText('');
    }

    setUploading(true);
    const uploadedUrls: string[] = [];

    try {
      for (let i = 0; i < toProcess.length; i++) {
        const rawFile = toProcess[i];
        if (!rawFile.type.startsWith('image/')) {
          setErrorText(`文件「${rawFile.name}」不是图片格式，已跳过`);
          continue;
        }
        setStatusText(`正在压缩并上传第 ${i + 1}/${toProcess.length} 张图片（目标 ≤ 500KB）...`);
        const { file: compressedFile, compressedSize } = await compressImageUnder500KB(rawFile);

        const fd = new FormData();
        fd.append('image', compressedFile);
        const res = await fetch('/api/supply-demand/upload-image', {
          method: 'POST',
          body: fd,
        });
        const json = await res.json();
        if (!res.ok || !json.url) {
          throw new Error(json.error || '上传失败');
        }
        uploadedUrls.push(json.url);
        setStatusText(`已压缩至 ${Math.round(compressedSize / 1024)}KB 并上传成功`);
      }

      if (uploadedUrls.length > 0) {
        onChange([...images, ...uploadedUrls].slice(0, maxCount));
      }
    } catch (err: any) {
      setErrorText(err?.message || '图片处理或上传失败，请重试');
    } finally {
      setUploading(false);
      setTimeout(() => setStatusText(''), 2500);
    }
  };

  const handleRemove = (index: number) => {
    onChange(images.filter((_, idx) => idx !== index));
    setErrorText('');
  };

  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '10px' }}>
        {images.map((url, idx) => (
          <div
            key={`${url}-${idx}`}
            style={{
              position: 'relative',
              aspectRatio: '4 / 3',
              borderRadius: '10px',
              overflow: 'hidden',
              border: dark ? '1px solid rgba(255,255,255,0.18)' : '1px solid #cbd5e1',
              background: dark ? 'rgba(15,23,42,0.7)' : '#f1f5f9',
            }}
          >
            <img
              src={url}
              alt={`上传图片 ${idx + 1}`}
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
            <button
              type="button"
              onClick={() => handleRemove(idx)}
              title="删除此图"
              style={{
                position: 'absolute',
                top: '5px',
                right: '5px',
                width: '24px',
                height: '24px',
                borderRadius: '50%',
                border: 'none',
                background: 'rgba(15, 23, 42, 0.78)',
                color: '#ffffff',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              ✕
            </button>
          </div>
        ))}

        {images.length < maxCount && (
          <button
            type="button"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
            style={{
              aspectRatio: '4 / 3',
              borderRadius: '10px',
              border: dark ? '1.5px dashed rgba(148, 163, 184, 0.45)' : '1.5px dashed #94a3b8',
              background: dark ? 'rgba(15, 23, 42, 0.45)' : '#f8fafc',
              color: dark ? '#cbd5e1' : '#475569',
              cursor: uploading ? 'wait' : 'pointer',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '4px',
              padding: '8px',
              fontSize: '12px',
              fontWeight: 600,
            }}
          >
            <span style={{ fontSize: '20px', lineHeight: 1 }}>{uploading ? '⏳' : '📷'}</span>
            <span>{uploading ? '压缩上传中...' : `上传图片 (${images.length}/${maxCount})`}</span>
            <span style={{ fontSize: '10.5px', opacity: 0.75 }}>自动压缩 ≤500KB</span>
          </button>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleFiles}
        style={{ display: 'none' }}
      />

      {statusText && (
        <div style={{ marginTop: '6px', fontSize: '12px', color: dark ? '#34d399' : '#059669', fontWeight: 600 }}>
          ✓ {statusText}
        </div>
      )}
      {errorText && (
        <div style={{ marginTop: '6px', fontSize: '12px', color: dark ? '#f87171' : '#dc2626', fontWeight: 600 }}>
          ⚠️ {errorText}
        </div>
      )}
    </div>
  );
}
