/** 競合マーカー（<<<<<<<・=======・>>>>>>>）が行頭に残っているか。解消済みの判定に使う */
export const hasConflictMarkers = (text: string): boolean => /^(<{7}( |$)|={7}$|>{7}( |$))/m.test(text.replace(/\r\n/g, '\n'));
