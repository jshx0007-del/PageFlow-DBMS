const PATHS = {
  staff: 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM9 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM6 17c0-2 1.3-3 3-3s3 1 3 3M15 9h3M15 13h3',
  dashboard: 'M4 4h7v7H4zM13 4h7v4h-7zM13 11h7v9h-7zM4 14h7v6H4z',
  book: 'M5 4.5A2.5 2.5 0 0 1 7.500 2H19v16H7.500A2.500 2.500 0 0 0 5 20.500zM5 20.500A1.500 1.500 0 0 0 6.500 22H19v-4',
  members: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M16 3.500a4 4 0 0 1 0 7.500M18 14.500a7 7 0 0 1 4 6.500',
  swap: 'M4 8h15l-4-4M20 16H5l4 4',
  schema: 'M3 3h7v6H3zM14 15h7v6h-7zM14 3h7v6h-7zM10 6h4M6.500 9v9H14',
  terminal: 'M4 5l7 7-7 7M13 19h7',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  menu: 'M4 6h16M4 12h16M4 18h16',
  close: 'M6 6l12 12M18 6L6 18',
  logout: 'M10 4H4v16h6M16 8l4 4-4 4M9 12h11',
  refresh: 'M20 11a8 8 0 1 0-2.300 6.300M20 5v6h-6',
  play: 'M7 4l13 8-13 8z',
  plus: 'M12 5v14M5 12h14',
};

export default function Icon({ name, size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
