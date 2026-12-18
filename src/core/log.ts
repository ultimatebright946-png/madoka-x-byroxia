const lv: Record<string, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const min = lv[process.env.LOG_LEVEL || 'info'] ?? 20;
function out(l: string, args: any[]) {
  if (lv[l] < min) return;
  const line = `${new Date().toISOString()} ${l.toUpperCase()} ${args.map(a => a instanceof Error ? (a.stack || a.message) : typeof a === 'string' ? a : JSON.stringify(a)).join(' ')}`;
  (l === 'error' ? console.error : console.log)(line);
}
export const log = { debug: (...a: any[]) => out('debug', a), info: (...a: any[]) => out('info', a), warn: (...a: any[]) => out('warn', a), error: (...a: any[]) => out('error', a) };
