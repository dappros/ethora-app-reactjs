interface Props {
  width?: number;
  height?: number;
}

export function IconCommunity({ width = 24, height = 24 }: Props) {
  return (
    <svg className="text-gray-500" width={width} height={height} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path
        d="M4 5.5h11a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5H9l-3.5 3v-3H4A1.5 1.5 0 0 1 2.5 13V7A1.5 1.5 0 0 1 4 5.5ZM6.5 9h6M6.5 11.5h4M19 9.5h1A1.5 1.5 0 0 1 21.5 11v6a1.5 1.5 0 0 1-1.5 1.5h-1.5v2.5L15 18.5h-3.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
