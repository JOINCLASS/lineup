/** Workspace の画面の読み込み中。本物と同じ格子（左の木 240px・右 260px・下の Terminal）で、空の文は出さない */
export function WorkspaceSkeleton() {
  return (
    <div className="ws-skeleton" aria-busy="true" aria-label="Workspace を読み込み中">
      <div className="sk-tree">
        {[70, 55, 62, 48, 40].map((w, i) => <span key={i} className="skeleton" style={{ height: 26, width: `${w}%` }} />)}
      </div>
      <div className="sk-main"><span className="skeleton" style={{ height: 28, width: '40%' }} /></div>
      <div className="sk-side">
        {[0, 1, 2].map((i) => <span key={i} className="skeleton" style={{ height: 26 }} />)}
      </div>
    </div>
  );
}
