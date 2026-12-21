/** Stand-in for a sidebar page a later feature builds, so the layout and links are final now. */
export function ComingSoonPage({ title }: { title: string }) {
  return (
    <main className="space-y-2 p-8">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="text-muted-foreground">This page is coming in a later update.</p>
    </main>
  )
}
