declare module 'sql.js' {
  interface SqlStatement {
    bind(params?: readonly unknown[]): boolean;
    step(): boolean;
    getAsObject(): Record<string, unknown>;
    free(): boolean;
  }

  interface SqlDatabase {
    run(sql: string, params?: readonly unknown[]): void;
    prepare(sql: string): SqlStatement;
    close(): void;
  }

  interface SqlJsStatic {
    Database: new (data?: ArrayLike<number> | null) => SqlDatabase;
  }

  export default function initSqlJs(config?: {
    wasmBinary?: ArrayLike<number> | ArrayBuffer | Uint8Array;
  }): Promise<SqlJsStatic>;
}
