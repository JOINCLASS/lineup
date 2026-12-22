/** ブラウザ標準の確認の代わり。ConfirmHost が購読して ConfirmDialog を出す */
export interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  /** 第 3 の選択肢（例: 検証を実行）。押すと 'extra' で解決する */
  extraLabel?: string;
  /** 知らせだけのダイアログ: ボタンは confirmLabel の 1 つ（キャンセルは出さない。Esc でも閉じる） */
  single?: boolean;
  /** 方式の選択（Merge の早送り／マージコミット など）。承認したときの値を onChoice へ渡す */
  choices?: Array<{ value: string; label: string; help?: string }>;
  choice?: string;
  onChoice?: (value: string) => void;
  resolve: (ok: boolean | 'extra') => void;
}
export type ConfirmOptions = Omit<ConfirmRequest, 'resolve'>;

let listener: ((r: ConfirmRequest) => void) | null = null;
export function subscribeConfirm(fn: (r: ConfirmRequest) => void): () => void {
  listener = fn;
  return () => { if (listener === fn) listener = null; };
}
/** 確認を出して結果を待つ。表示先が無ければ実行しない（false） */
export function askConfirm(o: ConfirmOptions): Promise<boolean | 'extra'> {
  return new Promise((resolve) => (listener ? listener({ ...o, resolve }) : resolve(false)));
}
/** 状態関数へ渡す確認関数（メッセージだけ） */
export function confirmMessage(message: string, o?: Partial<Omit<ConfirmOptions, 'extraLabel'>>): Promise<boolean>;
export function confirmMessage(message: string, o: Partial<ConfirmOptions>): Promise<boolean | 'extra'>;
export function confirmMessage(message: string, o: Partial<ConfirmOptions> = {}): Promise<boolean | 'extra'> {
  return askConfirm({ title: '確認', message, ...o });
}
