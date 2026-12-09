export interface LineMeta {
  code: string;
  name: string;
  colorHex: string;
  textColorHex: string;
}

export const LINE_CONFIG: Record<string, LineMeta> = {
  RED: {
    code: 'RED',
    name: 'Red Line',
    colorHex: '#E31E24',
    textColorHex: '#FFFFFF',
  },
  YELLOW: {
    code: 'YELLOW',
    name: 'Yellow Line',
    colorHex: '#FDB913',
    textColorHex: '#1E293B',
  },
  BLUE: {
    code: 'BLUE',
    name: 'Blue Line',
    colorHex: '#0072BC',
    textColorHex: '#FFFFFF',
  },
  BLUE_BRANCH: {
    code: 'BLUE_BRANCH',
    name: 'Blue Line Branch',
    colorHex: '#0072BC',
    textColorHex: '#FFFFFF',
  },
  GREEN: {
    code: 'GREEN',
    name: 'Green Line',
    colorHex: '#00A651',
    textColorHex: '#FFFFFF',
  },
  VIOLET: {
    code: 'VIOLET',
    name: 'Violet Line',
    colorHex: '#802F8E',
    textColorHex: '#FFFFFF',
  },
  PINK: {
    code: 'PINK',
    name: 'Pink Line',
    colorHex: '#EC4899',
    textColorHex: '#FFFFFF',
  },
  MAGENTA: {
    code: 'MAGENTA',
    name: 'Magenta Line',
    colorHex: '#B81D7E',
    textColorHex: '#FFFFFF',
  },
  GREY: {
    code: 'GREY',
    name: 'Grey Line',
    colorHex: '#808285',
    textColorHex: '#FFFFFF',
  },
  ORANGE: {
    code: 'ORANGE',
    name: 'Airport Express',
    colorHex: '#F58220',
    textColorHex: '#FFFFFF',
  },
  GOLDEN: {
    code: 'GOLDEN',
    name: 'Golden Line',
    colorHex: '#A47E28',
    textColorHex: '#FFFFFF',
  },
  CYAN: {
    code: 'CYAN',
    name: 'Rapid Metro',
    colorHex: '#00ADEF',
    textColorHex: '#FFFFFF',
  },
  AQUA: {
    code: 'AQUA',
    name: 'Aqua Line',
    colorHex: '#00A99D',
    textColorHex: '#FFFFFF',
  },
  NAMO_BHARAT: {
    code: 'NAMO_BHARAT',
    name: 'Namo Bharat',
    colorHex: '#F15A29',
    textColorHex: '#FFFFFF',
  },
  MEERUT_METRO: {
    code: 'MEERUT_METRO',
    name: 'Meerut Metro',
    colorHex: '#008FD5',
    textColorHex: '#FFFFFF',
  },
};

export const FRIEND_COLORS = [
  '#4F46E5', // Indigo
  '#E11D48', // Rose
  '#0D9488', // Teal
  '#9333EA', // Purple
  '#EA580C', // Orange
  '#0284C7', // Sky
  '#C026D3', // Fuchsia
  '#65A30D', // Lime
];

export const getFriendColor = (index: number): string =>
  FRIEND_COLORS[index % FRIEND_COLORS.length];

export const getLineMetaByCodeOrName = (lineCodeOrName: string): LineMeta => {
  if (!lineCodeOrName) {
    return { code: 'UNKNOWN', name: 'Unknown Line', colorHex: '#64748B', textColorHex: '#FFFFFF' };
  }

  const cleanInput = lineCodeOrName.trim().toUpperCase().replace(/\s+/g, '_');

  if (LINE_CONFIG[cleanInput]) {
    return LINE_CONFIG[cleanInput];
  }

  const lower = lineCodeOrName.trim().toLowerCase();
  if (lower.includes('rapid metro')) {
    return LINE_CONFIG.CYAN;
  }

  const matchByName = Object.values(LINE_CONFIG).find(
    (item) => item.name.toLowerCase() === lower
  );

  if (matchByName) {
    return matchByName;
  }

  return {
    code: cleanInput,
    name: lineCodeOrName,
    colorHex: '#475569',
    textColorHex: '#FFFFFF',
  };
};
