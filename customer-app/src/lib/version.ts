/** Is version a.b.c newer than the installed one? */
export function isNewer(published: string, installed: string): boolean {
  const a = published.split('.').map(Number);
  const b = installed.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const x = a[i] || 0; const y = b[i] || 0;
    if (x !== y) return x > y;
  }
  return false;
}
