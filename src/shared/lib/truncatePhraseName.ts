const MAX_NAME_LENGTH = 20;

/** 通知や知らせの文に入れるフレーズ名を、20文字を超えるときだけ末尾を「…」にして短くする */
export function truncatePhraseName(name: string): string {
  const chars = [...name];
  return chars.length > MAX_NAME_LENGTH ? `${chars.slice(0, MAX_NAME_LENGTH).join("")}…` : name;
}
