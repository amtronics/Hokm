const paths = {
  user: 'M19 21v-2a5 5 0 0 0-5-5h-4a5 5 0 0 0-5 5v2 M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z',
  people: 'M16 20v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2 M13 7.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0Z M16 4.5a3.5 3.5 0 0 1 0 6.5 M18 14a4 4 0 0 1 3 4v2',
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0Z M2 12h20 M12 2c-5.5 5-5.5 15 0 20 5.5-5 5.5-15 0-20Z',
  lock: 'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 15v2',
  book: 'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
  refresh: 'M20 10a8.5 8.5 0 1 0-1 7 M20 4v6h-6',
  plus: 'M12 4v16M4 12h16',
  close: 'M6 6l12 12M6 18 18 6',
  enter: 'M3 12h12m-5-5 5 5-5 5 M14 4h6v16h-6',
  copy: 'M8 8h12v13H8z M4 16V3h11',
  link: 'M9 15l6-6 M10 6l2-2a5.65 5.65 0 0 1 8 8l-2 2 M14 18l-2 2a5.65 5.65 0 0 1-8-8l2-2',
};

export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg className="icon" aria-hidden="true" width="20" height="20" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  );
}
