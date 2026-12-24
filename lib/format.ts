// 日期显示格式化：输入为 content.ts 规范化后的 ISO 字符串或 "YYYY-MM-DD HH:mm:ss"，
// 统一取日期部分输出 YYYY-MM-DD（不做时区换算），空值回退 "--"。
export function fmtDate(s?: string | null): string {
  const t = (s || "").trim();
  if (!t) return "--";
  const iso = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const d = new Date(t);
  if (!isNaN(d.getTime())) {
    const p = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  return t.slice(0, 10);
}
