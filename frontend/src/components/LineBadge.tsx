import React from 'react';
import { getLineMetaByCodeOrName } from '../constants/lines';

interface LineBadgeProps {
  line: string;
  size?: 'sm' | 'md' | 'lg';
  showName?: boolean;
}

export const LineBadge: React.FC<LineBadgeProps> = ({
  line,
  size = 'md',
  showName = true,
}) => {
  const meta = getLineMetaByCodeOrName(line);

  const sizeClasses = {
    sm: 'text-xs px-2 py-0.5 rounded-full font-medium',
    md: 'text-xs px-2.5 py-1 rounded-md font-semibold shadow-sm',
    lg: 'text-sm px-3 py-1.5 rounded-lg font-bold shadow',
  };

  return (
    <span
      className={`inline-flex items-center gap-1 shrink-0 ${sizeClasses[size]}`}
      style={{
        backgroundColor: meta.colorHex,
        color: meta.textColorHex,
      }}
      title={meta.name}
    >
      <span className="w-2 h-2 rounded-full bg-current opacity-80" />
      {showName ? meta.name : meta.code}
    </span>
  );
};
