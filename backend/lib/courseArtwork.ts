
type CourseLike = {
  title?: string;
  category?: string;
  school?: string;
  program?: string;
  code?: string;
  image?: string | null;
  imageUrl?: string | null;
};

type Artwork = {
  label: string;
  symbol: string;
  start: string;
  end: string;
};

const subjects: Array<[RegExp, Artwork]> = [
  [/\b(law|legal|justice|criminology|constitutional)\b/i,
    { label: 'LAW', symbol: '⚖', start: '#172554', end: '#4f46e5' }],
  [/\b(art|arts|design|creative|music|literature|humanities)\b/i,
    { label: 'ARTS', symbol: '✦', start: '#be185d', end: '#f97316' }],
  [/\b(computer|computing|software|programming|ict|cyber|information technology)\b/i,
    { label: 'TECHNOLOGY', symbol: '⌘', start: '#0f766e', end: '#2563eb' }],
  [/\b(medicine|medical|health|nursing|pharmacy|clinical|anatomy)\b/i,
    { label: 'HEALTH SCIENCES', symbol: '+', start: '#047857', end: '#14b8a6' }],
  [/\b(business|management|entrepreneurship|marketing|commerce)\b/i,
    { label: 'BUSINESS', symbol: '▣', start: '#1d4ed8', end: '#7c3aed' }],
  [/\b(accounting|finance|economics|banking)\b/i,
    { label: 'FINANCE', symbol: '◈', start: '#0f766e', end: '#65a30d' }],
  [/\b(engineering|mechanical|electrical|civil|architecture)\b/i,
    { label: 'ENGINEERING', symbol: '⚙', start: '#334155', end: '#0284c7' }],
  [/\b(science|biology|chemistry|physics|laboratory)\b/i,
    { label: 'SCIENCE', symbol: '✳', start: '#4338ca', end: '#0891b2' }],
  [/\b(education|teaching|pedagogy)\b/i,
    { label: 'EDUCATION', symbol: '✎', start: '#a16207', end: '#ea580c' }],
  [/\b(psychology|sociology|social|development)\b/i,
    { label: 'SOCIAL SCIENCES', symbol: '◎', start: '#7c3aed', end: '#db2777' }]
];

const general: Artwork = {
  label: 'STUDYLINK',
  symbol: '✦',
  start: '#1e3a8a',
  end: '#6366f1'
};

export function getDefaultCourseArtwork(
  course: CourseLike
): string {
  const keywords = [
    course.school,
    course.program,
    course.category,
    course.title,
    course.code
  ].filter(Boolean).join(' ');

  const artwork =
    subjects.find(([pattern]) => pattern.test(keywords))?.[1] ??
    general;

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg"
         viewBox="0 0 900 450">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop stop-color="${artwork.start}"/>
          <stop offset="1" stop-color="${artwork.end}"/>
        </linearGradient>
      </defs>

      <rect width="900" height="450" fill="url(#bg)"/>

      <circle cx="770" cy="60" r="210"
              fill="#ffffff" opacity=".07"/>
      <circle cx="120" cy="420" r="230"
              fill="#ffffff" opacity=".07"/>

      <rect x="42" y="42" width="816" height="366"
            rx="24" fill="none" stroke="#ffffff"
            stroke-opacity=".25" stroke-width="2"/>

      <text x="80" y="206"
            font-size="110" fill="#ffffff"
            font-family="Arial,sans-serif">
        ${artwork.symbol}
      </text>

      <text x="80" y="295"
            font-size="48" font-weight="bold"
            letter-spacing="3" fill="#ffffff"
            font-family="Arial,sans-serif">
        ${artwork.label}
      </text>

      <text x="82" y="347"
            font-size="23" fill="#ffffff"
            opacity=".84"
            font-family="Arial,sans-serif">
        STUDYLINK LEARNING HUB
      </text>
    </svg>
  `;

  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

export function getCourseArtwork(course: CourseLike): string {
  const customImage = course.imageUrl || course.image;

  return typeof customImage === 'string' && customImage.trim()
    ? customImage.trim()
    : getDefaultCourseArtwork(course);
}
