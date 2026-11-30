import React, { useState, useEffect } from 'react';

interface AuthorAvatarProps {
  name: string;
  avatarUrl?: string | null;
  sizeClass?: string;
  textSizeClass?: string;
  className?: string;
}

const AVATAR_GRADIENTS = [
  'from-amber-500 to-yellow-600 text-[#05070E]',
  'from-emerald-500 to-teal-700 text-white',
  'from-sky-500 to-indigo-700 text-white',
  'from-rose-500 to-pink-700 text-white',
  'from-violet-500 to-purple-700 text-white',
  'from-orange-500 to-amber-700 text-white',
];

function getColorForName(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return AVATAR_GRADIENTS[Math.abs(hash) % AVATAR_GRADIENTS.length];
}

function getInitialLetter(name: string): string {
  const clean = (name || '').trim();
  if (!clean) return 'م';
  return clean.charAt(0).toUpperCase();
}

export const AuthorAvatar: React.FC<AuthorAvatarProps> = ({
  name,
  avatarUrl,
  sizeClass = 'w-10 h-10',
  textSizeClass = 'text-sm',
  className = '',
}) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [avatarUrl]);

  const cleanUrl = (avatarUrl || '').trim();
  const showImage = Boolean(cleanUrl && !imgError);

  if (showImage) {
    return (
      <div
        className={`${sizeClass} rounded-full overflow-hidden border border-[#D4AF37]/70 bg-[#0B1633] shrink-0 ${className}`}
      >
        <img
          src={cleanUrl}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      aria-label={name}
      className={`${sizeClass} rounded-full bg-gradient-to-br ${getColorForName(
        name
      )} border border-white/20 flex items-center justify-center font-black ${textSizeClass} shrink-0 select-none ${className}`}
    >
      {getInitialLetter(name)}
    </div>
  );
};
