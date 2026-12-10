export function SkeletonRows({ count = 4 }: { count?: number }) {
  return (
    <div style={{ padding: "16px 20px" }} aria-hidden="true">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="skeleton skeleton-row" />
      ))}
    </div>
  );
}
