export class GameError extends Error {
  code: string;
  constructor(msg: string, code = 'GAME') { super(msg); this.code = code; }
}
export const fail = (m: string, code?: string): never => { throw new GameError(m, code); };
export const isUniqueViolation = (e: any) => /UNIQUE constraint failed|duplicate key value|23505/i.test(String(e?.message || '') + String(e?.code || ''));
