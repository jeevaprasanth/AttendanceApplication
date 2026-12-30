import React, { useEffect, useState } from 'react';
import { getApiBase } from '../../utils/api.js';

export function resolveAvatarUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (/^(https?:|data:image\/)/i.test(trimmed)) return trimmed;
  try {
    const apiOrigin = new URL(getApiBase()).origin;
    return trimmed.startsWith('/') ? `${apiOrigin}${trimmed}` : `${apiOrigin}/${trimmed}`;
  } catch {
    return trimmed;
  }
}

export function getInitials(name) {
  return String(name || 'User')
    .split(' ')
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

export default function UserAvatar({
  src,
  name,
  className = 'w-12 h-12',
  textClassName = 'text-sm',
  alt,
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);
  const resolved = resolveAvatarUrl(src);
  const showImage = Boolean(resolved && !failed);

  return (
    <div
      className={`${className} rounded-full overflow-hidden shrink-0 flex items-center justify-center bg-gradient-to-br from-[#4F6DF5] to-[#1E40AF] text-white font-bold select-none ${textClassName}`}
    >
      {showImage ? (
        <img
          src={resolved}
          alt={alt || name || 'Profile'}
          className="w-full h-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <span>{getInitials(name)}</span>
      )}
    </div>
  );
}
