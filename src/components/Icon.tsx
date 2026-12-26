const PATHS = {
  play: <path d="M4 2.6v10.8L13.2 8z" fill="currentColor" stroke="none" />,
  pause: <path d="M4.2 2.8h2.6v10.4H4.2zM9.2 2.8h2.6v10.4H9.2z" fill="currentColor" stroke="none" />,
  restart: <path d="M3.1 8a4.9 4.9 0 1 0 1.5-3.5M4.8 1.8v3h3" />,
  sun: (
    <>
      <circle cx="8" cy="8" r="2.9" />
      <path d="M8 1.2v1.7M8 13.1v1.7M1.2 8h1.7M13.1 8h1.7M3.2 3.2l1.2 1.2M11.6 11.6l1.2 1.2M12.8 3.2l-1.2 1.2M4.4 11.6l-1.2 1.2" />
    </>
  ),
  moon: <path d="M13.2 9.8A5.7 5.7 0 0 1 6.2 2.8a5.6 5.6 0 1 0 7 7z" />,
  link: (
    <>
      <path d="M6.7 9.3a3.2 3.2 0 0 0 4.5 0l2-2a3.2 3.2 0 0 0-4.5-4.5L7.6 3.9" />
      <path d="M9.3 6.7a3.2 3.2 0 0 0-4.5 0l-2 2a3.2 3.2 0 0 0 4.5 4.5l1.1-1.1" />
    </>
  ),
  check: <path d="M3.2 8.4l3.1 3.1 6.5-6.8" />,
  menu: <path d="M2.5 4.2h11M2.5 8h11M2.5 11.8h11" />,
  sides: <path d="M8.2 3.5L3.7 8l4.5 4.5M12.7 3.5L8.2 8l4.5 4.5" />,
  chevron: <path d="M6 3.5L10.5 8 6 12.5" />,
  search: (
    <>
      <circle cx="6.9" cy="6.9" r="4.4" />
      <path d="M10.2 10.2l3.6 3.6" />
    </>
  ),
  close: <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />,
  eye: (
    <>
      <path d="M1.4 8S3.8 3.6 8 3.6 14.6 8 14.6 8 12.2 12.4 8 12.4 1.4 8 1.4 8z" />
      <circle cx="8" cy="8" r="1.9" />
    </>
  ),
  eyeOff: (
    <>
      <path d="M1.4 8S3.8 3.6 8 3.6 14.6 8 14.6 8 12.2 12.4 8 12.4 1.4 8 1.4 8z" opacity="0.55" />
      <path d="M2.6 13.4L13.4 2.6" />
    </>
  ),
  film: (
    <>
      <rect x="1.8" y="3" width="12.4" height="10" rx="1.4" />
      <path d="M4.9 3v10M11.1 3v10M1.8 6.3h3.1M1.8 9.7h3.1M11.1 6.3h3.1M11.1 9.7h3.1" />
    </>
  ),
  expand: <path d="M9.6 2.4h4v4M6.4 13.6h-4v-4M13.4 2.6L9.3 6.7M2.6 13.4l4.1-4.1" />,
  cube: (
    <>
      <path d="M8 1.8l5.6 3.1v6.2L8 14.2 2.4 11.1V4.9z" />
      <path d="M2.4 4.9L8 8l5.6-3.1M8 8v6.2" />
    </>
  ),
};

/** Small line icon that inherits the text colour. */
export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg className="icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {PATHS[name]}
    </svg>
  );
}
