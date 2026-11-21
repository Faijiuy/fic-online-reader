export default function LoadingStory() {
  return <main className="detail-page" aria-busy="true" aria-live="polite">
    <div className="reader-loading">
      <span className="sr-only">Loading story…</span>
      <div className="reader-loading-line reader-loading-eyebrow"/>
      <div className="reader-loading-line reader-loading-title"/>
      <div className="reader-loading-body">{Array.from({ length: 6 }, (_, index) => <div key={index} className="reader-loading-line" style={{ width: index % 3 === 2 ? "70%" : "100%" }}/>)}</div>
    </div>
  </main>;
}
