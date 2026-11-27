"use client";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <main className="not-found"><span className="not-found-code">Something went wrong</span><h1>We lost the route for a moment.</h1><p>Your fleet workspace couldn’t load this view.</p><button className="button-primary" onClick={() => reset()}>Try again</button></main>;
}
