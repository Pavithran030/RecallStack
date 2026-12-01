export type PlatformKind = 'web' | 'android' | 'ios';

export type SqlParam = string | number | boolean | null;

export interface SqlDriver {
  query(sql: string, params?: readonly SqlParam[]): Promise<Record<string, unknown>[]>;
  run(sql: string, params?: readonly SqlParam[]): Promise<void>;
  transaction<T>(fn: (tx: SqlDriver) => Promise<T>): Promise<T>;
  close?(): Promise<void>;
}

export type AuthStrategy =
  | {
      mode: 'cookie';
    }
  | {
      mode: 'bearer';
      getToken(): Promise<{ token: string | null; biometryInvalidated?: boolean }>;
      setToken(token: string): Promise<void>;
      clearToken(): Promise<void>;
    };

export interface BiometricCapability {
  isAvailable(): Promise<boolean>;
  isEnabled(): Promise<boolean>;
  setEnabled(enabled: boolean): Promise<void>;
}

export interface PrivacyScreenCapability {
  isEnabled(): Promise<boolean>;
  setEnabled(enabled: boolean): Promise<boolean>;
}

export interface NetworkCapability {
  isOnline(): Promise<boolean>;
  subscribe(onChange: (online: boolean) => void): () => void;
}

export interface PlatformCapabilities {
  readonly kind: PlatformKind;
  readonly isNative: boolean;
  readonly appVersion: string;
  readonly syncProtocol: number;
  readonly webViewWarning: string | null;
  readonly auth: AuthStrategy;
  readonly openSqlDb?: () => Promise<SqlDriver>;
  readonly storagePersist?: () => Promise<boolean>;
  fileExport(filename: string, content: string, mimeType: string): Promise<void>;
  readonly biometrics: BiometricCapability | null;
  readonly privacyScreen: PrivacyScreenCapability | null;
  readonly network: NetworkCapability;
  onResume(handler: () => void): () => void;
  setSystemBarStyle?(mode: 'light' | 'dark'): Promise<void>;
  registerBackButton?(onBack: () => boolean, onDoubleBackHint?: () => void): () => void;
}
