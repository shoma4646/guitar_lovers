/** 画面に出ているシート */
export type OpenSheet = {
  hasTouchedInput: () => boolean;
  close: () => void;
};

const openSheets = new Set<OpenSheet>();
let pendingAction: (() => void) | null = null;

function settle(): void {
  if (pendingAction === null) return;
  if (openSheets.size === 0) {
    const action = pendingAction;
    pendingAction = null;
    action();
    return;
  }
  for (const sheet of [...openSheets]) {
    if (!sheet.hasTouchedInput()) sheet.close();
  }
}

/** シートが出たことを登録する。戻り値は、閉じ終わったときに呼ぶ */
export function registerOpenSheet(sheet: OpenSheet): () => void {
  openSheets.add(sheet);
  return () => {
    if (!openSheets.delete(sheet)) return;
    // 閉じ終わりをきっかけに次のシートが開くことがあるため、それが登録されてから確かめる
    setTimeout(settle, 0);
  };
}

/** 画面に出ているシートがあるか */
export function hasOpenSheet(): boolean {
  return openSheets.size > 0;
}

/**
 * 開いているシートを閉じ、全て閉じ終わってから action を行う（開いていなければすぐ行う）
 * 手を付けた入力があるシートは閉じず、利用者が閉じるまで待つ。待っている間に呼ばれたら、後の action だけを行う
 */
export function runAfterSheetsClosed(action: () => void): void {
  pendingAction = action;
  settle();
}
