export function Pagination({ offset, next, go }: { offset: number; next?: number | null; go: (value: number) => void }) {
  return <div className="action-row"><button className="outline" disabled={offset === 0} onClick={() => go(Math.max(0, offset - 20))}>Previous page</button>
    <button className="outline" disabled={next == null} onClick={() => { if (next != null) go(next) }}>Next page</button></div>
}
