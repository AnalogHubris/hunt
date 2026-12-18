export function IconChevron({ dir }: { dir: "left" | "right" }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={dir === "left" ? "M14 6 8 12l6 6" : "M10 6l6 6-6 6"} />
    </svg>
  );
}
