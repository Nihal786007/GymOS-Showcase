export {};

declare global {
  interface Window {
    gymos?: {
      openWhatsApp(url: string): Promise<boolean>;
      savePdf(kind: 'receipt' | 'reports' | 'attendance', label: string): Promise<'saved' | 'cancelled' | 'invalid-extension'>;
      quit(): Promise<boolean>;
    };
  }
}
