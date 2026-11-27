import Link from "next/link";

export default function NotFound() {
  return <main className="not-found"><span className="not-found-code">404</span><h1>This route isn’t on the map.</h1><p>The page may have moved, or the address may be incorrect.</p><Link href="/">Back to fleet overview <span>→</span></Link></main>;
}
