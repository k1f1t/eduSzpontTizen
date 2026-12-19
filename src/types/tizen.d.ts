export {};

declare global {
  interface TizenApplication {
    getCurrentApplication(): {
      exit(): void;
      getRequestedAppControl?(): unknown;
    };
  }

  interface TizenTvInputDevice {
    registerKey(keyName: string): void;
    registerKeyBatch?(keys: string[], successCallback?: () => void, errorCallback?: (err: unknown) => void): void;
    unregisterKey?(keyName: string): void;
    getSupportedKeys?(): Array<{ name: string; code: number }>;
  }

  interface TizenGlobal {
    application?: TizenApplication;
    tvinputdevice?: TizenTvInputDevice;
    systeminfo?: {
      getPropertyValue(
        property: string,
        successCallback: (val: Record<string, unknown>) => void,
        errorCallback?: (err: unknown) => void,
      ): void;
    };
  }

  interface Window {
    tizen?: TizenGlobal;
    webapis?: {
      productinfo?: {
        getSmartTVServerVersion?(): string;
        getModelCode?(): string;
      };
    };
  }
}
