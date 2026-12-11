// Monaco の worker 選択と DiffEditor 破棄順（vite の ?worker に依存しない純粋な部分）
type WorkerCtor = new () => Worker;

export interface WorkerCtors {
  editor: WorkerCtor;
  ts: WorkerCtor;
  json: WorkerCtor;
  css: WorkerCtor;
  html: WorkerCtor;
}

export function createGetWorker(c: WorkerCtors): (id: string, label: string) => Worker {
  return (_id, label) => {
    switch (label) {
      case 'typescript':
      case 'javascript':
        return new c.ts();
      case 'json':
        return new c.json();
      case 'css':
      case 'scss':
      case 'less':
        return new c.css();
      case 'html':
      case 'handlebars':
      case 'razor':
        return new c.html();
      default:
        return new c.editor();
    }
  };
}

interface Disposable {
  dispose: () => void;
}
export interface DiffEditorLike {
  getModel: () => { original?: Disposable; modified?: Disposable } | null;
  setModel: (m: null) => void;
  dispose: () => void;
}

/** モデルを外す → editor を dispose → モデルを dispose の順。どこで失敗しても投げない */
export function disposeDiffEditor(ed: DiffEditorLike): void {
  let models: Array<Disposable | undefined> = [];
  try {
    const m = ed.getModel();
    models = [m?.original, m?.modified];
    ed.setModel(null);
  } catch {
    /* 破棄済み */
  }
  try {
    ed.dispose();
  } catch {
    /* 破棄済み */
  }
  for (const m of models) {
    try {
      m?.dispose();
    } catch {
      /* 破棄済み */
    }
  }
}
