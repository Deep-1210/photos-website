const HEIGHT_PATTERN = ['h-72', 'h-52', 'h-64', 'h-44', 'h-80', 'h-56', 'h-48', 'h-68'];

export default function LoadingSkeleton({ columns = 4, perColumn = 4, label = 'Loading photos…' }) {
  return (
    <div role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      <div className="flex gap-3 sm:gap-4">
        {Array.from({ length: columns }, (_, col) => (
          <div key={col} className="flex flex-1 flex-col gap-3 sm:gap-4">
            {Array.from({ length: perColumn }, (_, row) => (
              <div key={row} className={`skeleton rounded-2xl ${HEIGHT_PATTERN[(col * 3 + row * 5) % HEIGHT_PATTERN.length]}`} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
