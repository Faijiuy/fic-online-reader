// Shown instantly while the next chapter loads, so navigation feels immediate.
export default function LoadingChapter() {
  return <main className="reader-page" aria-busy="true" aria-live="polite">
    <div className="reader-loading">
      <span className="sr-only">Loading chapter…</span>
      <div className="reader-loading-line reader-loading-eyebrow"/>
      <div className="reader-loading-line reader-loading-title"/>
      <div className="reader-loading-line reader-loading-title short"/>
      <div className="reader-loading-body">{Array.from({ length: 9 }, (_, index) => <div key={index} className="reader-loading-line" style={{ width: index % 4 === 3 ? "62%" : "100%" }}/>)}</div>
    </div>
  </main>;
}
