export function Avatar({ initials, tint = "blue" }: { initials: string; tint?: string }) {
  return <span className={`avatar avatar-${tint}`}>{initials}</span>;
}
