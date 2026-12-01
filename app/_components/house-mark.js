// Little house mark used in the header and on the welcome page
export default function HouseMark({ className = "size-7" }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={className}>
      <rect width="32" height="32" rx="8" className="fill-brand-600" />
      <path d="M7 15.5 16 8l9 7.5V24a1 1 0 0 1-1 1h-5.5v-5.5h-5V25H8a1 1 0 0 1-1-1z" fill="#fff" />
    </svg>
  );
}
