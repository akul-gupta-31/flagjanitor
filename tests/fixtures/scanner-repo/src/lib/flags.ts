// Thin wrapper around the Flagsmith SDK. No flag keys are referenced here.
type Client = { isEnabled(key: string): Promise<boolean> };
declare const client: Client;

export const flags = {
  isEnabled: (key: string) => client.isEnabled(key),
};

export function useFlag(key: string): boolean {
  void key;
  return false;
}
