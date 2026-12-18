export interface Row { [k: string]: any }
export interface Queryable {
  all(sql: string, params?: any[]): Promise<Row[]>;
  get(sql: string, params?: any[]): Promise<Row | undefined>;
  /** returns number of affected rows */
  run(sql: string, params?: any[]): Promise<number>;
  exec(sql: string): Promise<void>;
}
export interface Db extends Queryable {
  dialect: 'postgres' | 'sqlite';
  tx<T>(fn: (t: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}
